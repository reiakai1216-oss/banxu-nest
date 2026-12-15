// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { layout: L, geometry: G, demo, output: O } = require('..');
const plate = (w, h, qty = 1) => ({
  name: 'plate',
  qty,
  rings: [
    {
      v: [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ],
    },
  ],
});
const stock = { w: 220, h: 110, edge: 5, gap: 10, rotation: 'half' };
const make = (parts, options = {}) => L.prepare({ parts, stock: { ...stock, ...options } });
test('demo is reproducible, ordered by stable ID and checked at full stock area', () => {
  const j = L.prepare(demo()),
    p = L.run(j),
    report = L.inspect(j, p);
  assert.equal(j.items.length, 17);
  assert.equal(p.length, 17);
  assert.ok(report.ok);
  assert.equal(report.sheets.length, 1);
  assert.ok(Math.abs(report.used - 527813.292) < 0.001);
  assert.equal((report.utilization * 100).toFixed(2), '66.64');
  assert.deepEqual(L.run(j), p);
  assert.deepEqual(
    p.map((q) => q.id),
    Array.from({ length: 17 }, (_, i) => i)
  );
});
test('a mirrored-looking fit can be achieved purely by 180° rotation', () => {
  const l = {
    name: 'angle',
    qty: 2,
    rings: [
      {
        v: [
          [0, 0],
          [80, 0],
          [80, 30],
          [30, 30],
          [30, 80],
          [0, 80],
        ],
      },
    ],
  };
  const job = make([l], { w: 111, h: 80, edge: 0, gap: 1 });
  const placed = L.run(job);
  assert.deepEqual(
    placed.map((p) => p.angle),
    [0, 180]
  );
  assert.deepEqual(
    placed.map((p) => p.x),
    [0, 31]
  );
  assert.ok(L.inspect(job, placed).ok);
  assert.equal(L.inspect(job, placed).sheets.length, 1);
  const fixed = make([l], { w: 111, h: 80, edge: 0, gap: 1, rotation: 'fixed' });
  assert.equal(L.inspect(fixed, L.run(fixed)).sheets.length, 2);
});
test('quarter rotation fits a part that is otherwise oversize', () => {
  const p = plate(80, 200);
  const half = make([p]),
    quarter = make([p], { rotation: 'quarter' });
  assert.deepEqual(L.run(half), []);
  assert.equal(L.run(quarter)[0].angle, 90);
});
test('exact boundaries are accepted, a tiny edge or spacing violation fails', () => {
  const j = make([plate(100, 100, 2)]);
  const p = L.run(j);
  assert.equal(p[1].x, 115);
  assert.equal(p[1].sheet, 0);
  assert.equal(L.inspect(j, [p[0], { ...p[1], x: 114.999 }]).errors[0].code, 'conflict');
  assert.equal(L.inspect(j, [p[0], { ...p[1], x: 115.001 }]).errors[0].code, 'bounds');
  assert.equal(L.inspect(j, [p[0], { ...p[1], x: 215 }]).ok, false);
});
test('too-large items cannot silently disappear during output', () => {
  const j = make([plate(50, 50), plate(250, 100), plate(90, 180)]);
  const placed = L.run(j),
    report = L.inspect(j, placed);
  assert.deepEqual(report.missing, [1, 2]);
  for (const fn of [O.sheetDXF, O.sheetSVG, O.reportCSV, O.bundle]) assert.throws(() => fn(j, placed));
  assert.equal(L.open(JSON.stringify(L.snapshot(j, placed))).placements.length, 1);
});
test('serialized projects are revalidated, not trusted', () => {
  const j = make([plate(60, 60, 2)]),
    p = L.run(j);
  const saved = JSON.stringify(L.snapshot(j, p));
  assert.deepEqual(L.open(saved).placements, p);
  for (const change of [
    { id: 0 },
    { angle: 90 },
    { x: null },
    { x: 1e8 },
    { sheet: -1 },
    { x: 5 },
    { sheet: 2 },
  ]) {
    const broken = JSON.parse(saved);
    Object.assign(broken.placements[1], change);
    assert.throws(() => L.open(JSON.stringify(broken)));
  }
  for (const bad of ['{}', '{"format":"banxu-nest","version":2}', '???'])
    assert.throws(() => L.open(bad));
});
test('sheet settings reject dangerous or nonsensical values', () => {
  for (const bad of [
    { gap: 0 },
    { gap: -1 },
    { gap: NaN },
    { edge: 55 },
    { edge: -1 },
    { edge: Infinity },
    { rotation: 'random' },
    { rotation: 'toString' },
    { w: '300' },
    { w: 0 },
    { h: 100001 },
  ])
    assert.throws(() => make([plate(40, 40)], bad));
  assert.throws(() => make([]));
  for (const qty of [-1, 0, 301, 4.5]) assert.throws(() => make([plate(20, 20, qty)]));
  assert.throws(() => make([plate(20, 20, 201), plate(5, 5, 100)]));
});
test('different sheets need no inter-sheet clearance and utilization counts each sheet', () => {
  const j = make([plate(200, 100, 3)]);
  const p = L.run(j),
    r = L.inspect(j, p);
  assert.equal(r.sheets.length, 3);
  assert.equal(r.total, 220 * 110 * 3);
  assert.equal(r.used, 60000);
  assert.deepEqual(
    p.map((o) => o.sheet),
    [0, 1, 2]
  );
  assert.throws(() => O.sheetDXF(j, p, 3));
});
test('report escapes spreadsheet formulas and SVG markup from filenames', () => {
  const q = plate(90, 90);
  q.name = ' =1+1,"<script>"';
  const j = make([q]),
    p = L.run(j);
  const csv = O.reportCSV(j, p),
    svg = O.sheetSVG(j, p);
  assert.match(csv, /"'=1\+1,""<script>"""/);
  assert.doesNotMatch(svg, /<script>/);
  assert.match(svg, /&lt;script&gt;/);
});
test('batch at the 300 part limit retains all IDs', () => {
  const j = make([plate(40, 32, 300)], { w: 1300, h: 920, gap: 4 });
  const p = L.run(j);
  assert.equal(p.length, 300);
  assert.equal(new Set(p.map((x) => x.id)).size, 300);
  assert.ok(L.inspect(j, p).ok);
});
test('progress is monotonically increasing and ends at completion', () => {
  const j = make([plate(36, 12, 12)]),
    xs = [];
  L.run(j, (n) => xs.push(n));
  assert.equal(xs.at(-1), 1);
  assert.equal(xs[0], 0);
  assert.ok(xs.every((value, i) => !i || value >= xs[i - 1]));
});
test('placement snapshots keep bulge coordinates and holes, never kernel state', () => {
  const j = L.prepare(demo()),
    doc = L.snapshot(j, null);
  const p = JSON.parse(JSON.stringify(doc));
  assert.equal('pose' in p.parts[0], false);
  assert.equal('contours' in p.parts[0], false);
  assert.ok(p.parts[2].rings[0].v.some((v) => v[2] === 1));
  assert.equal(G.prepare(p.parts[0]).rings.length, 6);
});
