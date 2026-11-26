(() => {
  'use strict';

  const EMBEDDED = window.VTUNE_DATA;
  const $ = (id) => document.getElementById(id);

  const REASON_COLORS_DARK = {
    'SBID': '#fb7185',
    'Synchronization': '#c4b5fd',
    'Active': '#34d399',
    'Dist or Acc': '#60a5fa',
    'Pipe': '#fbbf24',
    'Send': '#22d3ee',
    'Instruction Fetch': '#94a3b8',
    'Control': '#f472b6',
    'Other': '#a3a3a3',
    'Pixel Shader Order': '#a78bfa',
    'None': '#475569'
  };
  const REASON_COLORS_LIGHT = {
    'SBID': '#be123c',
    'Synchronization': '#6d28d9',
    'Active': '#047857',
    'Dist or Acc': '#1d4ed8',
    'Pipe': '#b45309',
    'Send': '#0e7490',
    'Instruction Fetch': '#64748b',
    'Control': '#be185d',
    'Other': '#6b7280',
    'Pixel Shader Order': '#7c3aed',
    'None': '#94a3b8'
  };
  const CLASS_COLORS_DARK = {
    'sync/nop': '#c4b5fd',
    'alu': '#60a5fa',
    'send': '#22d3ee',
    'mov': '#94a3b8',
    'math': '#fbbf24',
    'dpas': '#f472b6',
    'sel/max': '#34d399',
    'control': '#a3a3a3',
    'mov/convert': '#64748b'
  };
  const CLASS_COLORS_LIGHT = {
    'sync/nop': '#6d28d9',
    'alu': '#1d4ed8',
    'send': '#0e7490',
    'mov': '#64748b',
    'math': '#b45309',
    'dpas': '#be185d',
    'sel/max': '#047857',
    'control': '#6b7280',
    'mov/convert': '#475569'
  };
  const REASON_ORDER = ['SBID', 'Synchronization', 'Active', 'Dist or Acc', 'Pipe', 'Send', 'Instruction Fetch', 'Control', 'Other', 'Pixel Shader Order'];

  if (!EMBEDDED) {
    $('lede').textContent = 'data/fmha_stall_asm.js did not load. Serve this folder over HTTP or keep the data file beside index.html.';
    return;
  }

  const state = {
    data: EMBEDDED,
    selected: null,
    sortKey: 'total',
    sortDir: 'desc',
    search: '',
    reason: 'all',
    cls: 'all',
    loopOnly: !!EMBEDDED.meta.hotLoop,
    nonzeroOnly: true,
    limit: 500
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const pct = (n, d) => d ? ((Number(n || 0) / d) * 100).toFixed(1) + '%' : '0.0%';
  const isLight = () => document.body.dataset.theme === 'light';
  const reasonColor = (r) => (isLight() ? REASON_COLORS_LIGHT : REASON_COLORS_DARK)[r] || '#94a3b8';
  const classColor = (c) => (isLight() ? CLASS_COLORS_LIGHT : CLASS_COLORS_DARK)[c] || '#94a3b8';
  const shortAsm = (s) => (s && s.length > 92 ? s.slice(0, 89) + '…' : (s || ''));

  function scopeTotals(meta) {
    return meta.hotLoop ? meta.reasonTotalsLoop : meta.reasonTotals;
  }
  function scopeSamples(meta) {
    return meta.hotLoop ? meta.loopSamples : meta.totalSamples;
  }
  function scopeLabel(meta) {
    return meta.hotLoop ? 'hot loop' : 'whole file';
  }

  function renderSummary() {
    const meta = state.data.meta;
    const samples = scopeSamples(meta);
    const totals = scopeTotals(meta);
    const reasons = meta.stallReasons.filter((r) => r !== 'Active');
    const top = reasons.map((r) => [r, totals[r] || 0]).sort((a, b) => b[1] - a[1])[0] || ['None', 0];
    const topInst = meta.topInstruction || { addr: '—', asm: '', total: 0, dom: 'None' };
    const loopText = meta.hotLoop
      ? `${meta.hotLoop.start} – ${meta.hotLoop.end} · ${fmt(meta.loopInstructions)} instr`
      : `${fmt(meta.totalInstructions)} instructions`;
    const scopeCard = meta.hotLoop ? 'Hot-loop samples' : 'File samples';
    const peakLive = meta.live ? meta.live.maxAll : '—';
    const cards = [
      ['Total samples', fmt(meta.totalSamples), `${fmt(meta.totalInstructions)} instructions · peak live GRF ${peakLive}`],
      [scopeCard, fmt(meta.loopSamples), loopText],
      ['Top stall reason', top[0], `${fmt(top[1])} · ${pct(top[1], samples)} of ${scopeLabel(meta)}`],
      ['Top instruction', topInst.addr, `${shortAsm(topInst.asm)} · ${fmt(topInst.total)} (${pct(topInst.total, samples)})`]
    ];
    $('summaryCards').innerHTML = cards.map(([label, value, sub]) => `
      <article class="summary-card">
        <div class="label">${esc(label)}</div>
        <div class="value">${esc(value)}</div>
        <div class="sub">${esc(sub)}</div>
      </article>`).join('');
  }

  function renderReasonChart() {
    const meta = state.data.meta;
    const totals = scopeTotals(meta);
    const samples = scopeSamples(meta);
    const reasons = meta.reasons.slice().sort((a, b) => (totals[b] || 0) - (totals[a] || 0));
    $('reasonTitle').textContent = `${scopeLabel(meta)} breakdown`;
    $('reasonScope').textContent = scopeLabel(meta);
    $('reasonChart').innerHTML = reasons.map((r) => {
      const v = totals[r] || 0;
      const share = samples ? Math.min(100, v / samples * 100) : 0;
      return `
        <div class="chart-row" title="${esc(r)}: ${fmt(v)} samples">
          <div class="chart-label"><span class="reason-dot" style="background:${reasonColor(r)}"></span>${esc(r)}</div>
          <div class="chart-track"><span class="chart-fill" style="width:${share.toFixed(2)}%;background:${reasonColor(r)}"></span></div>
          <div class="chart-val">${fmt(v)} · ${pct(v, samples)}</div>
        </div>`;
    }).join('');
  }

  function renderClassChart() {
    const meta = state.data.meta;
    const totals = meta.hotLoop ? meta.classTotalsLoop : meta.classTotals;
    const samples = scopeSamples(meta);
    const classes = Object.keys(totals).sort((a, b) => totals[b].samples - totals[a].samples);
    $('classChart').innerHTML = classes.map((c) => {
      const v = totals[c].samples;
      const share = samples ? Math.min(100, v / samples * 100) : 0;
      return `
        <div class="chart-row" title="${esc(c)}: ${fmt(v)} samples in ${fmt(totals[c].count)} instructions">
          <div class="chart-label"><span class="class-dot" style="background:${classColor(c)}"></span>${esc(c)}</div>
          <div class="chart-track"><span class="chart-fill" style="width:${share.toFixed(2)}%;background:${classColor(c)}"></span></div>
          <div class="chart-val">${fmt(v)} · ${fmt(totals[c].count)} instr</div>
        </div>`;
    }).join('');
  }

  function renderLegend() {
    const reasons = REASON_ORDER.filter((r) => state.data.meta.reasons.includes(r));
    const dep = '<span class="legend-dep" title="Arrow points from the producer instruction to the selected consumer"><i class="dep-legend-line"></i>dependency</span>';
    $('legend').innerHTML = reasons.map((r) =>
      `<span><i class="reason-dot" style="background:${reasonColor(r)}"></i>${esc(r)}</span>`
    ).join('') + dep;
  }

  function mapRows() {
    const meta = state.data.meta;
    return state.data.rows.filter((r) => !meta.hotLoop || r.loop);
  }

  function renderStallMap() {
    const meta = state.data.meta;
    const rows = mapRows();
    const reason = state.reason;
    const maxVal = Math.max(1, ...rows.map((r) => reason === 'all' ? r.total : (r.r[reason] || 0)));
    const colorOf = (r) => reason === 'all' ? reasonColor(r.dom) : reasonColor(reason);
    const html = rows.map((r) => {
      const v = reason === 'all' ? r.total : (r.r[reason] || 0);
      const h = Math.max(2, Math.round(v / maxVal * 74));
      const sel = state.selected && state.selected.addrInt === r.addrInt ? ' selected' : '';
      const title = `${r.addr} · ${fmt(r.total)} samples · ${r.dom}${reason === 'all' ? '' : ' · ' + reason + ': ' + fmt(v)}`;
      return `<button class="map-bar${sel}" type="button" data-addr="${r.addrInt}" title="${esc(title)}" style="height:${h}px;background:${colorOf(r)}"></button>`;
    }).join('');
    const mapWidth = Math.max(4 * rows.length + 4, 100);
    const svg = `<svg id="depArrows" class="dep-arrows" width="${mapWidth}" height="96" viewBox="0 0 ${mapWidth} 96" aria-hidden="true"></svg>`;
    $('stallMap').style.width = `${mapWidth}px`;
    $('stallMap').innerHTML = svg + (html || '<p class="muted">No loop instructions.</p>');
    renderDependencyArrows();
    const first = rows.length ? rows[0].addr : (meta.hotLoop ? meta.hotLoop.start : '');
    const last = rows.length ? rows[rows.length - 1].addr : (meta.hotLoop ? meta.hotLoop.end : '');
    $('axisStart').textContent = first;
    $('axisEnd').textContent = last;
    $('mapScope').textContent = (meta.hotLoop ? `${meta.hotLoop.start} – ${meta.hotLoop.end}` : 'whole file') +
      (reason === 'all' ? '' : ` · ${reason}`);
  }

  function renderDependencyArrows() {
    const svg = $('depArrows');
    if (!svg) return;
    svg.innerHTML = '';
    const r = state.selected;
    if (!r || !r.deps || !r.deps.length) return;
    const rows = mapRows();
    const ci = rows.findIndex((x) => x.addrInt === r.addrInt);
    if (ci < 0) return;
    const maxVal = Math.max(1, ...rows.map((x) => x.total));
    const h = (v) => Math.max(2, Math.round(v / maxVal * 74));
    const x = (i) => 2 + i * 4 + 1.5;
    const cx = x(ci);
    const cy = 96 - h(r.total);
    const isSbid = r.dom === 'SBID';
    const colorClass = isSbid ? 'dep-sbid' : 'dep-other';
    const labelClass = isSbid ? 'dep-label-sbid' : 'dep-label-other';
    const markerId = isSbid ? 'depArrowSbid' : 'depArrowOther';
    const ns = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(ns, 'defs');
    const makeMarker = (id, color) => {
      const marker = document.createElementNS(ns, 'marker');
      marker.setAttribute('id', id);
      marker.setAttribute('viewBox', '0 0 8 8');
      marker.setAttribute('refX', '6');
      marker.setAttribute('refY', '4');
      marker.setAttribute('markerWidth', '6');
      marker.setAttribute('markerHeight', '6');
      marker.setAttribute('orient', 'auto');
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M0,0 L8,4 L0,8 z');
      p.setAttribute('style', `fill:${color}`);
      marker.appendChild(p);
      return marker;
    };
    defs.appendChild(makeMarker('depArrowSbid', 'var(--red)'));
    defs.appendChild(makeMarker('depArrowOther', 'var(--violet)'));
    svg.appendChild(defs);
    r.deps.slice(0, 4).forEach((d, di) => {
      const pi = rows.findIndex((x) => x.addr === d.addr);
      const external = pi < 0;
      const px = external ? 4 : x(pi);
      const py = external ? 92 : 96 - h(rows[pi].total);
      const top = 10 + di * 9;
      if (external) {
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', String(px));
        line.setAttribute('y1', '86');
        line.setAttribute('x2', String(px));
        line.setAttribute('y2', '96');
        line.setAttribute('class', 'dep-external');
        svg.appendChild(line);
      }
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', `M ${px} ${py} C ${px} ${top}, ${cx} ${top}, ${cx} ${cy}`);
      path.setAttribute('class', colorClass);
      path.setAttribute('marker-end', `url(#${markerId})`);
      svg.appendChild(path);
      if (di < 3) {
        const text = document.createElementNS(ns, 'text');
        text.setAttribute('x', String((px + cx) / 2));
        text.setAttribute('y', String(top - 2));
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('class', labelClass);
        text.textContent = external ? `ext ${d.addr}` : d.reg;
        svg.appendChild(text);
      }
    });
  }

  function getVal(row, key) {
    if (key === 'share') return row.total;
    if (key === 'dep') {
      const d = row.deps && row.deps[0];
      return d ? (parseInt(d.addr, 16) || -1) : -1;
    }
    if (key.startsWith('r.')) return row.r[key.slice(2)] || 0;
    return row[key];
  }

  const ROW_H = 32;
  function depLane(reg) {
    let h = 0;
    for (const ch of String(reg)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return 18 + (h % 6) * 18;
  }
  function gutterCell(r, ci, rank) {
    const deps = (r.deps || []).slice(0, 2);
    if (!deps.length) return '<td class="gutter-cell"><span class="gutter-none">—</span></td>';
    let html = '';
    deps.forEach((d, di) => {
      const p = state.data.rows.find((x) => x.addr === d.addr);
      const pi = p ? rank.get(p.addrInt) : undefined;
      const color = r.dom === 'SBID' ? 'sbid' : 'other';
      if (pi == null) {
        html += `<button class="gutter-ext-link" type="button" data-addr="${p ? p.addrInt : ''}" title="Producer ${esc(d.addr)} ${esc(d.reg)} is outside the visible table">◀ ext ${esc(d.addr)}<span class="dep-reg">${esc(d.reg)}</span></button>`;
        return;
      }
      if (pi === ci) return;
      const delta = pi - ci;
      const h = Math.abs(delta) * ROW_H;
      const lane = depLane(d.reg);
      const label = di === 0 ? `<text x="${lane + 8}" y="${delta < 0 ? 10 : h - 6}">${esc(d.reg)}</text>` : '';
      if (delta < 0) {
        html += `<svg class="gutter-arrow ${color}" style="bottom:50%;height:${h}px" viewBox="0 0 160 ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="shaft" d="M2 ${h - 1} H${lane} V12"/><path class="head" d="M${lane - 6} 12 L${lane} 1 L${lane + 6} 12 Z"/>${label}</svg>`;
      } else {
        html += `<svg class="gutter-arrow ${color}" style="top:50%;height:${h}px" viewBox="0 0 160 ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="shaft" d="M2 1 H${lane} V${h - 12}"/><path class="head" d="M${lane - 6} ${h - 12} L${lane} ${h - 1} L${lane + 6} ${h - 12} Z"/>${label}</svg>`;
      }
    });
    return `<td class="gutter-cell">${html || '<span class="gutter-none">—</span>'}</td>`;
  }

  function filteredRows() {
    const meta = state.data.meta;
    const q = state.search.trim().toLowerCase();
    let rows = state.data.rows.slice();
    if (state.loopOnly && meta.hotLoop) rows = rows.filter((r) => r.loop);
    if (state.nonzeroOnly) rows = rows.filter((r) => r.total > 0);
    if (state.reason !== 'all') rows = rows.filter((r) => (r.r[state.reason] || 0) > 0);
    if (state.cls !== 'all') rows = rows.filter((r) => r.cls === state.cls);
    if (q) rows = rows.filter((r) => r.addr.toLowerCase().includes(q) || r.asm.toLowerCase().includes(q));
    const dir = state.sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const av = getVal(a, state.sortKey);
      const bv = getVal(b, state.sortKey);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
    return rows;
  }

  function renderTable() {
    const meta = state.data.meta;
    const filtered = filteredRows();
    const scopeTotal = filtered.reduce((s, r) => s + r.total, 0);
    const rows = state.limit === 0 ? filtered : filtered.slice(0, state.limit);
    const rank = new Map(rows.map((r, i) => [r.addrInt, i]));
    $('rowCount').textContent = `${fmt(filtered.length)} rows`;
    $('tableNote').textContent = `Showing ${fmt(rows.length)} of ${fmt(filtered.length)} matching instructions. Share is of ${fmt(scopeTotal)} samples in the current filter. Live GRF = unique rN bases live before the instruction. Dependencies gutter: arrow points to the producer row; red = SBID, violet = other; ext = outside the visible table.`;
    $('tableBody').innerHTML = rows.map((r, ci) => {
      const share = scopeTotal ? r.total / scopeTotal * 100 : 0;
      const selected = state.selected && state.selected.addrInt === r.addrInt ? ' class="selected"' : '';
      const cell = (v) => v ? `<td class="num">${fmt(v)}</td>` : '<td class="num zero">0</td>';
      return `
        <tr data-addr="${r.addrInt}"${selected}>
          <td class="addr">${esc(r.addr)}</td>
          <td class="asm" title="${esc(r.asm)}">${esc(r.asm)}</td>
          <td><span class="pill"><i class="class-dot" style="background:${classColor(r.cls)}"></i>${esc(r.cls)}</span></td>
          <td class="num">${r.live == null ? '—' : fmt(r.live)}</td>
          <td class="num"><strong>${fmt(r.total)}</strong></td>
          <td class="num">${share.toFixed(2)}%</td>
          <td><span class="pill"><i class="reason-dot" style="background:${reasonColor(r.dom)}"></i>${esc(r.dom)}</span></td>
          ${cell(r.r['SBID'])}
          ${cell(r.r['Synchronization'])}
          ${cell(r.r['Dist or Acc'])}
          ${cell(r.r['Pipe'])}
          ${cell(r.r['Send'])}
          ${cell(r.r['Instruction Fetch'])}
          ${cell(r.r['Active'])}
          ${gutterCell(r, ci, rank)}
        </tr>`;
    }).join('');
    updateSortIndicators();
  }

  function updateSortIndicators() {
    document.querySelectorAll('#stallTable thead th').forEach((th) => {
      th.classList.toggle('sorted', th.dataset.key === state.sortKey);
      th.classList.toggle('asc', th.dataset.key === state.sortKey && state.sortDir === 'asc');
    });
  }

  function renderDetail() {
    const r = state.selected;
    if (!r) {
      $('detailContent').innerHTML = '<p class="muted">Click a bar or a table row to inspect one instruction.</p>';
      return;
    }
    const meta = state.data.meta;
    const samples = scopeSamples(meta);
    const share = samples ? r.total / samples * 100 : 0;
    const reasons = meta.reasons.slice().sort((a, b) => (r.r[b] || 0) - (r.r[a] || 0));
    const reasonRows = reasons.map((name) => {
      const v = r.r[name] || 0;
      const w = r.total ? Math.min(100, v / r.total * 100) : 0;
      return `
        <div class="detail-reason">
          <span class="chart-label"><i class="reason-dot" style="background:${reasonColor(name)}"></i>${esc(name)}</span>
          <div class="chart-track"><span class="chart-fill" style="width:${w.toFixed(2)}%;background:${reasonColor(name)}"></span></div>
          <span class="val">${fmt(v)} · ${pct(v, r.total)}</span>
        </div>`;
    }).join('');
    const tags = [
      `<span class="pill"><i class="class-dot" style="background:${classColor(r.cls)}"></i>${esc(r.cls)}</span>`,
      `<span class="pill"><i class="reason-dot" style="background:${reasonColor(r.dom)}"></i>${esc(r.dom)}</span>`,
      `<span class="pill">${r.loop ? 'hot loop' : 'outside loop'}</span>`
    ].join('');
    const deps = (r.deps || []).slice(0, 8);
    const depRows = deps.map((d) => {
      const p = state.data.rows.find((x) => x.addr === d.addr);
      if (!p) return `<div class="dep-item"><span class="dep-reg">${esc(d.reg)}</span><span class="dep-asm">producer not in this export</span></div>`;
      const kind = d.kind === 'reg' ? 'source register' : d.kind === 'pred' ? 'predicate' : 'relative dependency';
      return `<div class="dep-item" title="${esc(kind)}"><button class="dep-link" type="button" data-addr="${p.addrInt}">${esc(p.addr)}</button><span class="dep-reg">${esc(d.reg)}</span><span class="dep-asm" title="${esc(p.asm)}">${esc(shortAsm(p.asm))}</span></div>`;
    }).join('');
    const depBlock = `<div class="dep-block"><div class="kicker">waits on</div><div class="dep-list">${depRows || `<div class="dep-empty">No source producer resolved${r.dom === 'SBID' ? ' (scoreboard token or cross-block dependency)' : ''}.</div>`}</div></div>`;
    $('detailContent').innerHTML = `
      <div class="detail-addr">${esc(r.addr)}</div>
      <div class="detail-tags">${tags}</div>
      <pre>${esc(r.asm)}</pre>
      <div class="detail-total"><span>Total samples</span><strong>${fmt(r.total)} · ${share.toFixed(2)}% of ${scopeLabel(meta)}</strong></div>
      <div class="detail-total"><span>Live GRF</span><strong>${r.live == null ? '—' : `${fmt(r.live)} before · ${fmt(r.liveAfter)} after`}</strong></div>
      ${depBlock}
      <div class="detail-reasons">${reasonRows}</div>
      <p class="hint">Source line: ${esc(r.src || 'not available in this export')}</p>`;
  }

  function selectByAddr(addr) {
    const r = state.data.rows.find((x) => x.addrInt === Number(addr));
    if (!r) return;
    state.selected = r;
    renderDetail();
    document.querySelectorAll('#tableBody tr').forEach((tr) => {
      tr.classList.toggle('selected', Number(tr.dataset.addr) === r.addrInt);
    });
    document.querySelectorAll('.map-bar').forEach((bar) => {
      bar.classList.toggle('selected', Number(bar.dataset.addr) === r.addrInt);
    });
    renderDependencyArrows();
  }

  function jumpToRow(target, rows) {
    if (!target) return;
    const idx = rows.indexOf(target);
    if (state.limit !== 0 && idx >= state.limit) {
      state.limit = 0;
      $('limitSelect').value = '0';
      renderTable();
    }
    selectByAddr(target.addrInt);
    const tr = document.querySelector(`#tableBody tr[data-addr="${target.addrInt}"]`);
    if (tr && tr.scrollIntoView) tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const bar = document.querySelector(`.map-bar[data-addr="${target.addrInt}"]`);
    if (bar && bar.scrollIntoView) bar.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    if (window.innerWidth < 1100) {
      const detail = $('detailPanel');
      if (detail && detail.scrollIntoView) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function jumpToMax() {
    const rows = filteredRows();
    if (!rows.length) return;
    const nonzero = rows.filter((r) => r.total > 0);
    const pool = nonzero.length ? nonzero : rows;
    jumpToRow(pool.reduce((a, b) => (b.total > a.total ? b : a)), rows);
  }

  function jumpToSmaller() {
    const rows = filteredRows();
    if (!rows.length) return;
    const nonzero = rows.filter((r) => r.total > 0);
    const pool = nonzero.length ? nonzero : rows;
    const maxRow = pool.reduce((a, b) => (b.total > a.total ? b : a));
    const selected = state.selected ? pool.find((r) => r.addrInt === state.selected.addrInt) : null;
    const base = selected ? selected.total : maxRow.total;
    const smaller = pool.filter((r) => r.total < base);
    let target;
    if (smaller.length) {
      const nextTotal = Math.max(...smaller.map((r) => r.total));
      target = smaller.find((r) => r.total === nextTotal);
    } else {
      target = maxRow;
    }
    jumpToRow(target, rows);
  }

  function selectSource(addr) {
    const p = state.data.rows.find((x) => x.addrInt === Number(addr));
    if (!p) return;
    let changed = false;
    if (state.loopOnly && !p.loop) {
      state.loopOnly = false;
      $('loopOnly').checked = false;
      changed = true;
    }
    if (state.cls !== 'all' && p.cls !== state.cls) {
      state.cls = 'all';
      $('classFilter').value = 'all';
      changed = true;
    }
    if (state.reason !== 'all' && !(p.r[state.reason] > 0)) {
      state.reason = 'all';
      $('reasonFilter').value = 'all';
      changed = true;
    }
    if (state.nonzeroOnly && p.total === 0) {
      state.nonzeroOnly = false;
      $('nonzeroOnly').checked = false;
      changed = true;
    }
    if (state.search) {
      const q = state.search.toLowerCase();
      if (!p.addr.toLowerCase().includes(q) && !p.asm.toLowerCase().includes(q)) {
        state.search = '';
        $('search').value = '';
        changed = true;
      }
    }
    if (changed) renderTable();
    jumpToRow(p, filteredRows());
  }

  function populateFilters() {
    const meta = state.data.meta;
    const reasons = REASON_ORDER.filter((r) => meta.reasons.includes(r));
    $('reasonFilter').innerHTML = `<option value="all">All reasons</option>` +
      reasons.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
    const totals = meta.hotLoop ? meta.classTotalsLoop : meta.classTotals;
    const classes = Object.keys(totals).sort((a, b) => totals[b].samples - totals[a].samples);
    $('classFilter').innerHTML = `<option value="all">All classes</option>` +
      classes.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    $('loopOnly').checked = state.loopOnly;
    $('loopOnly').disabled = !meta.hotLoop;
    $('nonzeroOnly').checked = state.nonzeroOnly;
    $('limitSelect').value = String(state.limit);
  }

  function renderAll() {
    populateFilters();
    renderSummary();
    renderReasonChart();
    renderClassChart();
    renderLegend();
    renderStallMap();
    renderTable();
    renderDetail();
    const meta = state.data.meta;
    $('lede').textContent = meta.hotLoop
      ? `${meta.kernelShort} — ${meta.workload}. Per-instruction EUSS stall samples from VTune.`
      : `${meta.kernelShort} — loaded stall_asm.csv. Per-instruction EUSS stall samples.`;
    $('footerText').textContent = `Source: ${meta.source} · ${meta.kernelShort} · ${meta.workload}`;
  }

  function clsOf(asm) {
    const a = String(asm || '').replace(/^\(\S+\)\s*/, '');
    const op = a.split(/\s+/)[0] || '';
    if (op.includes('dpas')) return 'dpas';
    if (op.startsWith('send')) return 'send';
    if (op.startsWith('sync') || op === 'nop') return 'sync/nop';
    if (['jmpi', 'goto', 'join', 'while', 'brc', 'brd', 'cmp', 'if', 'else', 'endif'].includes(op)) return 'control';
    if (op === 'math' || op.startsWith('math')) return 'math';
    if (op === 'mov' && /:(hf|bf|b8|ub|bf8|hf8)\b/.test(a) && /:(f|hf|bf)\b/.test(a)) return 'mov/convert';
    if (op === 'mov') return 'mov';
    if (['sel', 'max', 'min', 'csel'].includes(op)) return 'sel/max';
    return 'alu';
  }

  function partitionRegs(asm) {
    let s = String(asm || '')
      .replace(/\/\/.*$/, '')
      .replace(/\{[^}]*\}/g, '')
      .replace(/^\(\S+\)\s*/, '');
    const parts = s.split(/\s+/).filter(Boolean);
    if (!parts.length) return { def: new Set(), use: new Set(), mnem: '' };
    const mnem = parts[0].toLowerCase();
    const toks = [...s.matchAll(/\b(r\d+|acc\d+|f\d+|cr\d+|sr\d+|ce\d+|a\d+|null)\b/g)].map((m) => m[1]);
    const rn = toks.filter((t) => /^r\d+$/.test(t));
    const noRegs = mnem.startsWith('sync') || ['nop', 'jmpi', 'goto', 'while', 'brc', 'brd', 'join', 'if', 'else', 'endif', 'ret', 'exit'].includes(mnem);
    if (noRegs) return { def: new Set(), use: new Set(), mnem };
    if (mnem.startsWith('send')) return { def: new Set(), use: new Set(rn), mnem };
    if (mnem === 'cmp') return { def: new Set(), use: new Set(rn), mnem };
    if (mnem === 'dpas') {
      return { def: rn.length ? new Set([rn[0]]) : new Set(), use: new Set(rn), mnem };
    }
    const first = toks[0] || '';
    let dest = null;
    if (mnem === 'sel') dest = rn[0] || null;
    else if (/^r\d+$/.test(first)) dest = first;
    else if (first === 'null' || first === '' || /^(acc|f|cr|sr|ce|a)\d+$/.test(first)) dest = null;
    else dest = rn[0] || null;
    const use = new Set(rn);
    if (dest) use.delete(dest);
    return { def: dest ? new Set([dest]) : new Set(), use, mnem };
  }

  function computeLiveness(rows, blocks) {
    const labelIdx = {};
    for (const [lab, addr] of Object.entries(blocks || {})) {
      const i = rows.findIndex((r) => r.addrInt >= addr);
      if (i >= 0) labelIdx[lab] = i;
    }
    const parts = rows.map((r) => partitionRegs(r.asm));
    const labelAt = new Set(Object.values(labelIdx));
    let lastDef = new Map();
    for (let i = 0; i < rows.length; i++) {
      if (labelAt.has(i)) lastDef = new Map();
      const r = rows[i];
      const p = parts[i];
      const items = [];
      const seen = new Set();
      const add = (pi, reg, kind) => {
        if (pi == null || pi === i || pi < 0 || pi >= rows.length) return;
        const key = pi + '|' + reg;
        if (seen.has(key)) return;
        seen.add(key);
        items.push({ idx: pi, reg, kind });
      };
      for (const m of r.asm.replace(/\{[^}]*\}/g, '').matchAll(/\b([IAF])@(\d+)\b/g)) {
        add(i - Number(m[2]), `${m[1]}@${m[2]}`, m[1]);
      }
      for (const reg of p.use) {
        let pi = lastDef.get(reg);
        if (pi == null) {
          for (let j = i - 1; j >= Math.max(0, i - 300); j--) {
            if (parts[j].def.has(reg)) { pi = j; break; }
          }
        }
        add(pi, reg, 'reg');
      }
      items.sort((a, b) => b.idx - a.idx);
      r.deps = items.slice(0, 8).map((d) => ({ addr: rows[d.idx].addr, reg: d.reg, kind: d.kind }));
      for (const reg of p.def) lastDef.set(reg, i);
    }
    const succ = rows.map((r, i) => {
      const p = parts[i];
      const out = [];
      if (['jmpi', 'goto', 'while', 'brc', 'brd'].includes(p.mnem)) {
        const m = /bb_(\d+)/.exec(r.asm);
        const ti = m ? labelIdx['bb_' + m[1]] : undefined;
        if (ti != null) out.push(ti);
        const cond = ['while', 'brc', 'brd'].includes(p.mnem) || /^\(W&/.test(r.asm);
        if (cond && i + 1 < rows.length) out.push(i + 1);
        if (!out.length && i + 1 < rows.length) out.push(i + 1);
      } else if (!['ret', 'exit'].includes(p.mnem) && i + 1 < rows.length) {
        out.push(i + 1);
      }
      return out;
    });
    const liveIn = rows.map(() => new Set());
    const liveOut = rows.map(() => new Set());
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 1000) {
      changed = false;
      for (let i = rows.length - 1; i >= 0; i--) {
        const out = new Set();
        for (const s of succ[i]) for (const v of liveIn[s]) out.add(v);
        const inn = new Set(parts[i].use);
        for (const v of out) if (!parts[i].def.has(v)) inn.add(v);
        if (inn.size !== liveIn[i].size || out.size !== liveOut[i].size || [...inn].some((v) => !liveIn[i].has(v))) {
          liveIn[i] = inn;
          liveOut[i] = out;
          changed = true;
        }
      }
    }
    rows.forEach((r, i) => {
      r.live = liveIn[i].size;
      r.liveAfter = liveOut[i].size;
    });
  }

  function parseLine(line, delim) {
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { cur += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === delim && !quoted) {
        out.push(cur); cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out.map((x) => x.trim());
  }

  function buildLoadedData(text, fileName) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (!lines.length) throw new Error('empty CSV');
    const delim = lines[0].includes('\t') ? '\t' : ',';
    const header = parseLine(lines[0], delim).map((h) => h.replace(/^"|"$/g, '').trim());
    const idx = Object.fromEntries(header.map((h, i) => [h, i]));
    if (!('Address' in idx) || !('Assembly' in idx)) throw new Error('missing Address/Assembly columns');
    const reasonCols = header.filter((h) => h.startsWith('Stall Count:'));
    const reasonNames = reasonCols.map((h) => h.split(':', 2)[1]);
    const rows = [];
    const blocks = {};
    for (const line of lines.slice(1)) {
      const f = parseLine(line, delim);
      const addr = (f[idx.Address] || '').trim();
      const asm = (f[idx.Assembly] || '').trim();
      if (!addr.startsWith('0x') || !asm) continue;
      const addrInt = parseInt(addr, 16);
      if (!Number.isFinite(addrInt)) continue;
      const bm = /^Block (\d+):/.exec(asm);
      if (bm) { blocks['bb_' + bm[1]] = addrInt; continue; }
      const num = (name) => {
        const i = idx[name];
        const v = i == null ? '' : (f[i] || '').replace(/,/g, '');
        return v ? Number(v) || 0 : 0;
      };
      const r = {};
      for (const name of reasonNames) r[name] = num('Stall Count:' + name);
      const total = num('Stall Count');
      const stallReasons = reasonNames.filter((n) => n !== 'Active');
      const domEntry = stallReasons.map((n) => [n, r[n] || 0]).sort((a, b) => b[1] - a[1])[0] || ['None', 0];
      rows.push({
        addr, addrInt, asm, src: f[idx['Source Line']] || '', total, r,
        cls: clsOf(asm), loop: false,
        dom: domEntry[1] > 0 ? domEntry[0] : 'None', domVal: domEntry[1],
        live: null, liveAfter: null
      });
    }
    computeLiveness(rows, blocks);
    const liveVals = rows.map((r) => r.live || 0);
    const liveTop = rows.slice().sort((a, b) => (b.live || 0) - (a.live || 0))[0] || { addr: '—', live: 0, asm: '' };
    const meanLive = liveVals.length ? liveVals.reduce((a, b) => a + b, 0) / liveVals.length : 0;
    const minLive = liveVals.length ? Math.min(...liveVals) : 0;
    const maxLive = liveVals.length ? Math.max(...liveVals) : 0;
    const reasonTotals = Object.fromEntries(reasonNames.map((n) => [n, rows.reduce((s, r) => s + (r.r[n] || 0), 0)]));
    const classes = [...new Set(rows.map((r) => r.cls))];
    const classTotals = Object.fromEntries(classes.map((c) => {
      const rr = rows.filter((r) => r.cls === c);
      return [c, { samples: rr.reduce((s, r) => s + r.total, 0), count: rr.length }];
    }));
    const totalSamples = rows.reduce((s, r) => s + r.total, 0);
    const top = rows.slice().sort((a, b) => b.total - a.total)[0] || { addr: '—', asm: '', total: 0, dom: 'None' };
    return {
      meta: {
        title: 'Loaded VTune stall CSV',
        kernelShort: fileName,
        kernelFull: fileName,
        workload: 'loaded stall_asm.csv',
        source: 'VTune stall_asm.csv',
        generated: new Date().toISOString(),
        totalSamples,
        loopSamples: totalSamples,
        totalInstructions: rows.length,
        loopInstructions: rows.length,
        nonZeroInstructions: rows.filter((r) => r.total > 0).length,
        hotLoop: null,
        reasons: reasonNames,
        stallReasons: reasonNames.filter((n) => n !== 'Active'),
        reasonTotals,
        reasonTotalsLoop: { ...reasonTotals },
        classTotals,
        classTotalsLoop: Object.fromEntries(Object.entries(classTotals).map(([k, v]) => [k, { ...v }])),
        topInstruction: { addr: top.addr, asm: top.asm, total: top.total, dom: top.dom },
        live: {
          meanLoop: meanLive, minLoop: minLive, maxLoop: maxLive,
          meanAll: meanLive, minAll: minLive, maxAll: maxLive,
          maxInstruction: { addr: liveTop.addr, live: liveTop.live || 0, asm: liveTop.asm }
        }
      },
      rows
    };
  }

  function reset() {
    state.data = EMBEDDED;
    state.selected = null;
    state.sortKey = 'total';
    state.sortDir = 'desc';
    state.search = '';
    state.reason = 'all';
    state.cls = 'all';
    state.loopOnly = !!EMBEDDED.meta.hotLoop;
    state.nonzeroOnly = true;
    state.limit = 500;
    $('search').value = '';
    $('fileStatus').textContent = 'preloaded: fmha_stall_asm.csv';
    renderAll();
  }

  function applyLoadedData(data, label) {
    state.data = data;
    state.selected = null;
    state.sortKey = 'total';
    state.sortDir = 'desc';
    state.search = '';
    state.reason = 'all';
    state.cls = 'all';
    state.loopOnly = !!(data.meta && data.meta.hotLoop);
    state.nonzeroOnly = true;
    state.limit = 500;
    $('search').value = '';
    $('fileStatus').textContent = label;
    renderAll();
  }

  function basename(path) {
    return String(path || '').split('/').pop() || 'loaded';
  }

  function toEntries(files) {
    return Array.from(files || []).map((f) => ({ file: f, path: f.webkitRelativePath || f.name }));
  }

  async function readDirectory(handle, prefix = '') {
    const out = [];
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind === 'file') out.push({ file: await entry.getFile(), path: prefix + name });
      else if (entry.kind === 'directory') out.push(...await readDirectory(entry, prefix + name + '/'));
    }
    return out;
  }

  async function scanEntry(entry, prefix = '') {
    if (!entry) return [];
    if (entry.isFile) {
      const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
      return [{ file, path: prefix + (entry.name || file.name) }];
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const out = [];
      let batch = [];
      do {
        batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        for (const child of batch) out.push(...await scanEntry(child, prefix + entry.name + '/'));
      } while (batch.length);
      return out;
    }
    return [];
  }

  async function loadFromEntries(entries) {
    if (!entries || !entries.length) {
      $('fileStatus').textContent = 'No files found.';
      return;
    }
    const csv = entries.find((e) => /(^|\/)stall_asm\.csv$/i.test(e.path))
      || entries.find((e) => /(^|\/)[^/]*stall[^/]*asm[^/]*\.csv$/i.test(e.path))
      || entries.find((e) => /\.csv$/i.test(e.path) && /fmha_stall_asm/i.test(e.path));
    const dataJs = entries.find((e) => /(^|\/)fmha_stall_asm\.js$/i.test(e.path))
      || entries.find((e) => /\.js$/i.test(e.path) && /fmha_stall_asm/i.test(e.path));
    try {
      if (csv) {
        const text = await csv.file.text();
        const loaded = buildLoadedData(text, basename(csv.path));
        applyLoadedData(loaded, `loaded: ${csv.path} · ${loaded.rows.length} instr`);
        return;
      }
      if (dataJs) {
        const text = await dataJs.file.text();
        const match = text.match(/window\.VTUNE_DATA\s*=\s*(\{[\s\S]*\});?\s*$/);
        if (!match) throw new Error('not an xsight dataset');
        const data = JSON.parse(match[1]);
        if (!data.meta || !Array.isArray(data.rows)) throw new Error('invalid xsight dataset');
        applyLoadedData(data, `loaded: ${dataJs.path} · ${data.rows.length} instr`);
        return;
      }
      if (entries.some((e) => /(^|\/)sqlite-db\/dicer\.db$/i.test(e.path))) {
        $('fileStatus').textContent = 'Found a .vtune database. This browser build needs the exported stall_asm.csv; see README.';
        return;
      }
      $('fileStatus').textContent = 'No stall_asm.csv found in the selected folder.';
    } catch (err) {
      $('fileStatus').textContent = `load failed: ${err.message}`;
    }
  }

  async function openFolder() {
    if ('showDirectoryPicker' in window) {
      try {
        const dir = await window.showDirectoryPicker({ mode: 'read' });
        $('fileStatus').textContent = 'scanning folder…';
        await loadFromEntries(await readDirectory(dir));
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        $('fileStatus').textContent = `folder open failed: ${err.message}`;
      }
      return;
    }
    $('folderInput').click();
  }

  // Events
  $('reasonFilter').addEventListener('change', (e) => {
    state.reason = e.target.value;
    renderStallMap();
    renderTable();
  });
  $('classFilter').addEventListener('change', (e) => {
    state.cls = e.target.value;
    renderTable();
  });
  $('loopOnly').addEventListener('change', (e) => {
    state.loopOnly = e.target.checked;
    renderTable();
  });
  $('nonzeroOnly').addEventListener('change', (e) => {
    state.nonzeroOnly = e.target.checked;
    renderTable();
  });
  $('limitSelect').addEventListener('change', (e) => {
    state.limit = Number(e.target.value);
    renderTable();
  });
  $('search').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderTable();
  });
  document.querySelectorAll('#stallTable thead th').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.key;
      if (state.sortKey === key) state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      else { state.sortKey = key; state.sortDir = 'desc'; }
      renderTable();
    });
  });
  $('tableBody').addEventListener('click', (e) => {
    const src = e.target.closest('.gutter-ext-link');
    if (src) {
      e.stopPropagation();
      selectSource(src.dataset.addr);
      return;
    }
    const tr = e.target.closest('tr[data-addr]');
    if (tr) selectByAddr(tr.dataset.addr);
  });
  $('stallMap').addEventListener('click', (e) => {
    const bar = e.target.closest('.map-bar');
    if (bar) selectByAddr(bar.dataset.addr);
  });
  $('detailPanel').addEventListener('click', (e) => {
    const link = e.target.closest('.dep-link');
    if (link) selectByAddr(link.dataset.addr);
  });
  $('resetBtn').addEventListener('click', reset);
  $('jumpMaxBtn').addEventListener('click', jumpToMax);
  $('jumpSmallerBtn').addEventListener('click', jumpToSmaller);
  $('printBtn').addEventListener('click', () => window.print());
  const THEME_KEY = 'vtune-stall-viewer-theme';
  function applyTheme(theme) {
    document.body.dataset.theme = theme;
    const btn = $('themeBtn');
    if (btn) btn.textContent = theme === 'light' ? '◐ Dark' : '☀ Light';
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* ignore */ }
  }
  function initTheme() {
    let theme = 'light';
    try { theme = localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { /* ignore */ }
    applyTheme(theme);
  }
  const themeBtn = $('themeBtn');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = document.body.dataset.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      renderSummary();
      renderReasonChart();
      renderClassChart();
      renderLegend();
      renderStallMap();
      renderTable();
      renderDetail();
    });
  }
  $('fileInput').addEventListener('change', (e) => {
    const entries = toEntries(e.target.files);
    e.target.value = '';
    if (entries.length) loadFromEntries(entries);
  });
  $('folderInput').addEventListener('change', (e) => {
    const entries = toEntries(e.target.files);
    e.target.value = '';
    if (entries.length) loadFromEntries(entries);
  });
  $('openFolderBtn').addEventListener('click', openFolder);

  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  const showDrop = (show) => { $('dropOverlay').hidden = !show; };
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth += 1;
    showDrop(true);
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', (e) => {
    if (dragDepth === 0) return;
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) showDrop(false);
  });
  window.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    showDrop(false);
    const dt = e.dataTransfer;
    try {
      const items = Array.from(dt.items || []).filter((i) => i.kind === 'file');
      let entries = [];
      if (items.length && items[0].webkitGetAsEntry) {
        for (const item of items) {
          const entry = item.webkitGetAsEntry();
          if (entry) entries.push(...await scanEntry(entry));
        }
      }
      if (!entries.length) entries = toEntries(dt.files);
      await loadFromEntries(entries);
    } catch (err) {
      $('fileStatus').textContent = `load failed: ${err.message}`;
    }
  });

  initTheme();
  renderAll();
})();
