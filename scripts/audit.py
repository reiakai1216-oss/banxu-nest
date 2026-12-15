#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Check a Banxu export with a separate DXF reader and geometry library.

Accepts an unmodified output folder or ZIP. No network requests, no writing or
extracting files. This numerical consistency check is not CAM certification.
"""
import argparse
import io
import json
import math
import sys
from pathlib import Path
from zipfile import ZipFile

import ezdxf
from ezdxf.math import bulge_to_arc
from shapely import affinity
from shapely.geometry import Polygon, box

CHORD = 0.001  # mm, independent of the JS preview tessellation
EPS = 0.004   # mm, two chord errors and rounding margin
MAX_FILE = 32 * 1024 * 1024


def require(truth, reason):
    if not truth:
        raise ValueError(reason)


def arc_points(cx, cy, r, start, span):
    require(0 < r <= 1e9 and 0 < span <= math.tau + 1e-9, "invalid arc")
    step = min(math.pi/16, 4 * math.asin(math.sqrt(min(1, CHORD/(2*r)))))
    n = max(2, math.ceil(span/step))
    require(n <= 200_000, "arc too large to verify")
    for i in range(n+1):
        a = start + i*span/n
        yield (cx + r*math.cos(a), cy + r*math.sin(a))


def vertices(ring):
    if "c" in ring:
        x, y, radius = ring["c"]
        return list(arc_points(x, y, radius, 0, math.tau))[:-1]
    data = ring["v"]
    require(2 <= len(data) <= 4096, "invalid vertex count")
    out = []
    for i, p in enumerate(data):
        out.append(p[:2])
        b = p[2] if len(p) > 2 else 0
        if abs(b) < 1e-14:
            continue
        q = data[(i+1) % len(data)]
        center, a0, a1, r = bulge_to_arc(p[:2], q[:2], b)
        segment = list(arc_points(center.x, center.y, r, a0, (a1-a0) % math.tau))
        if b < 0:
            segment.reverse()
        out.extend(segment[1:-1])
    return out


def polygon(rings):
    outer, *holes = map(vertices, rings)
    shape = Polygon(outer, holes)
    require(shape.is_valid and shape.area > 0, "invalid shape or misplaced hole")
    return shape


def entity_ring(entity):
    if entity.dxftype() == "CIRCLE":
        p = entity.dxf.center
        return {"c": [p.x, p.y, entity.dxf.radius]}
    require(entity.dxftype() == "LWPOLYLINE" and entity.closed, "expected closed polyline")
    return {"v": list(entity.get_points("xyb"))}


def parse_sheet(data, stock):
    doc = ezdxf.read(io.StringIO(data.decode("ascii"), newline=None))
    require(doc.units == 4, "DXF must be in millimetres")
    audit = doc.audit()
    require(not audit.errors and not audit.fixes, "DXF reader found structural errors or repaired data")
    pieces, pending = [], []
    frames = 0
    for entity in doc.modelspace():
        layer = entity.dxf.layer
        ring = entity_ring(entity)
        if layer == "BX_STOCK":
            frames += 1
            require(frames <= 1 and polygon([ring]).equals(stock), "wrong reference border")
        elif layer == "BX_HOLE":
            pending.append(ring)
        elif layer == "BX_OUTER":
            pieces.append(polygon([ring, *pending]))
            pending = []
        else:
            raise ValueError("unexpected layer " + layer)
    require(not pending, "unmatched hole")
    return pieces


def audit_job(get):
    project = json.loads(get("project.banxu.json"))
    require(project["format"] == "banxu-nest" and project["version"] == 1, "unknown project format")
    s = project["stock"]
    w, h, gap, edge = (s[k] for k in ("w", "h", "gap", "edge"))
    require(0 <= edge < min(w,h)/2 and 0.01 <= gap <= 10_000, "invalid stock limits")
    stock = box(0, 0, w, h)
    usable = box(edge-EPS, edge-EPS, w-edge+EPS, h-edge+EPS)
    allowed = {"fixed": [0], "half": [0,180], "quarter": [0,90,180,270]}[s["rotation"]]
    requested = []
    for part in project["parts"]:
        require(1 <= part["qty"] <= 300, "invalid quantity")
        requested.extend([polygon(part["rings"])] * part["qty"])
        require(len(requested) <= 300, "too many parts")
    placements = project["placements"]
    require(requested and sorted(p["id"] for p in placements) == list(range(len(requested))),
            "missing or duplicate part IDs")
    grouped = {}
    for pos in placements:
        require(pos["angle"] in allowed, "forbidden angle")
        shape = affinity.rotate(requested[pos["id"]], pos["angle"], origin=(0,0))
        x, y = shape.bounds[:2]
        expect = affinity.translate(shape, xoff=pos["x"]-x, yoff=pos["y"]-y)
        grouped.setdefault(pos["sheet"], []).append(expect)
    require(sorted(grouped) == list(range(len(grouped))), "nonconsecutive sheets")
    total_area, min_gap, min_edge = 0, math.inf, math.inf
    for i, expected in sorted(grouped.items()):
        name = f"sheet-{i+1:02d}.dxf"
        actual = parse_sheet(get(name), stock)
        require(len(expected) == len(actual), name + " incomplete part set")
        for j, (shape, target) in enumerate(zip(actual, expected)):
            msg = f"{name} part {j+1}"
            require(usable.covers(shape), msg + " outside margin")
            require(len(shape.interiors) == len(target.interiors), msg + " hole count changed")
            require(shape.symmetric_difference(target).area <= EPS * target.length, msg + " differs from project")
            min_edge = min(min_edge, shape.distance(stock.boundary))
            total_area += shape.area
            for other in actual[:j]:
                # Nesting in holes is excluded, so compare complete outer shells.
                dist = Polygon(shape.exterior).distance(Polygon(other.exterior))
                require(dist + EPS >= gap, msg + " overlap or insufficient spacing")
                min_gap = min(min_gap, dist)
    return {
        "valid": True, "parts": len(placements), "sheets": len(grouped),
        "min_edge_mm": round(min_edge,5),
        "min_gap_mm": round(min_gap,5) if math.isfinite(min_gap) else None,
        "estimated_yield_pct": round(100 * total_area/(w*h*len(grouped)), 3),
        "chord_error_mm": CHORD, "comparison_tolerance_mm": EPS,
    }


def run(source):
    if source.is_dir():
        def read(name):
            path = source/name
            require(not path.is_symlink() and path.is_file() and path.stat().st_size <= MAX_FILE,
                    name + " missing, linked or too large")
            return path.read_bytes()
        return audit_job(read)
    with ZipFile(source) as z:
        entries = z.infolist()
        require(len(entries) <= 650 and len(set(z.namelist())) == len(entries), "unexpected ZIP entries")
        require(sum(e.file_size for e in entries) <= 128*1024*1024, "archive too large")
        def read(name):
            require(z.getinfo(name).file_size <= MAX_FILE, name + " too large")
            return z.read(name)
        return audit_job(read)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Banxu ZIP or CLI output directory")
    try:
        print(json.dumps(run(parser.parse_args().source)))
    except Exception as exc:
        print(json.dumps({"valid": False, "error": str(exc)}), file=sys.stderr)
        sys.exit(1)
