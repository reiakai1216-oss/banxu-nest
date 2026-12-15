// SPDX-License-Identifier: MIT
// Solver and independent placement validator. Renderers hold no layout state.
function createLayout(G) {
  'use strict';
  const eps = 1e-7;
  const rotations = { fixed: [0], half: [0, 180], quarter: [0, 90, 180, 270] };
  const maxParts = 300;
  function ensure(ok, message) {
    if (!ok) throw new Error(message);
  }
  function stockOf(s) {
    ensure(
      s && [s.w, s.h, s.gap, s.edge].every(Number.isFinite),
      '参数需要有效数字 / Invalid stock values'
    );
    ensure(
      s.w >= 1 && s.h >= 1 && s.w <= 100000 && s.h <= 100000,
      '板材长宽范围 1–100000 mm / Stock dimension out of range'
    );
    ensure(s.gap >= 0.01 && s.gap <= 10000, '零件间距范围 0.01–10000 mm / Gap out of range');
    ensure(s.edge >= 0 && s.edge * 2 < Math.min(s.w, s.h), '留边必须小于半个板宽 / Invalid edge margin');
    ensure(Object.hasOwn(rotations, s.rotation), '无效的角度限制 / Invalid rotation policy');
    return { w: s.w, h: s.h, gap: s.gap, edge: s.edge, rotation: s.rotation };
  }
  function features(flat, axis) {
    const a = new Set();
    for (let i = axis; i < flat.length; i += 2) {
      const prev = (i - 2 + flat.length) % flat.length,
        next = (i + 2) % flat.length;
      if (flat[i] === flat[prev] || flat[i] === flat[next]) a.add(flat[i]);
    }
    return a.size <= 12 ? [...a] : [];
  }
  // Conservative inner boxes reject obviously overlapping poses in
  // constant time, even for long curved paths.
  function innerBox(p) {
    if (Math.min(p.w, p.h) < 0.01) return null;
    for (const ratio of [0.001, 0.11, 0.19, 0.3]) {
      const x = p.w * ratio,
        y = p.h * ratio,
        r = p.w - x,
        t = p.h - y;
      const probe = {
        flat: Float64Array.of(x, y, r, y, r, t, x, t),
        left: x,
        right: r,
        bottom: y,
        top: t,
        error: 0,
      };
      if (G.relation(p, probe) === 3) return { x, y, r, t };
    }
    return null;
  }
  function sameOutline(a, b) {
    if (a.flat.length !== b.flat.length || Math.abs(a.w - b.w) > eps || Math.abs(a.h - b.h) > eps)
      return false;
    const n = a.flat.length;
    let start = -1;
    for (let i = 0; i < n; i += 2)
      if (Math.abs(a.flat[0] - b.flat[i]) < eps && Math.abs(a.flat[1] - b.flat[i + 1]) < eps) {
        start = i;
        break;
      }
    return start >= 0 && a.flat.every((x, i) => Math.abs(x - b.flat[(i + start) % n]) < eps);
  }
  function projectTitle({ title }) {
    if (typeof title !== 'string') return {};
    return {
      title: title
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .trim()
        .slice(0, 80),
    };
  }
  function prepare(spec) {
    const stock = stockOf(spec?.stock);
    ensure(
      Array.isArray(spec.parts) && spec.parts.length > 0 && spec.parts.length <= maxParts,
      '请先添加零件，最多 300 件 / Need 1–300 parts'
    );
    const items = [],
      parts = [],
      variants = [];
    const allowed = rotations[stock.rotation];
    let points = 0,
      expanded = 0;
    for (const raw of spec.parts) {
      const type = parts.length,
        part = G.prepare(raw);
      const vertices = part.contours.reduce((n, c) => n + c.flat.length / 2, 0);
      points += vertices;
      expanded += vertices * part.qty;
      ensure(
        items.length + part.qty <= maxParts && points <= 40000 && expanded <= 180000,
        '超出限制，建议拆成小批次 / Batch too large (300 parts, 40k/180k vertices)'
      );
      parts.push(part);
      const poses = {};
      for (const angle of allowed) {
        const p = G.pose(part, angle);
        p.xs = features(p.flat, 0);
        p.ys = features(p.flat, 1);
        p.core = innerBox(p);
        p.duplicate = Object.values(poses).some((prev) => sameOutline(p, prev));
        poses[angle] = p;
      }
      variants.push(poses);
      for (let copy = 0; copy < part.qty; ++copy) items.push({ id: items.length, type, copy });
    }
    return { ...projectTitle(spec), stock, parts, items, variants, allowed };
  }

  function inside(s, p, x, y) {
    return (
      x + p.left >= s.edge - eps &&
      y + p.bottom >= s.edge - eps &&
      x + p.right <= s.w - s.edge + eps &&
      y + p.top <= s.h - s.edge + eps
    );
  }
  function intersects(p, x, y, q, gap) {
    const v = q.pose,
      dx = q.x - x,
      dy = q.y - y,
      g = gap + p.error + v.error;
    if (dx >= p.right + g || dy >= p.top + g || dx + v.right <= -g || dy + v.top <= -g) return false;
    const a = p.core,
      b = v.core;
    if (a && b && a.r > dx + b.x && dx + b.r > a.x && a.t > dy + b.y && dy + b.t > a.y) return true;
    return G.relation(p, v, dx, dy, gap) !== 0;
  }
  function inspect(job, placements) {
    const seen = new Set(),
      sheets = [],
      errors = [],
      missing = [];
    let used = 0,
      cut = 0;
    if (!Array.isArray(placements) || placements.length > maxParts) throw Error('Invalid placements');
    for (const p of placements) {
      if (!p || !Number.isInteger(p.id) || !job.items[p.id] || seen.has(p.id)) {
        errors.push({ code: 'id', id: p?.id });
        continue;
      }
      const item = job.items[p.id],
        part = job.parts[item.type];
      seen.add(p.id);
      if (
        !Number.isInteger(p.sheet) ||
        p.sheet < 0 ||
        p.sheet >= job.items.length ||
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        !job.allowed.includes(p.angle)
      ) {
        errors.push({ code: 'pose', id: p.id });
        continue;
      }
      const pose = job.variants[item.type][p.angle];
      if (!inside(job.stock, pose, p.x, p.y)) errors.push({ code: 'bounds', id: p.id });
      const s = (sheets[p.sheet] ??= { index: p.sheet, parts: [], area: 0, cut: 0, top: 0, right: 0 });
      // Re-run the geometry kernel for every possibly close pair. Neither
      // solver scores nor saved validity flags are trusted on export.
      for (const q of s.parts) {
        if (G.relation(pose, q.pose, q.x - p.x, q.y - p.y, job.stock.gap)) {
          errors.push({ code: 'conflict', id: p.id, other: q.id });
          break;
        }
      }
      s.parts.push({ ...p, pose, type: item.type });
      s.area += part.area;
      s.cut += part.perimeter;
      s.top = Math.max(s.top, p.y + pose.h);
      s.right = Math.max(s.right, p.x + pose.w);
      used += part.area;
      cut += part.perimeter;
    }
    for (const item of job.items) if (!seen.has(item.id)) missing.push(item.id);
    for (let i = 0; i < sheets.length; ++i) if (!sheets[i]) errors.push({ code: 'sheet', id: -1 });
    const total = sheets.length * job.stock.w * job.stock.h;
    return {
      ok: !errors.length && !missing.length && total > 0,
      errors,
      missing,
      sheets,
      used,
      cut,
      total,
      utilization: total ? used / total : 0,
    };
  }
  function scoreLess(a, b) {
    if (!b) return true;
    for (let i = 0; i < a.length; i++) {
      if (Math.abs(a[i] - b[i]) > eps) return a[i] < b[i];
    }
    return false;
  }
  function axes(s, shelf, p, axis) {
    const horizontal = axis === 'x',
      k = horizontal ? 'w' : 'h',
      features = horizontal ? 'xs' : 'ys';
    const stop = s[k] - s.edge - p[k],
      set = new Set();
    const add = (a) => {
      if (a >= s.edge - eps && a <= stop + eps)
        set.add(Math.round(Math.max(s.edge, Math.min(a, stop)) * 1e8) / 1e8);
    };
    add(s.edge);
    add(stop);
    for (const q of shelf.parts) {
      const a = q[axis],
        end = a + q.pose[k],
        g = s.gap + q.pose.error + p.error;
      add(a);
      add(end - p[k]);
      add(end + g);
      add(a - p[k] - g);
      // Anchor candidates at vertical/horizontal shoulders. This lets
      // compatible concave shapes interlock despite overlapping boxes.
      if (q.pose[features].length > 2) {
        for (const t of q.pose[features]) {
          add(a + t + g);
          add(a + t - p[k] - g);
        }
      }
      if (p[features].length > 2) {
        for (const t of p[features]) {
          add(end + g - t);
          add(a - g - t);
        }
      }
    }
    const sorted = [...set].sort((a, b) => a - b);
    if (sorted.length <= 92) return sorted;
    return sorted.filter(
      (_, i) => i < 28 || i >= sorted.length - 16 || i % Math.ceil((sorted.length - 44) / 44) === 0
    );
  }
  function bestOnSheet(job, shelf, item, vertical) {
    const s = job.stock;
    let best = null,
      score = null;
    const type = item.type;
    for (const angle of job.allowed) {
      const p = job.variants[type][angle];
      if (p.duplicate || !inside(s, p, s.edge, s.edge)) continue;
      const xs = axes(s, shelf, p, 'x'),
        ys = axes(s, shelf, p, 'y');
      const rows = vertical ? xs : ys,
        cols = vertical ? ys : xs;
      const checks = Math.max(512, Math.min(8500, Math.floor(3200000 / p.flat.length)));
      let tested = 0;
      search: for (const row of rows)
        for (const col of cols) {
          const x = vertical ? row : col,
            y = vertical ? col : row;
          const candidate = vertical
            ? [Math.max(shelf.right, x + p.w), x, y, x + p.w, y + p.h, angle]
            : [Math.max(shelf.top, y + p.h), y, x, y + p.h, x + p.w, angle];
          if (!scoreLess(candidate, score)) break search;
          if (++tested > checks) break search;
          if (!inside(s, p, x, y)) continue;
          let valid = true;
          for (let i = 0; i < shelf.parts.length; ++i) {
            if (intersects(p, x, y, shelf.parts[i], s.gap)) {
              valid = false;
              break;
            }
          }
          if (!valid) continue;
          best = { id: item.id, angle, x, y, pose: p };
          score = candidate;
          break search;
        }
    }
    return best;
  }
  function run(job, progress) {
    const keys = [(p) => p.area, (p) => Math.max(p.w, p.h), (p) => p.h, (p) => p.w];
    let best = null,
      bestScore = null;
    const rounds = job.items.length > 100 ? 2 : 4;
    for (let pass = 0; pass < rounds; ++pass) {
      const order = [...job.items];
      order.sort(
        (a, b) =>
          keys[pass](job.parts[b.type]) - keys[pass](job.parts[a.type]) ||
          job.parts[b.type].area - job.parts[a.type].area ||
          a.id - b.id
      );
      const shelves = [],
        placements = [];
      let k = 0;
      for (const item of order) {
        const { stock: s } = job;
        if (progress && k % 4 === 0) progress((pass + k / order.length) / rounds);
        ++k;
        if (!job.allowed.some((a) => inside(s, job.variants[item.type][a], s.edge, s.edge))) continue;
        for (let sheet = 0; sheet <= shelves.length; sheet++) {
          const shelf = shelves[sheet] || { parts: [], top: 0, right: 0, area: 0, fullFor: new Set() };
          if (shelf.fullFor.has(item.type)) continue;
          const part = job.parts[item.type];
          if (
            part.area + shelf.area > (s.w - 2 * s.edge) * (s.h - 2 * s.edge) + eps &&
            shelf.parts.length
          )
            continue;
          const q = bestOnSheet(job, shelf, item, pass === 1 || pass === 3);
          if (q) {
            shelf.fullFor.clear();
            shelf.parts.push(q);
            shelf.top = Math.max(shelf.top, q.y + q.pose.h);
            shelf.right = Math.max(shelf.right, q.x + q.pose.w);
            shelf.area += part.area;
            shelves[sheet] = shelf;
            placements.push({ id: item.id, sheet, angle: q.angle, x: q.x, y: q.y });
            break;
          }
          shelf.fullFor.add(item.type);
          // A fresh empty sheet was attempted and couldn't be used.
          if (sheet === shelves.length) break;
        }
      }
      placements.sort((a, b) => a.id - b.id);
      const report = inspect(job, placements);
      ensure(!report.errors.length, '排版内部复核失败 / Solver validation failed');
      const last = report.sheets.at(-1);
      const score = [
        report.missing.length,
        shelves.length,
        last ? last.top * last.right : 0,
        shelves.reduce((sum, v) => sum + v.top * v.right, 0),
        last?.top || 0,
      ];
      if (scoreLess(score, bestScore)) {
        best = placements;
        bestScore = score;
      }
    }
    if (progress) progress(1);
    return best;
  }
  function snapshot(job, placements) {
    return {
      format: 'banxu-nest',
      version: 1,
      ...projectTitle(job),
      stock: { ...job.stock },
      parts: job.parts.map(({ name, qty, rings }) => ({ name, qty, rings })),
      placements: placements?.map(({ id, sheet, x, y, angle }) => ({ id, sheet, x, y, angle })) ?? null,
    };
  }
  function open(text) {
    if (typeof text !== 'string' || text.length > 12 * 1024 * 1024) throw Error('File too large');
    const spec = JSON.parse(text);
    ensure(spec?.format === 'banxu-nest' && spec.version === 1, '不是板序项目 / Unknown project format');
    const job = prepare(spec);
    if (spec.placements !== null) {
      const r = inspect(job, spec.placements);
      ensure(!r.errors.length, '项目里的排版无效 / Invalid saved layout');
    }
    return snapshot(job, spec.placements);
  }
  return { stockOf, prepare, inspect, run, open, snapshot, maxParts };
}
if (typeof module !== 'undefined') module.exports = createLayout;
