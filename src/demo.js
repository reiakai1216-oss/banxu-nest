// SPDX-License-Identifier: MIT
// Synthetic shapes, made expressly for the public example. Units: mm.
function demoJob(kind) {
  const circle = (x, y, r) => ({ c: [x, y, r] });
  const poly = (...p) => ({ v: p });
  if (kind === 'interlock') {
    const angle = poly([0, 0], [80, 0], [80, 30], [30, 30], [30, 80], [0, 80]);
    return {
      stock: { w: 111, h: 80, gap: 1, edge: 0, rotation: 'half' },
      parts: [{ name: 'L-80', qty: 2, rings: [angle] }],
    };
  }
  const slot = (x, y, w, h) =>
    poly([x + h / 2, y], [x + w - h / 2, y, 1], [x + w - h / 2, y + h], [x + h / 2, y + h, 1]);
  return {
    stock: { w: 1200, h: 660, gap: 6, edge: 14, rotation: 'half' },
    parts: [
      {
        name: '传动座板',
        qty: 4,
        rings: [
          poly([24, 0], [250, 0], [274, 24], [274, 198], [246, 226], [28, 226], [0, 198], [0, 24]),
          circle(137, 113, 47),
          circle(37, 34, 9),
          circle(237, 34, 9),
          circle(37, 192, 9),
          circle(237, 192, 9),
        ],
      },
      {
        name: '加强角板',
        qty: 4,
        rings: [
          poly([0, 0], [260, 0], [260, 74], [94, 74], [94, 172], [0, 172]),
          circle(27, 30, 9),
          circle(230, 30, 9),
          circle(27, 144, 9),
        ],
      },
      { name: '连接片', qty: 4, rings: [slot(0, 0, 224, 88), circle(44, 44, 16), circle(180, 44, 16)] },
      {
        name: '导轨支架',
        qty: 3,
        rings: [
          poly([0, 0], [378, 0], [378, 90], [348, 120], [30, 120], [0, 90]),
          slot(109, 42, 160, 36),
          circle(38, 38, 10),
          circle(340, 38, 10),
        ],
      },
      {
        name: '定位法兰',
        qty: 2,
        rings: [
          circle(73, 73, 73),
          circle(73, 73, 32),
          circle(73, 19, 7),
          circle(73, 127, 7),
          circle(19, 73, 7),
          circle(127, 73, 7),
        ],
      },
    ],
  };
}
if (typeof module !== 'undefined') module.exports = demoJob;
