// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { geometry: G, dxf: D, layout: L, demo, output: O } = require('..');
const doc = (data, unit = 4) =>
  [
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$INSUNITS',
    70,
    unit,
    0,
    'ENDSEC',
    0,
    'SECTION',
    2,
    'ENTITIES',
    ...data,
    0,
    'ENDSEC',
    0,
    'EOF',
    '',
  ].join('\n');
const circle = (x, y, r) => [0, 'CIRCLE', 10, x, 20, y, 40, r];
const line = (x, y, u, v) => [0, 'LINE', 10, x, 20, y, 11, u, 21, v];
const raw = (xs) => [
  0,
  'LWPOLYLINE',
  90,
  xs.length,
  70,
  1,
  ...xs.flatMap(([x, y, b = 0]) => [10, x, 20, y, 42, b]),
];
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' != ' + b);
const roundtrip = (part) => {
  const source = G.prepare(part),
    text = O.partDXF(source),
    restored = D.read(text, 'part.dxf');
  assert.equal(restored.parts.length, 1);
  const p = G.prepare(restored.parts[0]);
  assert.equal(p.rings.length, source.rings.length);
  close(p.area, source.area);
  close(p.perimeter, source.perimeter);
  close(p.w, source.w);
  close(p.h, source.h);
};
test('all demo parts round-trip and retain circular segments', () => {
  for (const p of demo().parts) roundtrip(p);
});
test('unit code conversion including override for unitless drawings', () => {
  for (const [unit, f] of [
    [1, 25.4],
    [2, 304.8],
    [4, 1],
    [5, 10],
    [6, 1000],
    [9, 0.0254],
    [10, 914.4],
    [14, 100],
  ]) {
    const r = D.read(doc(circle(0, 0, 2), unit), 'drawing.dxf', 4);
    close(G.prepare(r.parts[0]).w, 4 * f);
    assert.equal(r.assumed, false);
  }
  assert.throws(() => D.read(doc(circle(0, 0, 2), 0)), { code: 'UNITS' });
  assert.equal(D.read(doc(circle(0, 0, 2), 0), 'unit', 1).scale, 25.4);
  assert.throws(() => D.read(doc(circle(0, 0, 3), 99), 'unit', 4));
});
test('headerless drawings require explicit units', () => {
  const s = [0, 'SECTION', 2, 'ENTITIES', ...circle(0, 0, 5), 0, 'ENDSEC', 0, 'EOF', ''].join('\r');
  assert.throws(() => D.read(s), { code: 'UNITS' });
  assert.equal(D.read(s, 'fixture', 4).parts.length, 1);
});
test('separate lines are chained regardless of order or direction', () => {
  const input = doc([
    ...line(0, 0, 30, 0),
    ...line(0, 20, 30, 20),
    ...line(30, 20, 30, 0),
    ...line(0, 0, 0, 20),
  ]);
  const result = D.read('\uFEFF' + input, 'case.DXF');
  assert.equal(result.parts[0].name, 'case');
  close(G.prepare(result.parts[0]).area, 600);
  roundtrip(result.parts[0]);
});
test('reverse an ARC when joining the endpoint of a line', () => {
  // Arc runs from (40,0) to (40,20) anticlockwise. The path traverses it backwards.
  const input = doc([
    ...line(0, 20, 40, 20),
    0,
    'ARC',
    10,
    40,
    20,
    10,
    40,
    10,
    50,
    270,
    51,
    90,
    ...line(0, 0, 40, 0),
    ...line(0, 0, 0, 20),
  ]);
  const part = D.read(input).parts[0];
  close(G.prepare(part).area, 800 + 50 * Math.PI);
  close(G.prepare(part).w, 50);
  roundtrip(part);
});
test('closed legacy POLYLINE with SEQEND and a CIRCLE hole', () => {
  const data = [
    0,
    'POLYLINE',
    66,
    1,
    70,
    1,
    ...[
      [0, 0],
      [20, 0],
      [20, 18],
      [0, 18],
    ].flatMap(([x, y]) => [0, 'VERTEX', 10, x, 20, y, 30, 0]),
    0,
    'SEQEND',
    ...circle(6, 7, 2),
  ];
  const part = D.read(doc(data)).parts[0];
  close(G.prepare(part).area, 360 - Math.PI * 4);
  assert.throws(() => D.read(doc(data.slice(0, -10))));
});
test('open LWPOLYLINE with identical first and last vertices is closed', () => {
  const s = doc(
    raw([
      [0, 0],
      [8, 0],
      [8, 3],
      [0, 3],
      [0, 0],
    ])
  ).replace('70\n1\n', '70\n0\n');
  close(G.prepare(D.read(s).parts[0]).area, 24);
});
test('unsupported entities, planar ambiguity and open geometry fail loudly', () => {
  for (const data of [
    [0, 'INSERT'],
    [0, 'SPLINE'],
    [0, 'ELLIPSE'],
    [0, 'HATCH'],
    [...line(0, 0, 2, 3), 30, 4],
    [...circle(0, 0, 5), 230, -1],
    [...circle(0, 0, 3), 210, 1],
    [...line(0, 0, 20, 0), ...line(20, 0, 20, 20)],
    [
      ...raw([
        [0, 0],
        [4, 0],
        [3, 4],
      ]),
      43,
      2,
    ],
    [...line(0, 0, 1, 0), ...line(1, 0, 2, 0), ...line(1, 0, 1, 3)],
  ])
    assert.throws(() => D.read(doc([...data, ...circle(50, 50, 4)])));
});
test('unsupported binary, NaN, malformed and truncated input is rejected', () => {
  for (const s of [
    'AutoCAD Binary DXF',
    '0\u0000SECTION',
    '',
    doc(circle(1, 1, 'nan')),
    doc(circle(1, 1, 2)).replace('ENDSEC\n0\nEOF', 'EOF'),
    doc([0, 'LWPOLYLINE', 90, 4, 10, 4, 20, 4]),
    '9\n'.repeat(500005),
  ])
    assert.throws(() => D.read(s));
});
test('reported ignored annotation, paper space & reference border layers', () => {
  const s = doc([
    ...circle(0, 0, 10),
    0,
    'TEXT',
    1,
    'note',
    0,
    'CIRCLE',
    67,
    1,
    40,
    3,
    0,
    'LINE',
    8,
    'BX_STOCK',
  ]);
  const result = D.read(s);
  assert.equal(result.parts.length, 1);
  assert.deepEqual(result.skipped, ['TEXT', 'PAPER_SPACE', 'BX_STOCK']);
});
test('export has mm units and no stock border by default, optional border is ignored on read', () => {
  const job = L.prepare(demo()),
    placed = L.run(job);
  const s = O.sheetDXF(job, placed),
    r = D.read(s);
  assert.equal(r.unit, 4);
  assert.equal(r.parts.length, 17);
  assert.match(s, /\r\n42\r\n1\r\n/);
  assert.equal(r.skipped.length, 0);
  close(
    r.parts.map((p) => G.prepare(p).area).reduce((a, b) => a + b, 0),
    L.inspect(job, placed).used
  );
  const framed = D.read(O.sheetDXF(job, placed, 0, true));
  assert.equal(framed.parts.length, 17);
  assert.deepEqual(framed.skipped, ['BX_STOCK']);
});
test('separate small drawings with circles and concave shells reimport on every sheet', () => {
  const spec = demo();
  spec.stock.w = 510;
  spec.stock.h = 300;
  const job = L.prepare(spec),
    p = L.run(job),
    r = L.inspect(job, p);
  assert.ok(r.ok && r.sheets.length > 1);
  for (const sheet of r.sheets) {
    const data = D.read(O.sheetDXF(job, p, sheet.index));
    assert.equal(data.parts.length, sheet.parts.length);
    close(
      data.parts.reduce((sum, p) => sum + G.prepare(p).area, 0),
      sheet.area
    );
  }
});
