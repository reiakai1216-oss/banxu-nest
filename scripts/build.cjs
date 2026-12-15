// SPDX-License-Identifier: MIT
// Bundle a single, offline HTML file. No network or external build tools.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
process.chdir(path.join(__dirname, '..'));
const get = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const kernelHash = crypto.createHash('sha256').update(get('src/predicates.cpp')).digest('hex');
if (!get('src/kernel.generated.js').includes('SHA256(source) ' + kernelHash)) {
  throw Error('Stale geometry module. Run node scripts/kernel.cjs first.');
}
const html = get('index.html')
  .replace(
    /<link rel="stylesheet" href="web\/style.css"\s*\/?>/,
    () => '<style>\n' + get('web/style.css') + '\n</style>'
  )
  // Static hosting can cache scripts after an update. Ignore their version suffix offline.
  .replace(/<script src="((?:web|src)\/[a-z.]+\.js)(?:\?v=[\d.]+)?"><\/script>/gi, (_, p) => {
    const js = get(p);
    if (/<\/script/i.test(js)) throw Error('Unexpected closing script tag: ' + p);
    return '<script>\n' + js + '\n</script>';
  });
if (html.includes('<script src=') || !html.includes('<style>') || html.includes('href="web/style.css"'))
  throw Error('Unbundled web resource');
fs.mkdirSync('dist', { recursive: true });
const file = 'dist/Banxu-Nest-' + require('../package.json').version + '.html';
const license = '<!--\n' + get('LICENSE').trim() + '\n-->\n';
fs.writeFileSync(
  file,
  html.replace('<html lang=', () => license + '<html lang=')
);
console.log(file, fs.statSync(file).size, 'bytes');
