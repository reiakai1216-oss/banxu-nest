// SPDX-License-Identifier: MIT
const fs = require('node:fs');
const path = require('node:path');
const { layout: L, output: O, dxf: D, demo } = require('..');
process.chdir(path.join(__dirname, '..'));
const folder = path.join('examples', 'parts');
fs.mkdirSync(folder, { recursive: true });
const spec = demo(),
  job = L.prepare(spec),
  placed = L.run(job);
const names = ['motor-plate', 'gusset', 'link', 'rail-bracket', 'flange'];
for (const [i, part] of job.parts.entries()) {
  fs.writeFileSync(path.join(folder, O.pad(i + 1) + '-' + names[i] + '.dxf'), O.partDXF(part));
}
const write = (name, text) => fs.writeFileSync(path.join('examples', name), text);
write('kit.banxu.json', JSON.stringify(L.snapshot(job, placed), null, 2) + '\n');
write('sheet-01.dxf', O.sheetDXF(job, placed));
write('sheet-01.svg', O.sheetSVG(job, placed) + '\n');
const angle = {
  v: [
    [0, 0],
    [80, 0],
    [80, 30],
    [30, 30],
    [30, 80],
    [0, 80],
  ],
};
const angleJob = L.prepare({
  parts: [{ name: 'L-80', qty: 2, rings: [angle] }],
  stock: { w: 111, h: 80, edge: 0, gap: 1, rotation: 'half' },
});
write('interlock.banxu.json', JSON.stringify(L.snapshot(angleJob, L.run(angleJob)), null, 2) + '\n');
write('angle.dxf', D.write([{ ring: angle, layer: 'BX_OUTER' }], 80, 80));
const info = L.inspect(job, placed);
console.log(
  'Synthetic example:',
  placed.length,
  'parts,',
  info.sheets.length,
  'sheet,',
  (info.utilization * 100).toFixed(2) + '% net yield.'
);
