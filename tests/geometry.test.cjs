// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  crypto = require('node:crypto');
const { geometry: G, layout: L, demo } = require('..');
const rect = (w, h, x = 0, y = 0) => ({
  v: [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ],
});
const part = (...rings) => ({ name: 'part', qty: 1, rings });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b);
test('embedded kernel matches its C++ source fingerprint and has no imports', () => {
  const bytes = Buffer.from(require('../src/kernel.generated'), 'base64');
  const mod = new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  const source = fs.readFileSync(require.resolve('../src/predicates.cpp'), 'utf8').replace(/\r\n/g, '\n');
  const hash = crypto.createHash('sha256').update(source).digest('hex');
  assert.ok(fs.readFileSync(require.resolve('../src/kernel.generated'), 'utf8').includes(hash));
});
test('origin normalization and exact area with a circular opening', () => {
  const p = G.prepare(part(rect(40, 30, -21, -13), { c: [0, 0, 8] }));
  near(p.area, 1200 - 64 * Math.PI);
  near(p.perimeter, 140 + 16 * Math.PI);
  assert.deepEqual(p.rings[1].c, [21, 13, 8]);
});
test('large world coordinates do not distort a small net area', () => {
  near(G.prepare(part(rect(0.5, 0.25, 8500000, 1000000))).area, 0.125);
});
test('bulges of both signs reconstruct a circle and preserve radius', () => {
  for (const sign of [1, -1]) {
    const ring = G.flatten({
      v: [
        [0, 0, sign],
        [20, 0, sign],
      ],
    });
    near(ring.area, Math.PI * 100);
    near(ring.length, Math.PI * 20);
    near(ring.w, 20);
    near(ring.h, 20);
    assert.ok(ring.error > 0 && ring.error <= G.tolerance + 1e-12);
  }
});
test('a quarter-turn sector uses circular segment area, not polygon area', () => {
  const ring = G.flatten({
    v: [
      [0, 0],
      [20, 0, Math.tan(Math.PI / 8)],
      [0, 20],
    ],
  });
  near(ring.area, Math.PI * 100);
  near(ring.length, 40 + 10 * Math.PI);
});
test('rotation is counter-clockwise about a normalized bounding box', () => {
  const p = G.prepare(part(rect(80, 30), { c: [8, 13, 4] }));
  for (const [angle, answer] of [
    [0, [8, 13]],
    [90, [17, 8]],
    [180, [72, 17]],
    [270, [13, 72]],
  ]) {
    const q = G.pose(p, angle);
    near(q.left, 0);
    near(q.bottom, 0);
    const rings = G.placedRings(p, { angle, x: 11, y: 7 });
    assert.deepEqual(rings[1].c, [11 + answer[0], 7 + answer[1], 4]);
  }
  assert.throws(() => G.pose(p, 60));
});
test('straight clearance allows equality, detects edge contact and diagonal shortfall', () => {
  const a = G.flatten(rect(10, 10));
  assert.equal(G.relation(a, a, 12, 0, 2), 0);
  assert.equal(G.relation(a, a, 11.9999, 0, 2), 1);
  assert.equal(G.relation(a, a, 10, 0), 1);
  assert.equal(G.relation(a, a, 13, 14, 5), 0);
  assert.equal(G.relation(a, a, 13, 13.999, 5), 1);
});
test('strict containment and crossing with no enclosed vertices', () => {
  const a = G.flatten(rect(20, 20)),
    b = G.flatten(rect(5, 5, 5, 5));
  assert.equal(G.relation(a, b), 3);
  assert.equal(G.relation(b, a), 2);
  assert.equal(G.relation(G.flatten(rect(2, 10, 3, 0)), G.flatten(rect(12, 2, -1, 4))), 1);
});
test('bad vertices, degeneracies, spikes, self-crossings, and holes are rejected', () => {
  const bad = [
    {
      v: [
        [0, 0],
        [5, 0],
        [5, 0],
        [0, 3],
      ],
    },
    {
      v: [
        [0, 0],
        [4, 4],
        [0, 4],
        [4, 0],
      ],
    },
    {
      v: [
        [0, 0],
        [4, 0],
        [2, 0],
        [4, 4],
        [0, 5],
      ],
    },
    {
      v: [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    },
    { c: [0, 0, 0] },
    { c: [0, NaN, 1] },
    {
      v: [
        [1, 1],
        [null, 3],
        [4, 5],
      ],
    },
  ];
  for (const x of bad) assert.throws(() => G.prepare(part(x)));
  assert.throws(() => G.prepare(part(rect(20, 20), rect(3, 2, -1, 2))));
  assert.throws(() => G.prepare(part(rect(20, 20), rect(4, 3, 2, 2), rect(4, 3, 3, 3))));
});
test('even-odd containment assigns a nested island as a separate part', () => {
  const parts = G.fromLoops([rect(6, 6, 5, 5), rect(20, 20), rect(15, 15, 2, 2)], 'island');
  assert.deepEqual(
    parts.map((p) => p.rings.length),
    [2, 1]
  );
  near(
    parts.map((p) => G.prepare(p).area).reduce((a, b) => a + b),
    400 - 225 + 36
  );
  assert.throws(() => G.fromLoops([rect(20, 20), rect(20, 20, 20, 0)], 'touching'));
});
test('conservative checks do not allow an extra item in a hole', () => {
  const spec = {
    stock: { w: 100, h: 100, edge: 0, gap: 1, rotation: 'fixed' },
    parts: [part(rect(100, 100), rect(70, 70, 15, 15)), part(rect(12, 10))],
  };
  const job = L.prepare(spec),
    pl = L.run(job);
  assert.equal(L.inspect(job, pl).sheets.length, 2);
  pl[1] = { ...pl[1], sheet: 0, x: 39, y: 45 };
  assert.equal(L.inspect(job, pl).errors[0].code, 'conflict');
});
test('all demo parts have positive net area and valid poses', () => {
  for (const part of demo().parts) {
    const prepared = G.prepare(part);
    for (const angle of [0, 90, 180, 270]) {
      const q = G.pose(prepared, angle);
      near(q.w, angle % 180 ? prepared.h : prepared.w);
      near(q.h, angle % 180 ? prepared.w : prepared.h);
      assert.ok(prepared.area > 0 && prepared.area <= q.w * q.h);
    }
  }
});
test('seeded axis-aligned rectangles agree with an independent analytic oracle', () => {
  let seed = 44417;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const a = G.flatten(rect(20, 35)),
    b = G.flatten(rect(17, 5));
  for (let i = 0; i < 3000; i++) {
    const x = rnd() * 100 - 50,
      y = rnd() * 100 - 50,
      gap = rnd() * 8 + 0.01;
    const distance = Math.hypot(Math.max(-x - 17, x - 20, 0), Math.max(-y - 5, y - 35, 0));
    assert.equal(Boolean(G.relation(a, b, x, y, gap)), distance < gap);
    assert.equal(Boolean(G.relation(b, a, -x, -y, gap)), distance < gap);
  }
});
