#!/usr/bin/env node
// SPDX-License-Identifier: MIT
const fs = require('node:fs');
const path = require('node:path');
const { demo, layout: L, dxf: D, output: O } = require('./index.cjs');
function usage() {
  console.log(
    'Banxu Nest | 板序\n' +
      '  node cli.cjs --demo --out run-one\n' +
      '  node cli.cjs --stock 1200x660 --gap 6 --edge 14 --rotation half [--unit mm] --out new-dir parts.dxf [...]\n' +
      '  node cli.cjs --project sample.banxu.json [--repack] --out new-dir\n' +
      '  node cli.cjs --project sample.banxu.json --check\n' +
      'Options: --rotation fixed|half|quarter  --unit mm|cm|m|in (only for unitless drawings)\n' +
      '         --qty N (per imported part)  --stock-layer (reference border in DXF)\n' +
      'An output directory must be new. No existing files are overwritten.'
  );
}
function run(args) {
  if (!args.length || args.includes('--help')) return usage();
  const opts = {},
    files = [];
  const flags = ['demo', 'check', 'stock-layer', 'repack'];
  const values = ['stock', 'gap', 'edge', 'rotation', 'unit', 'qty', 'out', 'project'];
  for (let i = 0; i < args.length; i++) {
    const key = args[i].slice(2);
    if (!args[i].startsWith('--')) files.push(args[i]);
    else if (flags.includes(key)) opts[key] = true;
    else if (values.includes(key) && args[i + 1] && !args[i + 1].startsWith('--')) opts[key] = args[++i];
    else throw Error('Unknown or incomplete option: ' + args[i]);
  }
  if ([!!opts.demo, !!opts.project, !!files.length].filter(Boolean).length !== 1)
    throw Error('Choose one of --demo, --project, or DXF files.');
  if (!opts.out && !opts.check) throw Error('Use --out <new-dir> or --check');
  if (opts.check && opts.out) throw Error('--check does not write output');
  if (opts.project && ['stock', 'gap', 'edge', 'rotation', 'qty', 'unit'].some((k) => k in opts))
    throw Error('Project settings must be changed in the project itself.');
  if (!files.length && (opts.qty || opts.unit)) throw Error('--qty and --unit need DXF files.');
  if (opts.repack && !opts.project) throw Error('--repack needs a project.');
  function text(file, max) {
    if (!fs.statSync(file).isFile() || fs.statSync(file).size > max * 1024 * 1024)
      throw Error('Invalid file or size: ' + file);
    return fs.readFileSync(file, 'utf8');
  }
  let spec;
  if (opts.project) spec = L.open(text(opts.project, 12));
  else {
    const unit = { mm: 4, cm: 5, m: 6, in: 1 }[opts.unit];
    if (opts.unit && !Number.isInteger(unit)) throw Error('Unknown unit');
    if (files.length > 50) throw Error('Limit: 50 input files');
    if (files.length && !opts.stock) throw Error('Set --stock WIDTHxHEIGHT in mm');
    spec = opts.demo ? demo() : { stock: { edge: 5, gap: 3, rotation: 'half' }, parts: [] };
    for (const file of files) {
      const result = D.read(text(file, 8), path.basename(file), unit);
      if (result.skipped.length)
        console.error('Ignored ' + result.skipped.join(', ') + ' in ' + path.basename(file));
      for (const part of result.parts) spec.parts.push({ ...part, qty: Number(opts.qty ?? 1) });
    }
    if (opts.stock) {
      if (!/^\d+(\.\d+)?x\d+(\.\d+)?$/i.test(opts.stock)) throw Error('Use --stock WIDTHxHEIGHT');
      [spec.stock.w, spec.stock.h] = opts.stock.split(/x/i).map(Number);
    }
    for (const key of ['edge', 'gap']) if (opts[key]) spec.stock[key] = Number(opts[key]);
    if (opts.rotation) spec.stock.rotation = opts.rotation;
  }
  const job = L.prepare(spec);
  if (opts.check && opts.project && !spec.placements && !opts.repack)
    throw Error('This project has no saved placements. Use --repack to compute a layout.');
  const placed = spec.placements && !opts.repack ? spec.placements : L.run(job);
  const r = L.inspect(job, placed);
  console.log(
    JSON.stringify({
      valid: r.ok,
      placed: placed.length,
      required: job.items.length,
      sheets: r.sheets.length,
      utilization_pct: +(r.utilization * 100).toFixed(3),
      net_mm2: +r.used.toFixed(3),
      unplaced: r.missing.map(O.idOf),
      errors: r.errors,
    })
  );
  if (!r.ok) {
    process.exitCode = 2;
    return;
  }
  if (opts.check) return;
  const dir = path.resolve(opts.out);
  fs.mkdirSync(dir);
  const write = (name, content) => fs.writeFileSync(path.join(dir, name), content, { flag: 'wx' });
  for (const s of r.sheets) {
    const stem = 'sheet-' + O.pad(s.index + 1);
    write(stem + '.dxf', O.sheetDXF(job, placed, s.index, opts['stock-layer']));
    write(stem + '.svg', O.sheetSVG(job, placed, s.index));
  }
  write('parts.csv', O.reportCSV(job, placed));
  write('project.banxu.json', JSON.stringify(L.snapshot(job, placed), null, 2) + '\n');
}
try {
  run(process.argv.slice(2));
} catch (e) {
  console.error('Banxu Nest: ' + e.message);
  process.exitCode = 1;
}
