// SPDX-License-Identifier: MIT
// Banxu Nest desktop workbench. All geometry, files and history stay local.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  const on = (id, handler) => $(id).addEventListener('click', handler);
  const paths = {
    pencil: 'M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    x: 'M6 6l12 12M6 18L18 6',
    down: 'M5 9l7 7 7-7',
    right: 'M9 5l7 7-7 7',
    left: 'M15 5l-7 7 7 7',
    folder: 'M3 18V5a1 1 0 0 1 1-1h5l3 3h7a1 1 0 0 1 1 1v2M3 19l2-8h17l-2 8H3Z',
    save: 'M5 3h11l5 5v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5q0-2 2-2ZM7 21v-8h10v8M7 3v5h8V3',
    help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01',
    download: 'M12 3v12M7 10l5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    upload: 'M12 15V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
    play: 'M6 4a1 1 0 0 1 1.55-.83l12 8a1 1 0 0 1 0 1.66l-12 8A1 1 0 0 1 6 20Z',
    usage: 'M4 4h7v10h3v6H4ZM14 4h6v16h-3v-9h-3Z',
    layers: 'M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    shield: 'M12 2l8 3v6c0 6-5 9-8 11-3-2-8-5-8-11V5ZM8 12l3 3 5-6',
    undo: 'M9 5l-6 6 6 6M3 11h11c5 0 7 3 7 8',
    redo: 'M15 5l6 6-6 6M21 11H10c-5 0-7 3-7 8',
    tag: 'M3 3h9l10 10-9 9L3 12ZM8 7a1 1 0 1 1 0 2 1 1 0 1 1 0-2Z',
    ruler: 'M2 16L16 2l6 6L8 22zM7 11l3 3M11 7l2 2M15 3l3 3M3 15l2 2',
    fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    pointer: 'M4 3l16 8-7 2-3 7zM13 13l7 7',
    lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    rotate: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
    trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  };
  const icon = (k) =>
    `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
  all('i[data-icon]').forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
  const G = createGeometry(BX_KERNEL),
    L = createLayout(G),
    D = createDxf(G),
    O = createOutput(G, L, D);
  const esc = O.xml,
    stockKeys = ['w', 'h', 'gap', 'edge'];
  let en = false;
  try {
    en = localStorage.getItem('banxu.lang') === 'en';
  } catch {}
  // A shared link can select a built-in example and language without changing preferences.
  const query = new URLSearchParams(location.search);
  const language = query.get('lang');
  if (language === 'zh' || language === 'en') en = language === 'en';
  const t = (zh, english) => (en ? english : zh);
  const names = {
    传动座板: 'Motor plate',
    加强角板: 'Gusset',
    连接片: 'Link',
    导轨支架: 'Rail bracket',
    定位法兰: 'Flange',
  };
  const displayName = (n) => (en && Object.hasOwn(names, n) ? names[n] : n);
  const dec = (n, p = 2) => String(+n.toFixed(p)),
    pct = (n) => (n * 100).toFixed(2) + '%';
  const st = {
    name: '',
    sample: false,
    raw: [],
    job: null,
    placed: null,
    report: null,
    rotation: 'half',
    sheet: 0,
    selected: null,
    kind: -1,
    changed: false,
    dirty: false,
    busy: false,
    undo: [],
    redo: [],
    zoom: 1,
    pan: [0, 0],
    labels: true,
    guides: true,
  };
  let currentWorker = null,
    noticeTimer,
    drag = null,
    view = null,
    workId = 0;
  const cleanName = (s) =>
    String(s)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, 80);
  const baseName = () =>
    cleanName(projectName() || 'Banxu')
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/[. ]+$/, '') || 'Banxu';
  const asRaw = (job) => L.snapshot(job, null).parts;
  function notify(text, bad = false) {
    clearTimeout(noticeTimer);
    $('message').textContent = text;
    $('message').className = bad ? 'bad' : '';
    $('message').hidden = false;
    noticeTimer = setTimeout(() => ($('message').hidden = true), bad ? 6500 : 3200);
  }
  function guarded(fn) {
    try {
      return fn();
    } catch (e) {
      notify(e.message || String(e), true);
    }
  }
  let resultURL = '';
  function releaseResult() {
    if (resultURL) URL.revokeObjectURL(resultURL);
    resultURL = '';
  }
  function dismiss() {
    if ($('modal').open) $('modal').close();
    releaseResult();
  }
  $('modal').addEventListener('cancel', releaseResult);
  function modal(title, html, ok, action, wide = false, cancel = null) {
    dismiss();
    const dialog = $('modal');
    dialog.classList.toggle('wide', wide);
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    $('modalError').hidden = true;
    $('modalButtons').innerHTML =
      `<button id="dismiss">${cancel ?? (ok ? t('取消', 'Cancel') : t('关闭', 'Close'))}</button>` +
      (ok ? `<button class="primary" id="confirm">${ok}</button>` : '');
    on('dismiss', dismiss);
    if (ok)
      on('confirm', () => {
        try {
          if (action() !== false && $('modalTitle').textContent === title) dismiss();
        } catch (e) {
          $('modalError').hidden = false;
          $('modalError').textContent = e.message;
        }
      });
    dialog.showModal();
    $('modalBody').scrollTop = 0;
    const inp = dialog.querySelector('input:not([type=radio]):not([type=checkbox])');
    if (inp) {
      inp.focus();
      inp.select();
    }
    dialog.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && ok) {
        e.preventDefault();
        $('confirm').click();
      }
    };
  }
  on('close', dismiss);
  $('modal').addEventListener('click', (e) => {
    if (e.target === $('modal')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        dismiss();
    }
  });
  function question(title, text, ok, action) {
    modal(title, '<p>' + esc(text) + '</p>', ok, () => {
      dismiss();
      action();
      return false;
    });
  }
  function download(name, data, mime = 'application/octet-stream') {
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function readStock() {
    const values = Object.fromEntries(stockKeys.map((k) => [k, $(k).valueAsNumber]));
    return L.stockOf({ ...values, rotation: st.rotation });
  }
  function setStock(stock) {
    stockKeys.forEach((k) => ($(k).value = stock[k]));
    st.rotation = stock.rotation;
    updateFields();
  }
  function updateFields() {
    const preset = $('w').value + 'x' + $('h').value;
    $('preset').value = Array.from($('preset').options).some((o) => o.value === preset) ? preset : '';
    all('[data-rotation]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.rotation === st.rotation))
    );
  }
  function localize() {
    document.documentElement.lang = en ? 'en' : 'zh-CN';
    $('language').textContent = en ? '中文' : 'EN';
    for (const el of all('[data-en]')) {
      if (el.dataset.zh === undefined) el.dataset.zh = el.textContent;
      el.textContent = en ? el.dataset.en : el.dataset.zh;
    }
    for (const el of all('[data-tip]')) {
      const label = el.dataset.tip.split('|')[+en];
      el.setAttribute('aria-label', label);
      el.title = label;
    }
    $('canvas').setAttribute('aria-label', t('排版画布', 'Nesting workbench'));
  }

  // Quantity edits change the document, never the last verified output.
  function listParts() {
    const parts = st.job?.parts || [];
    $('kindCount').textContent = parts.length;
    $('parts').innerHTML = parts
      .map((part, i) => {
        const [fill, stroke] = O.palette[i % O.palette.length],
          name = esc(displayName(part.name));
        const desc = dec(part.w) + ' × ' + dec(part.h);
        const size = Math.max(part.w, part.h) * 0.05;
        return `<div class="part ${i === st.kind ? 'selected' : ''}" data-kind="${i}">
        <button data-action="select" title="${name} · ${desc} mm">
          <figure><svg viewBox="${-size} ${-size} ${part.w + size * 2} ${part.h + size * 2}" aria-hidden="true">
          <path d="${O.pathOf(part)}" transform="translate(0 ${part.h}) scale(1 -1)" fill-rule="evenodd" fill="${fill}" stroke="${stroke}" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg></figure>
          <span class="caption"><b>${name}</b><small>${desc} mm</small></span>
        </button>
        <div class="qty">
          <button data-action="less" aria-label="${t('减少', 'Decrease')} ${name}" ${part.qty === 1 ? 'disabled' : ''}>${icon('minus')}</button>
          <input aria-label="${name} ${t('数量', 'quantity')}" value="${part.qty}" type="number" min="1" max="300" step="1">
          <button data-action="more" aria-label="${t('增加', 'Increase')} ${name}">${icon('plus')}</button>
        </div>
        <button data-action="remove" class="remove" aria-label="${t('移除', 'Remove')} ${name}" title="${t('移除', 'Remove')}">${icon('trash')}</button>
      </div>`;
      })
      .join('');
    $('totalParts').textContent = t(
      '共 ' + (st.job?.items.length || 0) + ' 件',
      (st.job?.items.length || 0) + ' parts total'
    );
    $('clear').hidden = !parts.length;
  }
  function projectName() {
    if (!st.sample) return st.name;
    return st.name === '示例 · 角板交错'
      ? t(st.name, 'Demo · Interlocking angles')
      : t(st.name, 'Demo · Sheet metal kit');
  }
  function docTitle() {
    $('projectName').textContent =
      (projectName() || t('未命名项目', 'Untitled')) + (st.changed ? ' •' : '');
    document.title = '板序 · Banxu Nest — ' + $('projectName').textContent;
  }
  function resetHistory() {
    st.undo = [];
    st.redo = [];
    st.selected = null;
    st.kind = -1;
  }
  function resetView() {
    st.zoom = 1;
    st.pan = [0, 0];
  }
  function updateAll() {
    docTitle();
    listParts();
    stats();
    draw();
  }
  function replace(spec, name, sample = false) {
    const job = spec.parts.length ? L.prepare(spec) : null;
    const report = spec.placements ? L.inspect(job, spec.placements) : null;
    if (report?.errors.length) throw Error('Invalid placement');
    Object.assign(st, {
      name,
      sample,
      job,
      raw: job ? asRaw(job) : [],
      placed: spec.placements ?? null,
      report,
      sheet: 0,
      changed: false,
      dirty: false,
    });
    setStock(spec.stock);
    resetHistory();
    resetView();
    updateAll();
  }
  function partsChanged(parts) {
    const job = parts.length ? L.prepare({ stock: readStock(), parts }) : null;
    Object.assign(st, {
      job,
      raw: job ? asRaw(job) : [],
      placed: null,
      report: null,
      sheet: 0,
      dirty: false,
      changed: true,
      name: projectName(),
      sample: false,
    });
    resetHistory();
    resetView();
    updateAll();
  }
  function stockChanged() {
    st.dirty = !!st.placed;
    st.changed = true;
    st.selected = null;
    st.kind = -1;
    resetHistory();
    updateFields();
    docTitle();
    listParts();
    stats();
    draw();
  }
  function currentJob() {
    return L.prepare({ title: projectName(), stock: readStock(), parts: st.raw });
  }
  function stats() {
    const r = st.dirty ? null : st.report,
      valid = Boolean(r?.ok),
      n = st.job?.items.length ?? 0;
    $('util').innerHTML = r?.total ? (r.utilization * 100).toFixed(2) + '<small>%</small>' : '—';
    $('donut').style.setProperty('--percentage', r?.total ? pct(r.utilization) : '0%');
    $('count').innerHTML = (r ? st.placed.length : 0) + '<small>/ ' + n + '</small>';
    $('sheets').innerHTML =
      (r?.sheets.length ?? 0) +
      '<small>' +
      t('张', r?.sheets.length === 1 ? 'sheet' : 'sheets') +
      '</small>';
    const area = st.job?.parts.reduce((sum, p) => sum + p.qty * p.area, 0) || 0;
    $('area').innerHTML =
      area >= 10000 ? (area / 1e6).toFixed(4) + '<small>m²</small>' : dec(area) + '<small>mm²</small>';
    $('status').className = valid ? '' : r ? 'warning' : 'wait';
    $('statusText').textContent = valid
      ? t('校验通过', 'Verified')
      : r
        ? t('未排完', 'Incomplete')
        : t('等待排版', 'Pending');
    const sheets = st.report?.sheets || [];
    $('sheet').innerHTML = sheets.length
      ? sheets
          .map(
            (s, i) =>
              `<option value="${i}">${t('板材 ', 'Sheet ')}${O.pad(i + 1)}${sheets.length > 1 ? ' / ' + sheets.length : ''}</option>`
          )
          .join('')
      : `<option>${t('排版预览', 'Preview')}</option>`;
    if (sheets.length) $('sheet').value = st.sheet;
    $('sheet').disabled = st.busy || sheets.length < 2;
    $('prev').disabled = st.busy || st.sheet === 0;
    $('next').disabled = st.busy || st.sheet >= sheets.length - 1;
    $('sheetSize').textContent = st.report ? st.job.stock.w + ' × ' + st.job.stock.h + ' mm' : '';
    $('export').disabled = st.busy || !valid;
    $('run').disabled = st.busy || !n;
    $('save').disabled = st.busy || !n;
    $('undo').disabled = st.busy || !st.undo.length;
    $('redo').disabled = st.busy || !st.redo.length;
    $('stale').hidden = !st.dirty || !sheets.length;
    $('stale').textContent = t('参数已更改，请重新排版', 'Settings changed. Run Auto nest again.');
    $('labels').setAttribute('aria-pressed', String(st.labels));
    $('margins').setAttribute('aria-pressed', String(st.guides));
    $('canvas').classList.toggle('stale', st.dirty);
  }
  // Viewport and selection
  function transformOf(q) {
    const { ox, oy, scale } = view;
    return `translate(${ox + (q.x + q.pose.tx) * scale} ${oy - (q.y + q.pose.ty) * scale}) scale(${scale} ${-scale}) rotate(${q.angle})`;
  }
  function mark(q) {
    const part = st.job.parts[q.type],
      color = O.palette[q.type % O.palette.length];
    const anchor = O.labelPosition(part, q);
    const font = Math.min(14, anchor.r * view.scale * 0.79);
    const show = st.labels && font >= 7.2;
    const label = esc(O.idOf(q.id) + ' · ' + displayName(part.name) + ' · ' + q.angle + '°');
    return `<g class="piece${q.id === st.selected ? ' selected' : ''}" data-id="${q.id}" role="button" tabindex="0" aria-label="${label}">
      <title>${label}</title>
      <path transform="${transformOf(q)}" d="${O.pathOf(part)}" fill="${color[0]}" stroke="${color[1]}" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" fill-rule="evenodd"/>
      ${show ? `<text x="${view.ox + anchor.x * view.scale}" y="${view.oy - anchor.y * view.scale}" fill="${color[2]}" font-size="${font}" text-anchor="middle" dominant-baseline="central">${O.idOf(q.id)}</text>` : ''}
    </g>`;
  }
  function dimensions(w, h) {
    const { ox: x, oy, scale: s } = view;
    const y = oy - h * s,
      a = x + w * s,
      m = x + (w * s) / 2,
      n = y + (h * s) / 2;
    return `<g stroke="#8b9da7" fill="none" stroke-width="1">
      <path d="M${x} ${y - 6}v-21M${a} ${y - 6}v-21M${x} ${y - 18}H${a}M${x + 5} ${y - 21}l-5 3 5 3M${a - 5} ${y - 21}l5 3-5 3"/>
      <path d="M${x - 6} ${y}h-21M${x - 6} ${oy}h-21M${x - 18} ${y}V${oy}M${x - 21} ${y + 5}l3-5 3 5M${x - 21} ${oy - 5}l3 5 3-5"/>
      </g><g text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="550" fill="#566b78" stroke="#f1f5f7" stroke-width="7" paint-order="stroke" stroke-linejoin="round">
      <text x="${m}" y="${y - 18}">${w} mm</text>
      <text transform="translate(${x - 18} ${n}) rotate(-90)">${h} mm</text></g>`;
  }
  function draw() {
    const sheet = st.report?.sheets[st.sheet],
      svg = $('canvas'),
      W = svg.clientWidth,
      H = svg.clientHeight;
    $('empty').hidden = !!sheet || st.busy;
    $('zoom').hidden = !sheet;
    if (!sheet) {
      view = null;
      svg.replaceChildren();
      $('selection').hidden = true;
      const has = st.raw.length > 0;
      const failed = st.report?.missing?.length > 0 && !st.dirty;
      $('emptyTitle').textContent = failed
        ? t('零件超出可用板面', 'Parts exceed the usable sheet')
        : has
          ? t('清单已就绪', 'Your parts are ready')
          : t('从一张图纸开始', 'Start with a drawing');
      $('emptyText').textContent = failed
        ? t(
            '请增加板幅、减少留边或允许更多旋转角度。',
            'Increase the sheet size, reduce margins or enable rotation.'
          )
        : has
          ? t('确认板材尺寸和间距，点击自动排版。', 'Check stock and clearances, then run Auto nest.')
          : t(
              '导入闭合的 DXF 轮廓，或从左侧添加基础形状。',
              'Import closed DXF profiles or add a basic shape.'
            );
      $('emptyAction').textContent = failed
        ? t('查看未排零件', 'Inspect')
        : has
          ? t('自动排版', 'Auto nest')
          : t('导入 DXF', 'Import DXF');
      $('showDemo').hidden = has;
      return;
    }
    if (!W || !H) return;
    const { w, h, edge } = st.job.stock;
    const px = W < 550 ? 42 : W < 850 ? 57 : 78;
    const left = st.guides ? px : 24,
      right = st.guides ? px - 20 : 24;
    const top = st.guides ? (H < 420 ? 36 : 51) : 20,
      bottom = H < 420 ? 47 : 68;
    const scale = Math.max(0.00001, Math.min((W - left - right) / w, (H - top - bottom) / h)) * st.zoom;
    const ox = (W + left - right - w * scale) / 2 + st.pan[0],
      oy = (H + top - bottom + h * scale) / 2 + st.pan[1];
    view = { ox, oy, scale };
    const topY = oy - h * scale,
      inset = edge * scale;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<rect x="${ox}" y="${topY}" width="${w * scale}" height="${h * scale}" fill="white" stroke="#92a4ad" stroke-width="1.15" style="filter:drop-shadow(0 4px 5px rgba(35,58,75,.09))"/>
      ${st.guides && edge ? `<rect x="${ox + inset}" y="${topY + inset}" width="${(w - 2 * edge) * scale}" height="${(h - 2 * edge) * scale}" stroke="#a3b1b9" stroke-dasharray="4 4" stroke-width="1" fill="none"/>` : ''}
      ${st.guides ? dimensions(w, h) : ''}
      ${sheet.parts.map(mark).join('')}`;
    $('zoomLevel').textContent = Math.round(st.zoom * 100) + '%';
    selectionBar();
  }
  function selectedItem() {
    return st.report?.sheets[st.sheet]?.parts.find((p) => p.id === st.selected);
  }
  function selectionBar() {
    const q = selectedItem();
    $('selection').hidden = !q || st.dirty || st.busy;
    if (!q || st.dirty || st.busy) return;
    $('selection').innerHTML = `<b>${O.idOf(q.id)} · ${esc(displayName(st.job.parts[q.type].name))}</b>
      <span class="xy">X ${dec(q.x)} &nbsp; Y ${dec(q.y)} &nbsp; ${q.angle}°</span>
      <div class="divider"></div>
      <button id="spin" title="${t('旋转 (R)', 'Rotate (R)')}" ${st.job.allowed.length === 1 ? 'disabled' : ''}>${icon('rotate')}<span class="rotate-label">${t('旋转', 'Rotate')}</span></button>
      <button id="unselect" aria-label="${t('取消选择', 'Deselect')}">${icon('x')}</button>`;
    on('unselect', () => selectPiece(null));
    on('spin', spin);
  }
  function selectPiece(id) {
    if (st.dirty || st.busy) return;
    st.selected = id;
    st.kind = id === null ? -1 : st.job.items[id].type;
    all('.piece').forEach((g) => g.classList.toggle('selected', Number(g.dataset.id) === id));
    all('.part').forEach((el) => el.classList.toggle('selected', +el.dataset.kind === st.kind));
    selectionBar();
  }
  function selectSheet(i) {
    if (!st.report?.sheets[i] || st.busy) return;
    st.sheet = i;
    st.selected = null;
    st.kind = -1;
    resetView();
    updateAll();
  }
  function zoomBy(factor, anchor) {
    if (!view || st.busy || drag) return;
    if (anchor) {
      const [x, y] = anchor;
      const [u, v] = world(x, y);
      st.zoom = Math.max(0.25, Math.min(8, st.zoom * factor));
      draw();
      st.pan[0] += x - view.ox - u * view.scale;
      st.pan[1] += y - view.oy + v * view.scale;
    } else st.zoom = Math.max(0.25, Math.min(8, st.zoom * factor));
    draw();
  }
  function cursor(e) {
    const rect = $('canvas').getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }
  function world(x, y) {
    return [(x - view.ox) / view.scale, (view.oy - y) / view.scale];
  }
  const errorText = (e) =>
    e.code === 'bounds'
      ? t('超出留边范围', 'Outside stock margin')
      : e.code === 'conflict'
        ? t('零件重叠或间距不足', 'Overlap or insufficient part gap')
        : t('位置无效', 'Invalid position');
  function applyEdit(patch) {
    const q = selectedItem();
    if (!q || st.dirty || st.busy) return;
    const next = st.placed.map((p) => (p.id === q.id ? { ...p, ...patch } : p));
    const r = L.inspect(st.job, next);
    if (r.errors.length) {
      notify(errorText(r.errors[0]) + t('，已恢复原位置。', '. Previous position restored.'), true);
      draw();
      return;
    }
    st.undo.push(st.placed);
    if (st.undo.length > 80) st.undo.shift();
    st.redo = [];
    st.placed = next;
    st.report = r;
    st.changed = true;
    docTitle();
    stats();
    draw();
  }
  function historyStep(from, to) {
    if (!from.length || st.dirty || st.busy) return;
    to.push(st.placed);
    st.placed = from.pop();
    st.report = L.inspect(st.job, st.placed);
    st.changed = true;
    docTitle();
    stats();
    draw();
  }
  function spin() {
    const q = selectedItem();
    if (!q || st.job.allowed.length < 2) return;
    const angles = st.job.allowed,
      angle = angles[(angles.indexOf(q.angle) + 1) % angles.length];
    const pose = st.job.variants[q.type][angle];
    applyEdit({ angle, x: q.x + (q.pose.w - pose.w) / 2, y: q.y + (q.pose.h - pose.h) / 2 });
  }
  const canvas = $('canvas');
  canvas.addEventListener('pointerdown', (e) => {
    if (!view || st.busy || st.dirty || !e.isPrimary || e.button !== 0 || drag) return;
    const group = e.target.closest('.piece');
    selectPiece(group ? Number(group.dataset.id) : null);
    const [x, y] = cursor(e);
    drag = { x, y, group, q: selectedItem(), pan: st.pan.slice(), id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!view || st.busy || st.dirty) return;
    const [x, y] = cursor(e),
      [u, v] = world(x, y);
    $('cursor').textContent = 'X ' + u.toFixed(1) + '   Y ' + v.toFixed(1) + ' mm';
    if (!drag || e.pointerId !== drag.id) return;
    const dx = x - drag.x,
      dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    if (drag.q) {
      const q = drag.q,
        x = Math.round((q.x + dx / view.scale) * 1000) / 1000,
        y = Math.round((q.y - dy / view.scale) * 1000) / 1000;
      const s = st.job.stock,
        pose = q.pose;
      drag.patch = { x, y };
      const invalid =
        x < s.edge - 1e-7 ||
        y < s.edge - 1e-7 ||
        x + pose.w > s.w - s.edge + 1e-7 ||
        y + pose.h > s.h - s.edge + 1e-7 ||
        st.report.sheets[st.sheet].parts.some(
          (o) => o.id !== q.id && G.relation(pose, o.pose, o.x - x, o.y - y, s.gap)
        );
      drag.group.classList.toggle('blocked', invalid);
      drag.group.setAttribute('transform', `translate(${dx} ${dy})`);
      $('selection').querySelector('.xy').textContent =
        'X ' + dec(x) + '   Y ' + dec(y) + '   ' + q.angle + '°';
    } else {
      st.pan = [drag.pan[0] + dx, drag.pan[1] + dy];
      draw();
    }
  });
  function finishDrag(e, cancel) {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    canvas.classList.remove('dragging');
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (cancel) draw();
    else if (d.patch) applyEdit(d.patch);
  }
  canvas.addEventListener('pointerup', (e) => finishDrag(e, false));
  canvas.addEventListener('pointercancel', (e) => finishDrag(e, true));
  canvas.addEventListener('lostpointercapture', (e) => finishDrag(e, true));
  canvas.addEventListener('pointerleave', () => ($('cursor').textContent = ''));
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (view && !e.ctrlKey) {
        e.preventDefault();
        zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, cursor(e));
      }
    },
    { passive: false }
  );
  canvas.addEventListener('dblclick', (e) => {
    if (!e.target.closest('.piece')) {
      resetView();
      draw();
    }
  });
  on('prev', () => selectSheet(st.sheet - 1));
  on('next', () => selectSheet(st.sheet + 1));
  $('sheet').onchange = () => selectSheet(Number($('sheet').value));
  on('undo', () => historyStep(st.undo, st.redo));
  on('redo', () => historyStep(st.redo, st.undo));
  on('labels', () => {
    st.labels = !st.labels;
    stats();
    draw();
  });
  on('margins', () => {
    st.guides = !st.guides;
    stats();
    draw();
  });
  on('plus', () => zoomBy(1.2));
  on('minus', () => zoomBy(1 / 1.2));
  on('fit', () => {
    resetView();
    draw();
  });
  on('zoomLevel', () => {
    resetView();
    draw();
  });
  // Nesting is cancellable; the active document remains untouched on error.
  function busy(flag) {
    st.busy = flag;
    $('busy').hidden = !flag;
    $('side').inert = flag;
    $('header').inert = flag;
    for (const el of all('.toolbar')) el.inert = flag;
    if (!flag && currentWorker) {
      currentWorker.terminate();
      currentWorker = null;
    }
    stats();
    draw();
  }
  function acceptResult(job, placed, announce) {
    const report = L.inspect(job, placed);
    if (report.errors.length) throw Error(errorText(report.errors[0]));
    Object.assign(st, {
      job,
      raw: asRaw(job),
      placed,
      report,
      sheet: 0,
      dirty: false,
      changed: announce,
    });
    resetHistory();
    resetView();
    busy(false);
    updateAll();
    if (report.missing.length) diagnostics();
    else if (announce)
      notify(
        t('已排入 ' + placed.length + ' 件，全部通过检查。', placed.length + ' parts placed and checked.')
      );
  }
  function solve() {
    if (st.busy || !st.raw.length) return;
    guarded(() => {
      const job = currentJob(),
        id = ++workId;
      $('progress').value = 0;
      busy(true);
      const source = [
        createGeometry.toString(),
        createLayout.toString(),
        `onmessage=({data})=>{
          try {
            const L=createLayout(createGeometry(data.bin));
            const job=L.prepare(data.spec);
            const placed=L.run(job,x=>postMessage({progress:x}));
            postMessage({placed});
          } catch(e) {postMessage({error:e.message});}
        }`,
      ].join('\n');
      let url;
      try {
        url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
        const worker = (currentWorker = new Worker(url));
        worker.onmessage = ({ data }) => {
          if (id !== workId) return;
          if ('progress' in data) {
            $('progress').value = data.progress;
            return;
          }
          busy(false);
          if (data.error) notify(data.error, true);
          else guarded(() => acceptResult(job, data.placed, true));
        };
        worker.onerror = (e) => {
          if (id === workId) {
            busy(false);
            notify(e.message || 'Worker error', true);
          }
        };
        worker.postMessage({ bin: BX_KERNEL, spec: L.snapshot(job, null) });
      } catch (e) {
        busy(false);
        throw Error(
          t(
            '浏览器不支持本地计算线程，请使用新版 Edge 或 Chrome。',
            'Local workers are unavailable. Use current Edge or Chrome.'
          )
        );
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
    });
  }
  on('run', solve);
  on('cancel', () => {
    ++workId;
    busy(false);
    notify(t('已取消排版', 'Nesting cancelled'));
  });
  function loadDemo(kind) {
    const spec = demoJob(kind);
    replace(spec, kind === 'interlock' ? '示例 · 角板交错' : '示例 · 钣金组件', true);
    acceptResult(st.job, L.run(st.job), false);
  }
  function discardThen(action) {
    if (!st.changed) return action();
    question(
      t('替换当前项目？', 'Replace current project?'),
      t(
        '尚未保存的调整将丢失。如需保留，请先取消并保存项目。',
        'Unsaved edits will be lost. Cancel and save first if you need them.'
      ),
      t('继续替换', 'Replace'),
      action
    );
  }
  function resetEmpty() {
    replace({ stock: { w: 2440, h: 1220, edge: 5, gap: 3, rotation: 'half' }, parts: [] }, '');
  }
  on('new', () => discardThen(resetEmpty));
  on('showDemo', () => discardThen(loadDemo));
  on('emptyAction', () => {
    if (st.report?.missing?.length && !st.dirty) diagnostics();
    else if (st.raw.length) solve();
    else $('dxfFiles').click();
  });
  on('rename', () =>
    modal(
      t('项目名称', 'Project name'),
      `<input class="modal-input" id="docName" maxlength="80" value="${esc(projectName())}" aria-label="${t('项目名称', 'Project name')}">`,
      t('确定', 'Rename'),
      () => {
        st.name = cleanName($('docName').value);
        st.sample = false;
        st.changed = true;
        docTitle();
      }
    )
  );
  on('language', () => {
    en = !en;
    try {
      localStorage.setItem('banxu.lang', en ? 'en' : 'zh');
    } catch {}
    localize();
    updateAll();
  });
  for (const k of stockKeys) $(k).addEventListener('input', stockChanged);
  $('preset').onchange = () => {
    if (!$('preset').value) {
      $('w').focus();
      return;
    }
    [$('w').value, $('h').value] = $('preset').value.split('x');
    stockChanged();
  };
  all('[data-rotation]').forEach(
    (b) =>
      (b.onclick = () => {
        if (st.rotation !== b.dataset.rotation) {
          st.rotation = b.dataset.rotation;
          stockChanged();
        }
      })
  );
  function quantity(i, qty) {
    if (!Number.isInteger(qty) || qty < 1 || qty > 300)
      throw Error(t('数量应为 1 到 300 的整数。', 'Use an integer from 1 to 300.'));
    if (qty === st.raw[i].qty) return;
    partsChanged(st.raw.map((p, j) => (i === j ? { ...p, qty } : p)));
  }
  $('parts').addEventListener('change', (e) => {
    if (e.target.tagName !== 'INPUT') return;
    const i = +e.target.closest('.part').dataset.kind;
    try {
      quantity(i, e.target.valueAsNumber);
    } catch (err) {
      e.target.value = st.raw[i].qty;
      notify(err.message, true);
    }
  });
  $('parts').addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.key === 'Enter') e.target.blur();
  });
  $('parts').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const i = +btn.closest('.part').dataset.kind;
    guarded(() => {
      switch (btn.dataset.action) {
        case 'less':
          quantity(i, st.raw[i].qty - 1);
          break;
        case 'more':
          quantity(i, st.raw[i].qty + 1);
          break;
        case 'remove':
          partsChanged(st.raw.filter((_, j) => j !== i));
          break;
        case 'select': {
          if (!st.placed || st.dirty) return describePart(i);
          const matches = st.placed.filter((p) => st.job.items[p.id].type === i);
          if (!matches.length) return diagnostics();
          const q = matches[(matches.findIndex((p) => p.id === st.selected) + 1) % matches.length];
          if (q.sheet !== st.sheet) selectSheet(q.sheet);
          selectPiece(q.id);
          break;
        }
      }
    });
  });
  on('clear', () =>
    question(
      t('清空零件清单？', 'Clear parts?'),
      t(
        '会移除全部零件和当前排版，保留板材设置。',
        'Remove all parts and the layout. Sheet settings will stay.'
      ),
      t('清空', 'Clear'),
      () => guarded(() => partsChanged([]))
    )
  );
  function describePart(i) {
    const p = st.job.parts[i];
    modal(
      t('零件详情', 'Part details'),
      `<b>${esc(displayName(p.name))}</b>
      <div class="readout"><div>${t('外接尺寸', 'Bounds')}<b>${dec(p.w)} × ${dec(p.h)} mm</b></div>
      <div>${t('孔数', 'Holes')}<b>${p.rings.length - 1}</b></div>
      <div>${t('净面积', 'Net area')}<b>${dec(p.area)} mm²</b></div>
      <div>${t('总轮廓长度', 'Perimeter')}<b>${dec(p.perimeter)} mm</b></div></div>`,
      t('导出单件 DXF', 'Export part DXF'),
      () => download('part-' + O.pad(i + 1) + '.dxf', O.partDXF(p), 'application/dxf')
    );
  }
  on('add', () => {
    const row = (id, zh, english, val) =>
      `<label>${t(zh, english)}<input type="number" id="${id}" step="any" min=".001" value="${val}"></label>`;
    modal(
      t('添加基础形状', 'Add a basic shape'),
      `<div class="form-grid">
      <label class="full">${t('类型', 'Shape')}<select id="shape"><option value="rect">${t('矩形', 'Rectangle')}</option>
      <option value="circle">${t('圆形', 'Circle')}</option><option value="angle">${t('L 形', 'L profile')}</option></select></label>
      <label class="full">${t('名称（选填）', 'Name (optional)')}<input id="partName" maxlength="60"></label>
      ${row('pw', '长度 / 直径 (mm)', 'Length / Ø (mm)', 180)}${row('ph', '宽度 (mm)', 'Width (mm)', 100)}
      ${row('pt', '肢宽 (mm)', 'Leg width (mm)', 35)}${row('pq', '数量', 'Quantity', 1)}
      </div>`,
      t('添加', 'Add'),
      () => {
        const shape = $('shape').value,
          w = $('pw').valueAsNumber,
          h = $('ph').valueAsNumber,
          k = $('pt').valueAsNumber;
        if (
          !(w > 0) ||
          (shape !== 'circle' && !(h > 0)) ||
          (shape === 'angle' && !(k > 0 && k < Math.min(w, h)))
        )
          throw Error(
            t(
              '检查尺寸，L 形肢宽应小于两边。',
              'Check dimensions. A leg must be shorter than both sides.'
            )
          );
        const ring =
          shape === 'rect'
            ? {
                v: [
                  [0, 0],
                  [w, 0],
                  [w, h],
                  [0, h],
                ],
              }
            : shape === 'circle'
              ? { c: [w / 2, w / 2, w / 2] }
              : {
                  v: [
                    [0, 0],
                    [w, 0],
                    [w, k],
                    [k, k],
                    [k, h],
                    [0, h],
                  ],
                };
        const name =
          cleanName($('partName').value) ||
          $('shape').selectedOptions[0].textContent + ' ' + O.pad(st.raw.length + 1);
        partsChanged([...st.raw, { name, qty: $('pq').valueAsNumber, rings: [ring] }]);
      }
    );
    const sync = () => {
      $('ph').parentElement.hidden = $('shape').value === 'circle';
      $('pt').parentElement.hidden = $('shape').value !== 'angle';
    };
    $('shape').onchange = sync;
    sync();
  });
  // Import and export transactions
  function previewFiles(inputs, unit) {
    const added = [],
      skipped = new Set(),
      unitless = [];
    for (const { name, body } of inputs) {
      try {
        const result = D.read(body, name, unit);
        added.push(...result.parts);
        for (const key of result.skipped) skipped.add(key);
        if (result.assumed) unitless.push(name);
      } catch (e) {
        if (e.code === 'UNITS') unitless.push(name);
        else throw Error(name + ' · ' + e.message);
      }
    }
    if (unitless.length && unit === undefined) {
      modal(
        t('确认无单位图纸', 'Confirm drawing units'),
        `<p>${t('这些图纸没有声明单位。请按原图选择，系统将换算到毫米。混合单位请分批导入。', 'These drawings have no units. Select a common source unit or import them separately.')}</p>
        <ul class="file-list">${unitless.map((n) => '<li>' + esc(n) + '</li>').join('')}</ul>
        <label class="dialog-label">${t('原图单位', 'Source unit')}<select id="unit" class="modal-input" style="appearance:auto">
        <option value="4">${t('毫米', 'Millimetres')} (mm)</option><option value="1">${t('英寸', 'Inches')} (in)</option>
        <option value="5">${t('厘米', 'Centimetres')} (cm)</option><option value="6">${t('米', 'Metres')} (m)</option></select></label>`,
        t('继续', 'Continue'),
        () => {
          const unit = Number($('unit').value);
          dismiss();
          guarded(() => previewFiles(inputs, unit));
          return false;
        }
      );
      return;
    }
    const job = L.prepare({ stock: readStock(), parts: added });
    const holeCount = job.parts.reduce((n, p) => n + p.rings.length - 1, 0);
    const fileList = job.parts
      .map((p) => `<li>${esc(p.name)} · ${dec(p.w, 3)} × ${dec(p.h, 3)} mm</li>`)
      .join('');
    modal(
      t('导入前确认', 'Review import'),
      `<div class="readout"><div>${t('DXF 文件', 'DXF files')}<b>${inputs.length}</b></div>
       <div>${t('外轮廓 / 孔', 'Profiles / holes')}<b>${added.length} / ${holeCount}</b></div></div>
       <ul class="file-list">${fileList}</ul>
       ${skipped.size ? `<p class="attn">${t('以下实体或图层已忽略', 'Skipped annotations/layers')}: ${esc([...skipped].join(', '))}</p>` : ''}
       <p class="note">${t('包围关系按奇偶层级识别孔。请核对尺寸、孔数和轮廓后再排版。', 'Holes are inferred by containment parity. Confirm sizes, holes and outlines before nesting.')}</p>
       ${st.raw.length ? `<label class="check"><input id="replaceAll" type="checkbox" ${st.sample ? 'checked' : ''}>${t('替换现有清单，取消勾选则追加', 'Replace the list. Uncheck to append.')}</label>` : ''}`,
      t('导入', 'Import'),
      () => {
        const replaceAll = $('replaceAll')?.checked || !st.raw.length;
        partsChanged(replaceAll ? added : [...st.raw, ...added]);
        if (replaceAll) st.name = cleanName(inputs[0].name.replace(/\.dxf$/i, ''));
        docTitle();
      }
    );
  }
  async function handleFiles(files) {
    if (st.busy || !files.length) return;
    const id = ++workId;
    try {
      if (files.length === 1 && /\.json$/i.test(files[0].name)) {
        if (files[0].size > 12 * 1024 * 1024)
          throw Error(t('项目不能超过 12 MiB', 'Project exceeds 12 MiB'));
        const spec = L.open(await files[0].text());
        if (id === workId)
          discardThen(() =>
            replace(spec, spec.title || cleanName(files[0].name.replace(/(\.banxu)?\.json$/i, '')))
          );
        return;
      }
      if (
        files.length > 50 ||
        files.reduce((n, f) => n + f.size, 0) > 24 * 1024 * 1024 ||
        files.some((f) => f.size > 8 * 1024 * 1024 || !/\.dxf$/i.test(f.name))
      ) {
        throw Error(
          t(
            '请选择最多 50 个 DXF，每个不超过 8 MiB、总计不超过 24 MiB。',
            'Select up to 50 DXF files, 8 MiB each, 24 MiB total.'
          )
        );
      }
      const inputs = await Promise.all(files.map(async (f) => ({ name: f.name, body: await f.text() })));
      if (id === workId) previewFiles(inputs);
    } catch (e) {
      modal(
        t('未能导入', 'Import stopped'),
        `<p class="attn">${esc(e.message)}</p><p>${t('当前项目已保留。请检查闭合轮廓、重复线、单位及实体类型。', 'The current job is unchanged. Check loops, duplicate edges, units and entity types.')}</p>`
      );
    }
  }
  on('import', () => $('dxfFiles').click());
  on('mobileImport', () => $('dxfFiles').click());
  on('open', () => $('projectFile').click());
  for (const id of ['dxfFiles', 'projectFile'])
    $(id).onchange = (e) => {
      const files = Array.from(e.target.files);
      e.target.value = '';
      handleFiles(files);
    };
  document.addEventListener('dragover', (e) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      if (!$('modal').open && !st.busy) $('drop').hidden = false;
    }
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('drop').hidden = true;
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    $('drop').hidden = true;
    if (!$('modal').open && !st.busy) handleFiles(Array.from(e.dataTransfer.files));
  });
  function save() {
    if (!st.raw.length || st.busy) return;
    guarded(() => {
      const job = currentJob(),
        data = L.snapshot(job, st.dirty ? null : st.placed);
      download(baseName() + '.banxu.json', JSON.stringify(data, null, 2), 'application/json');
      st.changed = false;
      docTitle();
      notify(
        st.dirty
          ? t(
              '已导出项目设置，旧排版没有写入。',
              'Project settings exported without the outdated layout.'
            )
          : t('项目文件已生成，可重新打开。', 'Project file created. Use Open to reload it.')
      );
    });
  }
  on('save', save);
  function diagnostics() {
    if (st.dirty || !st.report)
      return modal(
        t('尚未检查', 'Not checked'),
        '<p>' +
          t(
            '点击“自动排版”后，将检查每个零件的板边留量、角度、重叠与间距。',
            'Run Auto nest to check every part for margins, allowed angles, overlap and clearances.'
          ) +
          '</p>'
      );
    const r = L.inspect(st.job, st.placed),
      s = st.job.stock;
    const missing = new Map();
    r.missing.forEach((i) => {
      const k = st.job.items[i].type;
      missing.set(k, (missing.get(k) || 0) + 1);
    });
    const list = [...missing]
      .map(([k, n]) => {
        const p = st.job.parts[k];
        return `<li>${esc(displayName(p.name))} × ${n} · ${dec(p.w, 3)} × ${dec(p.h, 3)} mm</li>`;
      })
      .join('');
    const detail = r.ok
      ? `<p>${t('全部零件均已放置，未发现超出留边、轮廓重叠、间距不足或角度不符。', 'Every requested part was placed. No edge, overlap, spacing or orientation violations were found.')}</p>`
      : `<p class="attn">${t('有零件放不进当前板面，导出已暂停。请修改板材尺寸、旋转范围或零件清单。', 'Some parts do not fit. Export is blocked. Adjust the stock, rotation or parts list.')}</p>
       <ul class="file-list">${list}</ul>`;
    modal(
      t('排版检查', 'Layout checks'),
      `${detail}
      <div class="readout">
        <div>${t('可用板面', 'Usable area per sheet')}<b>${dec(s.w - 2 * s.edge)} × ${dec(s.h - 2 * s.edge)} mm</b></div>
        <div>${t('要求间距 / 留边', 'Required gap / margin')}<b>${s.gap} / ${s.edge} mm</b></div>
        <div>${t('总轮廓长度', 'Total contour length')}<b>${dec(r.cut / 1000, 3)} m</b></div>
        <div>${t('已排净面积', 'Placed net area')}<b>${dec(r.used, 3)} mm²</b></div></div>
      <div class="file-list">${r.sheets.map((a) => `<p>${t('板材', 'Sheet')} ${O.pad(a.index + 1)} · ${a.parts.length} ${t('件', 'parts')} · ${pct(a.area / (s.w * s.h))}</p>`).join('')}</div>
      <p class="note">${t('利用率 = 已排零件净面积（扣孔）÷ 全部已用板面积（含留边）。圆弧采用带保守余量的折线检查，不向孔内套料。', 'Yield is placed area minus holes divided by gross stock area. Curve checks include a conservative chord allowance. No parts in holes.')}</p>`
    );
  }
  on('status', diagnostics);
  on('export', () => {
    if (st.dirty || !st.report?.ok) return;
    const mode = (val, cn, eng, sub) =>
      `<label class="file-mode"><input type="radio" name="out" value="${val}" ${val === 'zip' ? 'checked' : ''}><span><b>${t(cn, eng)}</b><small>${sub}</small></span></label>`;
    modal(
      t('导出排版结果', 'Export layout'),
      mode(
        'zip',
        '整单打包 · ZIP',
        'All sheets · ZIP',
        t(
          '每张板的 DXF、SVG 预览、零件清单和可编辑项目',
          'DXF and SVG per sheet, CSV and editable project'
        )
      ) +
        mode(
          'dxf',
          '当前板材 · DXF',
          'Current sheet · DXF',
          t(
            '第 ' + (st.sheet + 1) + ' 张，毫米单位，保留圆与圆弧',
            'Sheet ' + (st.sheet + 1) + ', millimetres, circles and arcs preserved'
          )
        ) +
        mode(
          'csv',
          '零件明细 · CSV',
          'Part list · CSV',
          t(
            '编号、板号、坐标、角度、尺寸和净面积',
            'Part IDs, sheets, positions, angles, size and net area'
          )
        ) +
        mode(
          'svg',
          '当前板材 · SVG',
          'Current sheet · SVG',
          t('彩色矢量预览，仅用于查看', 'Colour preview only')
        ) +
        `<label class="check" id="stockOption"><input type="checkbox" id="frame">${t('在 DXF 中附带参考板框（BX_STOCK）', 'Include reference stock border in DXF (BX_STOCK)')}</label>
      <p class="note">${t('BX_OUTER 为外轮廓，BX_HOLE 为孔。导出文件不是机床指令。加工前请在 CAD/CAM 中复核尺寸、图层、孔和刀缝。', 'BX_OUTER = perimeter, BX_HOLE = holes. Not machine instructions. Verify dimensions, layers, holes and kerf in CAD/CAM.')}</p>`,
      null,
      null,
      false,
      t('关闭', 'Close')
    );
    const link = document.createElement('a');
    link.className = 'file-link';
    $('modalButtons').appendChild(link);
    // A normal download link also supports Save link as in browsers where
    // programmatic downloads are disabled. Keep it alive until dialog close.
    function refreshFile() {
      releaseResult();
      link.hidden = true;
      $('modalError').hidden = true;
      const kind = document.querySelector('input[name=out]:checked').value,
        border = $('frame').checked;
      const name = baseName(),
        stem = name + '-' + O.pad(st.sheet + 1);
      $('stockOption').hidden = ['svg', 'csv'].includes(kind);
      try {
        let content, type, filename;
        if (kind === 'zip') {
          // Renaming a solved project does not rerun the solver.
          content = O.bundle({ ...st.job, title: projectName() }, st.placed, border);
          type = 'application/zip';
          filename = name + '.zip';
        } else if (kind === 'dxf') {
          content = O.sheetDXF(st.job, st.placed, st.sheet, border);
          type = 'application/dxf';
          filename = stem + '.dxf';
        } else if (kind === 'csv') {
          content = O.reportCSV(st.job, st.placed);
          type = 'text/csv;charset=utf-8';
          filename = name + '.csv';
        } else {
          content = O.sheetSVG(st.job, st.placed, st.sheet);
          type = 'image/svg+xml';
          filename = stem + '.svg';
        }
        const file = new Blob([content], { type });
        resultURL = URL.createObjectURL(file);
        link.href = resultURL;
        link.download = filename;
        link.title = filename;
        link.textContent =
          t('下载 ', 'Download ') + kind.toUpperCase() + ' · ' + (file.size / 1024).toFixed(1) + ' KB';
        link.hidden = false;
      } catch (err) {
        $('modalError').textContent = err.message;
        $('modalError').hidden = false;
      }
    }
    all('input[name=out], #frame').forEach((input) => (input.onchange = refreshFile));
    refreshFile();
  });
  // Help and keyboard access
  on('help', () =>
    modal(
      t('板序 · 快速上手', 'Banxu Nest · Quick start'),
      t(
        `<p>社区版 0.1.1　·　离线排版工具</p>
       <h3>1　准备轮廓</h3>
       <p>用「新建」清空示例。拖入二维 ASCII DXF 或添加形状。支持直线、圆、圆弧与普通二维多段线。孔要完全位于外轮廓内。请先分解块和样条，删除尺寸辅助线。文字、标注和图纸空间不参与排版。</p>
       <h3>2　设置并排版</h3>
       <p>所有尺寸均为毫米。核对数量、板材规格、间距和角度，点击「自动排版」。最多 300 件，不翻面、不向孔内套料。结果为启发式可行方案，不保证最优。</p>
       <h3>3　微调与复核</h3>
       <p>点击零件或列表定位。方向键移动 1 mm，按住 Shift 移动 10 mm。按 R 旋转、F 适应窗口，Ctrl+Z 撤销，Ctrl+Y 重做。无效移动会回退。顶部检查按钮可查看未排件。</p>
       <h3>4　保存与导出</h3>
       <p>Ctrl+S 保存项目。项目不会自动保存。导出前重新检查；DXF 保留圆和圆弧，SVG 仅供预览。请在 CAD/CAM 独立确认结果后再使用。</p>
       <p class="note">图纸在浏览器本地处理。示例是自制测试数据，不含生产图纸。</p>`,
        `<p>Community 0.1.1 · Offline DXF nesting</p>
       <h3>1　Prepare profiles</h3><p>Choose New to clear the demo. Drop 2D ASCII DXF files or add shapes. Use lines, arcs, circles and 2D polylines. Fully enclose holes. Explode blocks and splines and remove construction lines. Labels, dimensions and paper space are ignored.</p>
       <h3>2　Nest</h3><p>All dimensions are in mm. Check quantities, sheet size, gap, edge and angles. Click Auto nest. Up to 300 parts. No mirroring or hole filling. Heuristic, not guaranteed optimal.</p>
       <h3>3　Review</h3><p>Click a part or list item. Nudge 1 mm with arrows, 10 mm with Shift. R rotates, F fits, Ctrl+Z undoes, Ctrl+Y redoes. Invalid moves revert. Click the status for missing parts.</p>
       <h3>4　Save and export</h3><p>Ctrl+S saves the project. No autosave. The layout is checked again at export. DXF keeps arcs and circles. SVG is a preview only. Independently verify in CAD/CAM.</p>
       <p class="note">Your files stay local. All examples use synthetic geometry.</p>`
      ),
      t('载入示例', 'Load demo'),
      () => {
        dismiss();
        discardThen(loadDemo);
        return false;
      },
      true,
      t('关闭', 'Close')
    )
  );
  document.addEventListener('keydown', (e) => {
    if ($('modal').open || st.busy || drag) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
      return;
    }
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') {
        e.preventDefault();
        $(e.shiftKey ? 'redo' : 'undo').click();
      }
      if (key === 'y') {
        e.preventDefault();
        $('redo').click();
      }
      return;
    }
    if (key === 'f') $('fit').click();
    if (key === 'escape') selectPiece(null);
    if (key === 'r') spin();
    if ((key === 'enter' || key === ' ') && e.target.closest('.piece')) {
      e.preventDefault();
      selectPiece(Number(e.target.closest('.piece').dataset.id));
    }
    const delta = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[key];
    const q = selectedItem();
    if (q && Array.isArray(delta)) {
      e.preventDefault();
      applyEdit({ x: q.x + delta[0] * (e.shiftKey ? 10 : 1), y: q.y + delta[1] * (e.shiftKey ? 10 : 1) });
    }
  });
  new ResizeObserver(() => {
    if (!drag) draw();
  }).observe($('stage'));
  localize();
  loadDemo(query.get('demo'));
})();
