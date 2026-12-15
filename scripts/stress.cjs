// SPDX-License-Identifier: MIT
// Seeded exports for verification with a second CAD and geometry stack.
// Use --audit to run scripts/audit.py on each archive. Writes to a new folder.
const fs = require('node:fs'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const { layout: L, dxf: D, demo, output: O } = require('..');
if (!process.argv[2] || process.argv[2].startsWith('-')) {
  console.error('Usage: node scripts/stress.cjs <new-directory> [--audit]');
  process.exit(1);
}
const folder = path.resolve(process.argv[2]),
  audit = process.argv.includes('--audit');
fs.mkdirSync(folder);
let seed = 911029;
const f = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const range = (a, b) => Math.floor(a + f() * (b + 1 - a));
const summary = { jobs: 0, parts: 0, sheets: 0, externalChecks: 0 };
for (let i = 0; i < 36; i++) {
  const spec = demo();
  spec.stock = {
    w: range(430, 1930),
    h: range(310, 1200),
    gap: range(1, 125) / 10,
    edge: range(0, 200) / 10,
    rotation: ['fixed', 'half', 'quarter'][i % 3],
  };
  spec.parts.forEach((p) => (p.qty = range(1, 6)));
  spec.parts.push({
    qty: 2,
    name: 'qa-angled',
    rings: [
      {
        v: [
          [1, 8],
          [86, 0],
          [130, 27, 0.22],
          [123, 78],
          [50, 96],
          [25, 63],
        ],
      },
      { c: [40, 34, 8] },
    ],
  });
  const job = L.prepare(spec),
    placed = L.run(job),
    report = L.inspect(job, placed);
  if (!report.ok) throw Error('Invalid result, job ' + i);
  for (const sheet of report.sheets) {
    const read = D.read(O.sheetDXF(job, placed, sheet.index, i % 2 === 0));
    if (read.parts.length !== sheet.parts.length) throw Error('Lost pieces in job ' + i);
  }
  const target = path.join(folder, 'job-' + O.pad(i + 1) + '.zip');
  fs.writeFileSync(target, O.bundle(job, placed, i % 2 === 0), { flag: 'wx' });
  if (audit) {
    const cmd = spawnSync(process.env.PYTHON || 'python', [path.join(__dirname, 'audit.py'), target], {
      encoding: 'utf8',
    });
    if (cmd.error) throw cmd.error;
    if (cmd.status !== 0 || !JSON.parse(cmd.stdout).valid)
      throw Error('External check failed on ' + target + '\n' + cmd.stderr);
    summary.externalChecks++;
  }
  summary.jobs++;
  summary.sheets += report.sheets.length;
  summary.parts += placed.length;
}
console.log(JSON.stringify(summary));
