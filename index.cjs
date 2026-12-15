// SPDX-License-Identifier: MIT
const geometry = require('./src/geometry')(require('./src/kernel.generated'));
const layout = require('./src/layout')(geometry);
const dxf = require('./src/dxf')(geometry);
const demo = require('./src/demo');
const output = require('./src/output')(geometry, layout, dxf);
module.exports = { geometry, layout, dxf, demo, output };
