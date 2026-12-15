# What the checks cover

[English](../README.md) · [中文](../README.zh-CN.md) · [Example DXF](../examples/sheet-01.dxf)

## How to reproduce the reference job

Run the commands at the repository root with Node.js 20 or newer. Choose an unused output directory each time.

```sh
node --test
node cli.cjs --demo --out run-reference
node cli.cjs --project run-reference/project.banxu.json --check
```

The expected report has 17 requested and 17 placed parts on one 1200 × 660 mm sheet. The five part quantities are 4, 4, 4, 3 and 2 in [file order](../examples/parts). Their combined net area is approximately 527,813.292 mm². Dividing it by the full 792,000 mm² sheet gives 66.643% rounded to three decimals. Offcuts, holes and reserved margins all count against yield.

[The second job](../examples/interlock.banxu.json) is small enough to check with a ruler. Each L has area `80 × 30 + 50 × 30 = 3,900 mm²`. With a 1 mm gap, two placed copies occupy 7,800 of 8,880 mm² in the half-turn case. A fixed orientation needs two sheets.

## Independent file check

To compare exported geometry against the project with a different DXF reader and geometry library, install the optional tools in a Python environment of your choice. The reference run used Python 3.10, ezdxf 1.4.5 and Shapely 2.1.2 on Windows. The application and the standard tests do not import these packages.

```sh
python -m pip install -r requirements-audit.txt
python scripts/audit.py run-reference
node scripts/stress.cjs run-corpus --audit
```

The first check also accepts the path of an unchanged ZIP from the browser. Set the `PYTHON` environment variable to the Python executable if necessary. The stress script writes to a new directory. Omit `--audit` to exercise the built-in round trip alone.

| Reference check in 0.1.0 | Observed result |
| --- | --- |
| Browser ZIP, built-in job | 17 pieces on one sheet. Minimum edge distance 14.000 mm, minimum pair distance 6.000 mm |
| Seed 911029, varying stock, quantities, rotations, clearance and reference border | 36 jobs, 740 pieces and 72 sheets. All 36 archives passed the external comparison |
| A changed coordinate in a copy of the reference export | The comparison rejected the difference |

These are synthetic regression cases. They establish behavior for the included fixtures only. The external script checks DXF model-space geometry against the accompanying JSON, using the entity order emitted by Banxu Nest. It does not check the original CAD design, manufacturing tolerances, toolpaths, SVG or CSV content. It expects the original files and may reject drawings reordered by a CAD editor.

## Coordinate and contour conventions

- All distances are in millimetres. The origin is the lower left of each sheet. X points right and Y points up. Positive angles are counterclockwise.
- The JSON format is `banxu-nest`, version `1`. Each part has a name, integer quantity and an array of rings. The first ring is the outer contour, followed by holes.
- A circle is `{"c":[centerX,centerY,radius]}`. In a path `{"v":[[x,y,bulge],...]}` the optional bulge is the tangent of one quarter of the signed sweep to the next vertex. The last segment closes the path.
- Placed copies receive zero-based IDs in part order, then copy order. Sheet indices start at 0. A placement's `x` and `y` locate the **lower left of the rotated bounding box**. Display labels and CSV sheet numbers start at 1.
- `placements: null` denotes a project saved before a new layout was computed. A partial layout can be reopened to diagnose missing pieces. Only complete, validated layouts can be exported as finished sheets.

## DXF details

The reader processes the `ENTITIES` section of text DXF files. All cutting curves must be in the XY plane at zero elevation with the default extrusion direction. It accepts `LINE`, `ARC`, `CIRCLE`, `LWPOLYLINE` and ordinary 2D `POLYLINE` sequences. Endpoints no more than 0.0001 mm apart can join, even when a segment is reversed. Open chains and ambiguous junctions are rejected.

Nesting depth determines which contours form a part. An outer loop and its immediate holes belong together. An island inside a hole forms another part. Separate loose outlines should not touch. Remove any drawing border or construction line that could be mistaken for geometry.

The reader skips paper-space entities marked with group 67, common annotations, points and the reserved layers `BX_INFO` and `BX_STOCK`. It reports skipped categories. Unsupported geometry such as `INSERT`, `SPLINE`, `ELLIPSE`, `HATCH` and nonzero-width polylines needs conversion in CAD first. Check unit declarations and scales before importing.

The writer emits AC1015 text DXF in millimetres. It places each part's holes on `BX_HOLE` before its outer contour on `BX_OUTER`. Curves retain the original circle or polyline bulge representation. Turn on `BX_STOCK` only for a reference frame. Exclude that layer from cutting operations. The SVG and visual IDs are separate from the DXF.

## Numerical scope

- Circular segments contribute analytic area and perimeter. For containment and clearance checks, curves are split at cardinal extrema and sampled with a chord error target of 0.025 mm. The distance check adds both outlines' approximation errors to the requested gap. Close curved fits may therefore be rejected.
- The C++ WebAssembly module tests edge intersection, separation and containment. The heuristic tries several insertion orders and candidate alignments. Export validates the resulting poses again. It does not place pieces inside holes or guarantee an optimal sheet count.
- The optional Python comparison reconstructs contours independently, using a 0.001 mm chord error target and 0.004 mm comparison tolerance. It compares area of symmetric difference against tolerance times outline length, checks the number of holes, bounds and pairwise gaps, and rejects DXF reader repairs. These thresholds describe a software comparison only.

## Limits

| Resource | Limit |
| --- | --- |
| Stock length and width | 1–100,000 mm each |
| Part gap and edge margin | 0.01–10,000 mm gap. Margin ≥ 0 and less than half the shorter side |
| Drawings | 50 per import, 8 MiB per file, 24 MiB total per browser import |
| DXF complexity | 25,000 entities and 1,024 loops per drawing |
| Flattened geometry | 4,096 vertices per ring, 40,000 across part definitions and 180,000 after expanding quantities |
| Job | 300 pieces, 12 MiB project file |

Detailed curves can reach the vertex limits well before the file-size limit. Split large jobs or simplify only with a known dimensional tolerance. Verify layers, scale, part count, edge allowances and openings in an independent CAD/CAM environment before production.
