// SPDX-License-Identifier: MIT
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const crypto = require('node:crypto');
const { layout: L, output: O, dxf: D, demo } = require('..');

function run(...args) {
  return spawnSync(process.execPath, ['cli.cjs', ...args], {
    cwd: join(__dirname, '..'),
    encoding: 'utf8',
  });
}
function storedEntries(bytes) {
  const data = Buffer.from(bytes);
  const read = (offset) => data.readUInt32LE(offset);
  const entries = new Map();
  let p = 0;
  while (read(p) === 0x04034b50) {
    const nameLength = data.readUInt16LE(p + 26),
      size = read(p + 18);
    const bodyAt = p + 30 + nameLength;
    const name = data.toString('utf8', p + 30, bodyAt);
    assert.ok(!entries.has(name) && !/[\\/]/.test(name));
    assert.equal(data.readUInt16LE(p + 8), 0);
    const body = data.subarray(bodyAt, bodyAt + size);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    assert.equal(~crc >>> 0, read(p + 14));
    entries.set(name, body.toString('utf8'));
    p = bodyAt + size;
  }
  assert.equal(read(p), 0x02014b50);
  assert.equal(read(data.length - 22), 0x06054b50);
  assert.equal(data.readUInt16LE(data.length - 12), entries.size);
  assert.equal(read(data.length - 6), p);
  return entries;
}
test('ZIP is deterministic and carries editable project, CSV and verified per-sheet files', () => {
  const spec = demo();
  spec.stock.w = 760;
  spec.stock.h = 500;
  const job = L.prepare(spec),
    p = L.run(job),
    r = L.inspect(job, p);
  const z = O.bundle(job, p),
    entries = storedEntries(z);
  assert.deepEqual(z, O.bundle(job, p));
  assert.equal(entries.size, 2 + 2 * r.sheets.length);
  assert.equal(entries.get('parts.csv').trimEnd().split('\n').length, 18);
  assert.deepEqual(L.open(entries.get('project.banxu.json')).placements, p);
  for (const sheet of r.sheets) {
    const stem = 'sheet-' + O.pad(sheet.index + 1);
    assert.equal(D.read(entries.get(stem + '.dxf')).parts.length, sheet.parts.length);
    assert.equal(entries.get(stem + '.svg'), O.sheetSVG(job, p, sheet.index));
  }
});
test('CLI checks the shipped project and a pair of interlocking DXF parts', () => {
  const r = run('--project', 'examples/kit.banxu.json', '--check');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).placed, 17);
  const q = run(
    '--stock',
    '111x80',
    '--gap',
    '1',
    '--edge',
    '0',
    '--qty',
    '2',
    '--check',
    'examples/angle.dxf'
  );
  assert.equal(q.status, 0, q.stderr);
  assert.equal(JSON.parse(q.stdout).sheets, 1);
});
test('CLI returns code 2 on a partial job, 1 on invalid input or existing output directory', () => {
  const r = run('--demo', '--stock', '180x400', '--check');
  assert.equal(r.status, 2);
  assert.ok(JSON.parse(r.stdout).unplaced.length);
  assert.equal(run('--demo', '--stock', 'nonsense', '--check').status, 1);
  assert.equal(run('--demo', '--out', 'examples').status, 1);
  assert.equal(run('--demo', '--check', '--gap', 'NaN').status, 1);
});
test('shipped sample DXFs match the generator', () => {
  const job = L.prepare(demo()),
    p = L.run(job);
  assert.equal(
    readFileSync(join(__dirname, '../examples/sheet-01.dxf'), 'utf8').replace(/\r?\n/g, '\r\n'),
    O.sheetDXF(job, p)
  );
  assert.equal(
    readFileSync(join(__dirname, '../examples/sheet-01.svg'), 'utf8').trim(),
    O.sheetSVG(job, p)
  );
});
test('source fingerprint can be recomputed on CRLF checkouts', () => {
  const source = readFileSync(join(__dirname, '../src/predicates.cpp'), 'utf8');
  const normalized = (x) => crypto.createHash('sha256').update(x.replace(/\r\n/g, '\n')).digest('hex');
  assert.equal(normalized(source), normalized(source.replace(/\r?\n/g, '\r\n')));
});
test('project titles and non-ASCII part names survive round-trip without HTML execution', () => {
  const j = L.prepare(demo());
  const saved = L.snapshot(j, null);
  const p = L.open(JSON.stringify({ ...saved, title: '测试图纸\n1' }));
  assert.equal(p.title, '测试图纸 1');
  assert.equal(p.parts[0].name, '传动座板');
  const bad = demo();
  bad.parts[0].rings[1].c[0] = null;
  assert.throws(() => L.prepare(bad));
});
