// SPDX-License-Identifier: MIT
// Coordinates are in millimetres, Y up. Curves remain exact in the original
// loops. Chords are used only for topology, layout predicates and preview.
function createGeometry(kernel) {
  'use strict';
  const bytes = Uint8Array.from(atob(kernel), (c) => c.charCodeAt(0));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const limit = wasm.limit();
  const arena = new Float64Array(wasm.memory.buffer, wasm.arena(), limit * 4);
  const tau = 2 * Math.PI,
    quarter = Math.PI / 2,
    tolerance = 0.025;
  function fail(text) {
    throw new Error(text);
  }
  function numeric(x) {
    if (!Number.isFinite(x) || Math.abs(x) > 1e7) fail('坐标无效或过大 / Invalid coordinate');
    return x;
  }
  function positive(n) {
    if (!(numeric(n) > 0)) fail('尺寸必须为正 / Expected positive dimension');
    return n;
  }
  const clean = (n) => (Math.abs(n) < 1e-10 ? 0 : n);
  function bounds(flat) {
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity;
    for (let i = 0; i < flat.length; i += 2) {
      left = Math.min(left, flat[i]);
      right = Math.max(right, flat[i]);
      bottom = Math.min(bottom, flat[i + 1]);
      top = Math.max(top, flat[i + 1]);
    }
    return { left, right, bottom, top, w: right - left, h: top - bottom };
  }
  function rotate(x, y, angle) {
    switch (angle) {
      case 0:
        return [x, y];
      case 90:
        return [-y, x];
      case 180:
        return [-x, -y];
      case 270:
        return [y, -x];
      default:
        fail('旋转角度无效 / Unsupported rotation');
    }
  }
  function transform(loop, angle, dx, dy) {
    const move = ([x, y, b]) => {
      const [u, v] = rotate(x, y, angle);
      return [clean(u + dx), clean(v + dy), b ?? 0];
    };
    return loop.c ? { c: move(loop.c) } : { v: loop.v.map(move) };
  }
  // Subdivide every circular arc at its cardinal extrema as well as at
  // the chord-error limit. This keeps the stock boundary box accurate.
  function flatten(loop) {
    const out = [];
    let signed = 0,
      length = 0,
      error = 0;
    function push(x, y) {
      if (out.length >= 2 * limit) fail('轮廓过于复杂 / Ring exceeds 4096 vertices');
      out.push(clean(numeric(x)), clean(numeric(y)));
    }
    function arc(cx, cy, r, start, sweep) {
      const sign = Math.sign(sweep);
      const cuts = [0, Math.abs(sweep)];
      for (let i = 0; i < 4; ++i) {
        const t = (((sign * (i * quarter - start)) % tau) + tau) % tau;
        if (t > 1e-10 && t < Math.abs(sweep) - 1e-10) cuts.push(t);
      }
      cuts.sort((a, b) => a - b);
      const step = Math.min(Math.PI / 8, 4 * Math.asin(Math.sqrt(Math.min(1, tolerance / (2 * r)))));
      for (let i = 1; i < cuts.length; ++i) {
        const span = cuts[i] - cuts[i - 1];
        const n = Math.max(1, Math.ceil(span / step));
        if (!Number.isFinite(n) || n > limit) fail('圆弧过大 / Excessive arc radius');
        error = Math.max(error, 2 * r * Math.sin(span / (4 * n)) ** 2);
        for (let j = 0; j < n; ++j) {
          if (j === 0 && i === 1) continue; // start point is already in the ring
          const a = start + sign * (cuts[i - 1] + (span * j) / n);
          push(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
      }
    }
    if (Array.isArray(loop?.c) && loop.c.length === 3 && !loop.v) {
      const [x, y, r] = loop.c;
      positive(r);
      push(numeric(x) + r, numeric(y));
      arc(x, y, r, 0, tau);
      signed = Math.PI * r * r;
      length = tau * r;
    } else {
      const v = loop?.v;
      if (!Array.isArray(v) || v.length < 2 || v.length > limit || loop.c)
        fail('需要封闭轮廓 / Invalid ring');
      for (const p of v) {
        if (!Array.isArray(p) || p.length < 2 || p.length > 3) fail('顶点格式错误 / Invalid vertex');
        numeric(p[0]);
        numeric(p[1]);
        if (p.length === 3) numeric(p[2]);
      }
      const [x0, y0] = v[0];
      for (let i = 0; i < v.length; ++i) {
        const [x, y, b = 0] = v[i],
          [u, w] = v[(i + 1) % v.length];
        const dx = u - x,
          dy = w - y,
          chord = Math.hypot(dx, dy);
        if (chord < 1e-7) fail('存在重复顶点 / Zero-length edge');
        push(x, y);
        signed += ((x - x0) * (w - y0) - (u - x0) * (y - y0)) / 2;
        if (Math.abs(b) < 1e-14) {
          length += chord;
          continue;
        }
        const scale = (1 - b * b) / (4 * b),
          r = (chord * (1 + b * b)) / (4 * Math.abs(b));
        const sweep = 4 * Math.atan(b);
        if (r > 1e9 && (chord * Math.abs(b)) / 2 < 1e-6) {
          error = Math.max(error, (chord * Math.abs(b)) / 2);
          length += chord;
          continue;
        }
        if (r > 1e9 || Math.abs(b) > 1e4) fail('异常圆弧 / Invalid bulge');
        const cx = x + dx / 2 - dy * scale,
          cy = y + dy / 2 + dx * scale;
        arc(cx, cy, r, Math.atan2(y - cy, x - cx), sweep);
        signed += (r * r * (sweep - Math.sin(sweep))) / 2;
        length += r * Math.abs(sweep);
      }
    }
    const flat = Float64Array.from(out);
    arena.set(flat);
    if (!wasm.simple(flat.length / 2)) fail('轮廓自交或退化 / Self-intersecting or degenerate loop');
    const area = Math.abs(signed);
    if (!(area > 1e-6) || !Number.isFinite(length)) fail('轮廓面积无效 / Invalid area');
    return { loop, flat, ...bounds(flat), area, length, error };
  }

  function relation(a, b, dx = 0, dy = 0, gap = 0) {
    if (!Number.isFinite(dx + dy + gap) || gap < 0) fail('间距参数无效 / Invalid clearance');
    const g = gap + a.error + b.error;
    if (
      a.right + g < b.left + dx ||
      b.right + dx + g < a.left ||
      a.top + g < b.bottom + dy ||
      b.top + dy + g < a.bottom
    )
      return 0;
    arena.set(a.flat);
    arena.set(b.flat, a.flat.length);
    return wasm.relation(a.flat.length / 2, b.flat.length / 2, dx, dy, g);
  }
  function fromLoops(loops, name) {
    if (!Array.isArray(loops) || !loops.length || loops.length > 1024)
      fail('无封闭轮廓或超出 1024 条 / Expected 1–1024 loops');
    let total = 0;
    const rings = loops
      .map((loop) => {
        const ring = flatten(loop);
        total += ring.flat.length / 2;
        if (total > 40000) fail('顶点过多 / More than 40k tessellated vertices');
        return ring;
      })
      .sort((a, b) => b.area - a.area);
    const parent = [],
      depth = [],
      groups = [];
    for (let i = 0; i < rings.length; ++i) {
      parent[i] = -1;
      for (let j = 0; j < i; ++j) {
        const relationCode = relation(rings[j], rings[i]);
        if (relationCode === 1 || relationCode === 2)
          fail('轮廓相交、接触或过近。请分文件导入 / Intersecting or ambiguous loops');
        if (relationCode === 3) parent[i] = j;
      }
      depth[i] = parent[i] === -1 ? 0 : depth[parent[i]] + 1;
      if (depth[i] % 2 === 0) groups[i] = [rings[i].loop];
      else groups[parent[i]].push(rings[i].loop);
    }
    const parts = groups.filter(Boolean);
    return parts.map((rings, i) => ({
      name: parts.length > 1 ? name + ' · ' + (i + 1) : name,
      qty: 1,
      rings,
    }));
  }
  function prepare(raw) {
    if (
      typeof raw?.name !== 'string' ||
      !raw.name.trim() ||
      raw.name.length > 120 ||
      /[\u0000-\u001f\u007f]/.test(raw.name)
    )
      fail('零件名称无效 / Invalid name');
    if (!Number.isInteger(raw.qty) || raw.qty < 1 || raw.qty > 300)
      fail('数量范围为 1–300 / Invalid quantity');
    if (!Array.isArray(raw.rings) || !raw.rings.length || raw.rings.length > 1024)
      fail('零件轮廓无效 / Invalid part');
    const first = flatten(raw.rings[0]);
    // Validate before translating so that malformed input cannot undergo
    // JavaScript numeric coercion during coordinate arithmetic.
    for (const hole of raw.rings.slice(1)) flatten(hole);
    const rings = raw.rings.map((r) => transform(r, 0, -first.left, -first.bottom));
    const contours = rings.map(flatten);
    const base = contours[0];
    let area = base.area,
      perimeter = base.length;
    for (let i = 1; i < contours.length; ++i) {
      const hole = contours[i];
      if (relation(base, hole) !== 3) fail('孔必须位于外轮廓内 / Hole outside the part');
      for (let j = 1; j < i; ++j)
        if (relation(contours[j], hole)) fail('孔有交叠 / Invalid nested holes');
      area -= hole.area;
      perimeter += hole.length;
    }
    if (!(area > 1e-6)) fail('净面积无效 / Invalid net area');
    return {
      name: raw.name.trim(),
      qty: raw.qty,
      rings,
      area,
      perimeter,
      w: base.w,
      h: base.h,
      contours,
    };
  }
  function pose(part, angle) {
    const { w, h } = part;
    const tx = angle === 90 ? h : angle === 180 ? w : 0;
    const ty = angle === 180 ? h : angle === 270 ? w : 0;
    const ring = part.contours[0];
    const flat = new Float64Array(ring.flat.length);
    for (let i = 0; i < flat.length; i += 2) {
      const [x, y] = rotate(ring.flat[i], ring.flat[i + 1], angle);
      flat[i] = clean(x + tx);
      flat[i + 1] = clean(y + ty);
    }
    return { angle, tx, ty, flat, error: ring.error, ...bounds(flat) };
  }
  function placedRings(part, placement) {
    const { angle, x, y } = placement,
      { tx, ty } = pose(part, angle);
    return part.rings.map((r) => transform(r, angle, x + tx, y + ty));
  }
  return { flatten, transform, prepare, fromLoops, pose, placedRings, relation, tolerance, limit };
}
if (typeof module !== 'undefined') module.exports = createGeometry;
