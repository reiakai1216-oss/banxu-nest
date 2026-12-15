// SPDX-License-Identifier: MIT
// Small ASCII DXF codec. Refuse unsupported geometry instead of dropping cuts.
function createDxf(G) {
  'use strict';
  const scales = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 9: 0.0254, 10: 914.4, 14: 100 };
  const num = (s) => {
    if (typeof s === 'number' && Number.isFinite(s)) return s;
    if (
      typeof s !== 'string' ||
      !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s.trim()) ||
      !Number.isFinite(Number(s))
    )
      throw Error('无效或缺失的数值 / Missing or invalid DXF number');
    return Number(s);
  };
  const integer = (x) => {
    const n = num(x);
    if (!Number.isSafeInteger(n)) throw Error('无效整数 / Invalid DXF integer');
    return n;
  };
  function near(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]) <= 0.0001;
  }
  function stitch(chains) {
    // Match endpoints in either direction. A backward path needs each
    // outgoing bulge moved to the previous vertex and its sign reversed.
    const reverse = (v) =>
      Array.from(v, (_, i) => {
        const j = v.length - 1 - i;
        return [v[j][0], v[j][1], j > 0 ? -v[j - 1][2] : 0];
      });
    const loops = [];
    const grid = new Map(),
      remaining = new Set(chains);
    const index = (p) => [Math.floor(p[0] * 10000), Math.floor(p[1] * 10000)];
    for (const v of chains) {
      for (const end of [false, true]) {
        const p = end ? v.at(-1) : v[0],
          key = index(p).join(',');
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push({ v, end, p });
      }
    }
    while (remaining.size) {
      const first = remaining.values().next().value;
      remaining.delete(first);
      const path = first.slice();
      while (!near(path.at(-1), path[0])) {
        const tip = path.at(-1),
          [x, y] = index(tip);
        let hit = null;
        for (let i = -1; i <= 1; ++i)
          for (let j = -1; j <= 1; ++j) {
            const candidates = grid.get(x + i + ',' + (y + j));
            if (!candidates) continue;
            for (const item of candidates) {
              if (!remaining.has(item.v) || !near(tip, item.p)) continue;
              if (hit) throw Error('端点分叉，请清理重复线 / Ambiguous endpoint');
              hit = item;
            }
          }
        if (!hit)
          throw Error(
            '轮廓未闭合，请连接断点 / Open contour near ' +
              tip[0].toFixed(3) +
              ', ' +
              tip[1].toFixed(3) +
              ' mm'
          );
        remaining.delete(hit.v);
        const v = hit.end ? reverse(hit.v) : hit.v;
        path.pop();
        path.push(...v);
        if (path.length > G.limit + 1) throw Error('轮廓过于复杂 / Too many segments');
      }
      path.pop();
      loops.push({ v: path });
    }
    return loops;
  }
  function read(text, name = 'DXF', unitIfMissing) {
    if (
      typeof text !== 'string' ||
      text.length > 8 * 1024 * 1024 ||
      text.includes('\0') ||
      /^AutoCAD Binary DXF/i.test(text)
    )
      throw Error('仅接受 8 MiB 以内的 ASCII DXF / ASCII DXF only');
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    if (lines.length % 2 || !lines.length || lines.length > 500000)
      throw Error('DXF 行数无效 / Invalid DXF structure');
    const pairs = [];
    let unit = 0,
      group = '',
      inEntities = false,
      end = false,
      saw = false;
    for (let i = 0; i < lines.length; i += 2) {
      const code = integer(lines[i]),
        value = lines[i + 1].trim();
      if (code === 999) continue;
      if (code === 0) {
        group = value.toUpperCase();
        if (group === 'ENDSEC') {
          if (inEntities) end = true;
          inEntities = false;
          continue;
        }
        if (group === 'EOF') break;
      }
      if (group === 'SECTION' && code === 2) {
        group = value.toUpperCase();
        inEntities = group === 'ENTITIES';
        saw ||= inEntities;
        continue;
      }
      if (group === 'HEADER' && code === 9 && value === '$INSUNITS') {
        if (integer(lines[i + 2]) !== 70) throw Error('单位声明错误 / Invalid $INSUNITS');
        unit = integer(lines[i + 3]);
      }
      if (inEntities) pairs.push([code, value]);
    }
    if (!saw || !end) throw Error('缺少完整 ENTITIES 区段 / Missing or incomplete ENTITIES section');
    if (unit === 0 && unitIfMissing === undefined) {
      const e = Error('请确认图纸单位 / Select units for this unitless DXF');
      e.code = 'UNITS';
      throw e;
    }
    const unitId = unit === 0 ? integer(unitIfMissing) : unit;
    const scale = scales[unitId];
    if (typeof scale !== 'number') throw Error('不支持该单位 / Unsupported INSUNITS: ' + unitId);
    const entities = [];
    for (const [code, value] of pairs) {
      if (code === 0) entities.push({ type: value.toUpperCase(), pairs: [] });
      else if (entities.length) entities.at(-1).pairs.push([code, value]);
    }
    if (entities.length > 25000) throw Error('实体过多 / Too many entities');
    const loops = [],
      chains = [],
      skipped = new Set();
    let vertices = 0;
    const get = (e, c, fallback) => e.pairs.find((p) => p[0] === c)?.[1] ?? fallback;
    const f = (e, c, d) => num(get(e, c, d));
    const flag = (e) => integer(get(e, 70, 0));
    const coord = (e, c) => f(e, c) * scale;
    const point = (e) => [coord(e, 10), coord(e, 20), f(e, 42, 0)];
    const ensureFlat = (e) => {
      if (
        f(e, 210, 0) !== 0 ||
        f(e, 220, 0) !== 0 ||
        f(e, 230, 1) !== 1 ||
        f(e, 30, 0) !== 0 ||
        f(e, 31, 0) !== 0 ||
        f(e, 38, 0) !== 0 ||
        f(e, 39, 0) !== 0
      )
        throw Error('请先投影到 XY 平面 / Non-planar or nonzero elevation: ' + e.type);
    };
    const checkWidth = (e) => {
      if (e.pairs.some(([c, v]) => [40, 41, 43].includes(c) && num(v) !== 0))
        throw Error('请先将有宽度的多段线转为轮廓 / Polyline width must be zero');
    };
    const accept = (v, closed) => {
      vertices += v.length;
      if (v.length > G.limit + 1 || vertices > 50000) throw Error('顶点过多 / Too many vertices');
      if (v.length < 2) throw Error('线段缺少顶点 / Insufficient vertices');
      if (near(v[0], v.at(-1))) {
        v.pop();
        closed = true;
      }
      if (closed) loops.push({ v });
      else {
        v.at(-1)[2] = 0;
        chains.push(v);
      }
    };
    for (let i = 0; i < entities.length; ++i) {
      const e = entities[i],
        typ = e.type,
        layer = get(e, 8, '0').toUpperCase();
      if (
        f(e, 67, 0) === 1 ||
        ['BX_STOCK', 'BX_INFO'].includes(layer) ||
        ['TEXT', 'MTEXT', 'DIMENSION', 'POINT', 'LEADER', 'ATTRIB', 'ATTDEF'].includes(typ)
      ) {
        skipped.add(
          f(e, 67, 0) === 1 ? 'PAPER_SPACE' : layer === 'BX_STOCK' || layer === 'BX_INFO' ? layer : typ
        );
        if (typ === 'POLYLINE')
          while (i + 1 < entities.length && ['VERTEX', 'SEQEND'].includes(entities[i + 1].type)) ++i;
        continue;
      }
      ensureFlat(e);
      if (typ === 'CIRCLE' || typ === 'ARC') {
        const x = coord(e, 10),
          y = coord(e, 20),
          r = coord(e, 40);
        if (!(r > 0)) throw Error('半径无效 / Invalid radius');
        if (typ === 'CIRCLE') loops.push({ c: [x, y, r] });
        else {
          const a = (f(e, 50) * Math.PI) / 180,
            b = (f(e, 51) * Math.PI) / 180;
          const sweep = (((b - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          if (sweep < 1e-10) throw Error('圆弧角度无效 / Invalid arc');
          const p = (t) => [x + r * Math.cos(t), y + r * Math.sin(t), 0];
          const start = p(a);
          start[2] = Math.tan(sweep / 4);
          accept([start, p(b)], false);
        }
      } else if (typ === 'LINE')
        accept(
          [
            [coord(e, 10), coord(e, 20), 0],
            [coord(e, 11), coord(e, 21), 0],
          ],
          false
        );
      else if (typ === 'LWPOLYLINE') {
        checkWidth(e);
        const v = [];
        for (const [code, s] of e.pairs) {
          if (code === 10) v.push([num(s) * scale, undefined, 0]);
          if (code === 20 || code === 42) {
            if (!v.length) throw Error('顶点顺序无效 / Invalid vertex order');
            if (code === 20) v.at(-1)[1] = num(s) * scale;
            else v.at(-1)[2] = num(s);
          }
        }
        if (v.length !== integer(get(e, 90, v.length)) || v.some((p) => p[1] === undefined))
          throw Error('多段线顶点不完整 / Missing polyline vertices');
        accept(v, Boolean(flag(e) & 1));
      } else if (typ === 'POLYLINE') {
        checkWidth(e);
        if (flag(e) & 126) throw Error('仅支持平面多段线 / Unsupported polyline flags');
        const v = [];
        while (entities[i + 1]?.type === 'VERTEX') {
          const vertex = entities[++i];
          ensureFlat(vertex);
          checkWidth(vertex);
          if (flag(vertex)) throw Error('不支持拟合顶点或网格 / Unsupported VERTEX');
          v.push(point(vertex));
        }
        if (entities[++i]?.type !== 'SEQEND') throw Error('缺少 SEQEND / Incomplete POLYLINE');
        accept(v, Boolean(flag(e) & 1));
      } else throw Error('请转为二维多段线 / Convert to 2D polylines: ' + typ.slice(0, 40));
    }
    loops.push(...stitch(chains));
    const parts = G.fromLoops(
      loops,
      String(name)
        .replace(/\.dxf$/i, '')
        .trim()
        .slice(0, 88) || 'DXF'
    );
    return { parts, skipped: [...skipped], unit: unitId, scale, assumed: !unit };
  }

  function write(entities, width, height) {
    const lines = [];
    const format = (n) => {
      if (!Number.isFinite(n)) throw Error('无效导出坐标 / Invalid export coordinate');
      return String(+n.toFixed(10));
    };
    function add(...pairs) {
      for (const p of pairs) lines.push(typeof p === 'number' ? format(p) : p);
    }
    let counter = 0x30;
    const id = () => (counter++).toString(16).toUpperCase();
    add(
      0,
      'SECTION',
      2,
      'HEADER',
      9,
      '$ACADVER',
      1,
      'AC1015',
      9,
      '$INSUNITS',
      70,
      4,
      9,
      '$MEASUREMENT',
      70,
      1,
      9,
      '$EXTMIN',
      10,
      0,
      20,
      0,
      30,
      0,
      9,
      '$EXTMAX',
      10,
      width,
      20,
      height,
      30,
      0,
      9,
      '$HANDSEED',
      5,
      'FFFFFF',
      0,
      'ENDSEC'
    );
    add(0, 'SECTION', 2, 'TABLES');
    const table = (name, handle, n) =>
      add(0, 'TABLE', 2, name, 5, handle, 330, '0', 100, 'AcDbSymbolTable', 70, n);
    table('LTYPE', '2', 1);
    add(
      0,
      'LTYPE',
      5,
      id(),
      330,
      '2',
      100,
      'AcDbSymbolTableRecord',
      100,
      'AcDbLinetypeTableRecord',
      2,
      'CONTINUOUS',
      70,
      0,
      3,
      'Solid line',
      72,
      65,
      73,
      0,
      40,
      0,
      0,
      'ENDTAB'
    );
    const layers = { 0: 7, BX_OUTER: 3, BX_HOLE: 5, BX_STOCK: 8, BX_INFO: 9 };
    table('LAYER', '3', Object.keys(layers).length);
    for (const [name, color] of Object.entries(layers)) {
      add(
        0,
        'LAYER',
        5,
        id(),
        330,
        '3',
        100,
        'AcDbSymbolTableRecord',
        100,
        'AcDbLayerTableRecord',
        2,
        name,
        70,
        0,
        62,
        color,
        6,
        'CONTINUOUS',
        290,
        name === 'BX_STOCK' || name === 'BX_INFO' ? 0 : 1
      );
    }
    add(0, 'ENDTAB');
    table('BLOCK_RECORD', '4', 2);
    for (const [handle, name] of [
      ['D', '*Model_Space'],
      ['E', '*Paper_Space'],
    ])
      add(
        0,
        'BLOCK_RECORD',
        5,
        handle,
        330,
        '4',
        100,
        'AcDbSymbolTableRecord',
        100,
        'AcDbBlockTableRecord',
        2,
        name
      );
    add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS');
    for (const [handle, name] of [
      ['D', '*Model_Space'],
      ['E', '*Paper_Space'],
    ]) {
      add(
        0,
        'BLOCK',
        5,
        id(),
        330,
        handle,
        100,
        'AcDbEntity',
        8,
        '0',
        100,
        'AcDbBlockBegin',
        2,
        name,
        70,
        0,
        10,
        0,
        20,
        0,
        30,
        0,
        3,
        name,
        1,
        '',
        0,
        'ENDBLK',
        5,
        id(),
        330,
        handle,
        100,
        'AcDbEntity',
        8,
        '0',
        100,
        'AcDbBlockEnd'
      );
    }
    add(0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    for (const { ring, layer } of entities) {
      if (!Object.hasOwn(layers, layer)) throw Error('Invalid layer');
      add(0, ring.c ? 'CIRCLE' : 'LWPOLYLINE', 5, id(), 330, 'D', 100, 'AcDbEntity', 8, layer);
      if (ring.c) add(100, 'AcDbCircle', 10, ring.c[0], 20, ring.c[1], 30, 0, 40, ring.c[2]);
      else {
        add(100, 'AcDbPolyline', 90, ring.v.length, 70, 1);
        for (const [x, y, b] of ring.v) {
          add(10, x, 20, y);
          if (b) add(42, b);
        }
      }
    }
    add(0, 'ENDSEC', 0, 'EOF');
    return lines.join('\r\n') + '\r\n';
  }
  return { read, write };
}
if (typeof module !== 'undefined') module.exports = createDxf;
