// SPDX-License-Identifier: MIT
function createOutput(G, L, D) {
  'use strict';
  const enc = new TextEncoder();
  const palette = [
    ['#99ddd0', '#117865', '#06483f'],
    ['#ffcb87', '#b36915', '#6c3900'],
    ['#a2cbfa', '#326cb1', '#194679'],
    ['#bdb9f3', '#665bad', '#453979'],
    ['#ffaead', '#b84c50', '#802c31'],
    ['#c6df85', '#648630', '#354d18'],
    ['#8ddcea', '#1a7d91', '#145363'],
    ['#f2b5d2', '#a75580', '#742753'],
  ];
  const fmt = (n) => String(+n.toFixed(6));
  const pad = (n) => String(n).padStart(2, '0');
  const idOf = (i) => 'P' + pad(i + 1);
  const xml = (s) =>
    String(s).replace(
      /[<>&"']/g,
      (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]
    );
  function valid(job, placements) {
    const info = L.inspect(job, placements);
    if (!info.ok) throw Error('请排完全部零件并通过检查 / Cannot export incomplete or invalid layout');
    return info;
  }
  function sheetDXF(job, placements, index = 0, includeStock = false) {
    const sheet = valid(job, placements).sheets[index];
    if (!sheet) throw Error('Unknown sheet');
    const { w, h } = job.stock,
      entities = [];
    if (includeStock)
      entities.push({
        layer: 'BX_STOCK',
        ring: {
          v: [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
          ],
        },
      });
    for (const q of sheet.parts) {
      const rings = G.placedRings(job.parts[q.type], q);
      for (let i = 1; i < rings.length; ++i) entities.push({ layer: 'BX_HOLE', ring: rings[i] });
      entities.push({ layer: 'BX_OUTER', ring: rings[0] });
    }
    return D.write(entities, w, h);
  }
  function partDXF(part) {
    return D.write(
      part.rings.map((ring, i) => ({ ring, layer: i ? 'BX_HOLE' : 'BX_OUTER' })),
      part.w,
      part.h
    );
  }
  function cell(value) {
    let s = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ');
    if (/^\s*[=+\-@＝＋－＠]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function reportCSV(job, placements) {
    const report = valid(job, placements);
    const lines = [
      'sheet,part_id,name,type,copy,x_mm,y_mm,rotation_deg,width_mm,height_mm,net_mm2,perimeter_mm,sheet_utilization_pct',
    ];
    for (const s of report.sheets) {
      for (const q of s.parts) {
        const part = job.parts[q.type];
        lines.push(
          [
            s.index + 1,
            idOf(q.id),
            cell(part.name),
            q.type + 1,
            job.items[q.id].copy + 1,
            fmt(q.x),
            fmt(q.y),
            q.angle,
            fmt(q.pose.w),
            fmt(q.pose.h),
            fmt(part.area),
            fmt(part.perimeter),
            fmt((100 * s.area) / (job.stock.w * job.stock.h)),
          ].join(',')
        );
      }
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
  function pathOf(part) {
    return part.contours
      .map((c) => {
        const p = c.flat,
          seg = [];
        for (let i = 0; i < p.length; i += 2) seg.push((i ? 'L' : 'M') + fmt(p[i]) + ' ' + fmt(p[i + 1]));
        return seg.join('') + 'Z';
      })
      .join('');
  }
  const labels = new WeakMap();
  function labelPoint(part) {
    if (labels.has(part)) return labels.get(part);
    // Choose an interior label anchor, away from bolt holes and notches.
    const score = (x, y) => {
      let inMaterial = false,
        nearest = Infinity;
      for (const loop of part.contours) {
        const v = loop.flat;
        for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) {
          const u = v[j],
            w = v[j + 1],
            dx = v[i] - u,
            dy = v[i + 1] - w;
          if (w > y !== v[i + 1] > y && x < u + (dx * (y - w)) / dy) inMaterial = !inMaterial;
          const t = Math.min(1, Math.max(0, ((x - u) * dx + (y - w) * dy) / (dx * dx + dy * dy)));
          nearest = Math.min(nearest, (x - u - t * dx) ** 2 + (y - w - t * dy) ** 2);
        }
      }
      return inMaterial ? Math.sqrt(nearest) : -1;
    };
    let best = { x: part.w / 2, y: part.h / 2, r: -1 },
      max = -Infinity;
    const n = part.contours[0].flat.length > 2000 ? 8 : 16;
    for (let i = 1; i < n; ++i)
      for (let j = 1; j < n; ++j) {
        const x = (part.w * i) / n,
          y = (part.h * j) / n,
          r = score(x, y);
        const weight = r - 0.1 * Math.hypot(x - part.w / 2, y - part.h / 2);
        if (r > 0 && weight > max) {
          best = { x, y, r };
          max = weight;
        }
      }
    labels.set(part, best);
    return best;
  }
  function labelPosition(part, q) {
    const { x, y, r } = labelPoint(part),
      { angle, pose } = q;
    const uv = angle === 90 ? [-y, x] : angle === 180 ? [-x, -y] : angle === 270 ? [y, -x] : [x, y];
    return { x: q.x + pose.tx + uv[0], y: q.y + pose.ty + uv[1], r };
  }
  function sheetSVG(job, placements, index = 0) {
    const sheet = valid(job, placements).sheets[index];
    if (!sheet) throw Error('Unknown sheet');
    const { w, h, edge } = job.stock,
      line = Math.min(w, h) / 620;
    const markup = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
        w +
        ' ' +
        h +
        '" width="' +
        w +
        'mm" height="' +
        h +
        'mm">',
      '<title>Banxu Nest · ' + (index + 1) + '</title>',
      '<rect width="100%" height="100%" fill="white"/>',
      '<rect x="' +
        edge +
        '" y="' +
        edge +
        '" width="' +
        (w - 2 * edge) +
        '" height="' +
        (h - 2 * edge) +
        '" fill="none" stroke="#b7c4ca" stroke-width="' +
        line +
        '" stroke-dasharray="' +
        3 * line +
        ' ' +
        3 * line +
        '"/>',
    ];
    for (const q of sheet.parts) {
      const part = job.parts[q.type],
        [fill, stroke, ink] = palette[q.type % palette.length];
      const l = labelPosition(part, q);
      markup.push(
        '<path fill="' +
          fill +
          '" stroke="' +
          stroke +
          '" stroke-width="' +
          fmt(line * 1.5) +
          '" fill-rule="evenodd" transform="translate(' +
          fmt(q.x + q.pose.tx) +
          ' ' +
          fmt(h - q.y - q.pose.ty) +
          ') scale(1 -1) rotate(' +
          q.angle +
          ')" d="' +
          pathOf(part) +
          '"><title>' +
          idOf(q.id) +
          ' · ' +
          xml(part.name) +
          '</title></path>'
      );
      if (l.r > line * 6)
        markup.push(
          '<text fill="' +
            ink +
            '" x="' +
            fmt(l.x) +
            '" y="' +
            fmt(h - l.y) +
            '" font-size="' +
            fmt(Math.min(l.r * 0.79, line * 15)) +
            '" font-family="sans-serif" font-weight="bold" text-anchor="middle" dominant-baseline="central">' +
            idOf(q.id) +
            '</text>'
        );
    }
    markup.push('</svg>');
    return markup.join('\n');
  }

  // ZIP32 with stored entries, UTF-8 flags and deterministic timestamps.
  const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  function crc32(bytes) {
    let c = 0xffffffff;
    for (const v of bytes) c = table[(c ^ v) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zip(entries) {
    const data = [],
      directory = [];
    let at = 0,
      cdSize = 0;
    for (const [name, text] of entries) {
      const file = enc.encode(name),
        body = enc.encode(text),
        crc = crc32(body);
      for (const central of [false, true]) {
        const head = new Uint8Array((central ? 46 : 30) + file.length);
        const view = new DataView(head.buffer);
        let offset = 0;
        const u16 = (n) => {
          view.setUint16(offset, n, true);
          offset += 2;
        };
        const u32 = (n) => {
          view.setUint32(offset, n, true);
          offset += 4;
        };
        u32(central ? 0x02014b50 : 0x04034b50);
        if (central) u16(20);
        u16(20);
        u16(0x800);
        u16(0);
        u16(0);
        u16(0x21);
        u32(crc);
        u32(body.length);
        u32(body.length);
        u16(file.length);
        u16(0);
        if (central) {
          u16(0);
          u16(0);
          u16(0);
          u32(0);
          u32(at);
        }
        head.set(file, offset);
        if (central) {
          directory.push(head);
          cdSize += head.length;
        } else data.push(head, body);
      }
      at += 30 + file.length + body.length;
    }
    const end = new Uint8Array(22),
      v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, entries.length, true);
    v.setUint16(10, entries.length, true);
    v.setUint32(12, cdSize, true);
    v.setUint32(16, at, true);
    const out = new Uint8Array(at + cdSize + 22);
    let ptr = 0;
    for (const entry of [...data, ...directory, end]) {
      out.set(entry, ptr);
      ptr += entry.length;
    }
    return out;
  }
  function bundle(job, placements, includeStock = false) {
    const report = valid(job, placements);
    const entries = [
      ['parts.csv', reportCSV(job, placements)],
      ['project.banxu.json', JSON.stringify(L.snapshot(job, placements), null, 2)],
    ];
    for (const s of report.sheets) {
      const name = 'sheet-' + pad(s.index + 1);
      entries.push(
        [name + '.dxf', sheetDXF(job, placements, s.index, includeStock)],
        [name + '.svg', sheetSVG(job, placements, s.index)]
      );
    }
    return zip(entries);
  }
  return {
    palette,
    idOf,
    fmt,
    xml,
    pad,
    sheetDXF,
    partDXF,
    sheetSVG,
    reportCSV,
    bundle,
    pathOf,
    labelPosition,
  };
}
if (typeof module !== 'undefined') module.exports = createOutput;
