/* cond.js — v32: lente WOD e HYROX, filtro Treino 1 / Treino 2 e cartões
 * que se expandem.
 *
 * Porquê: comparar WODs pelo nome ou pelo conjunto de movimentos quase nunca
 * dava resultado (cada WOD é diferente). Agora cada treino de condicionamento
 * fica só numa de duas famílias — HYROX ou WOD — e a intensidade sai do que o
 * relógio mede sempre: FC média, calorias e tempo. A comparação fina passa a
 * ser por movimento: o mesmo movimento, com as mesmas repetições e o mesmo
 * peso, entre treinos diferentes.
 *
 * Carregado depois do dash.js e antes do app.js. */

/* ---------- Filtro Treino 1 / Treino 2 ---------- */

let slotFilter = 0;   // 0 = todos, 1 = Treino 1, 2 = Treino 2

function bySlot(sessions) {
  return slotFilter ? sessions.filter((s) => sessionSlot(s) === slotFilter) : sessions;
}

const SLOT_LENSES = ['sessoes', 'forca', 'wod'];

function syncSlotFilter() {
  const bar = $('#slot-filter');
  if (!bar) return;
  bar.hidden = SLOT_LENSES.indexOf(currentLens) < 0;
  bar.querySelectorAll('.seg').forEach((b) =>
    b.classList.toggle('is-active', Number(b.dataset.slot) === slotFilter));
}

/* ---------- Detalhe: painel que sobe ---------- */

/* Cada cartão e cada painel abre o detalhe num painel que sobe do fundo:
 * a página fica sempre igual e o detalhe lê-se por cima. */

function xcard(o) {
  return '<div class="xcard' + (o.cls ? ' ' + o.cls : '') + '" data-x="' + escapeHtml(o.id) + '">' +
    '<button type="button" class="xc-head" aria-haspopup="dialog">' +
      (o.icon ? dIcon(o.icon) : '') +
      '<span class="xc-t"><b>' + o.title + '</b>' + (o.meta ? '<span>' + o.meta + '</span>' : '') + '</span>' +
      '<span class="xc-v">' + (o.value != null ? '<span class="xc-num">' + o.value + (o.unit ? '<small>' + o.unit + '</small>' : '') + '</span>' : '') +
        (o.chip || '') + '</span>' +
      '<i class="xc-chev" aria-hidden="true"></i>' +
    '</button>' +
    (o.summary ? '<div class="xc-sum">' + o.summary + '</div>' : '') +
    '<div class="xc-body" hidden>' + o.body + '</div>' +
  '</div>';
}

/* Ícone de cada painel antigo, pelo título. */
const PANEL_ICONS = [
  [/previs|peso corporal/i, 'scale'], [/destaque/i, 'bolt'], [/força estimada|progress|todos os movimentos/i, 'trend'],
  [/RM|força para|levant/i, 'dumbbell'], [/padrão/i, 'layers'], [/volume/i, 'chart'], [/tempo|duração/i, 'clock'],
  [/carga/i, 'pulse'], [/consist|por semana|dia da semana|mês/i, 'calendar'], [/descanso/i, 'moon'],
  [/plano alimentar/i, 'leaf'], [/metabol/i, 'flame'], [/medidas/i, 'ruler']
];

/* Os painéis antigos das lentes passam a cartões fechados: título à vista,
 * conteúdo num toque. A página deixa de ser um scroll sem fim. */
function collapsePanels() {
  document.querySelectorAll('[data-lens-panel] > section.panel').forEach((p, i) => {
    if (p.classList.contains('xpanel')) return;
    const head = p.querySelector(':scope > .panel-head') || p.querySelector(':scope > h2');
    if (!head) return;
    p.classList.add('xpanel');
    p.dataset.xp = 'p' + i;
    head.classList.add('xp-head');
    head.setAttribute('role', 'button');
    head.setAttribute('tabindex', '0');
    head.setAttribute('aria-haspopup', 'dialog');
    const title = (head.querySelector('h2') || head).textContent;
    const hit = PANEL_ICONS.find(([re]) => re.test(title));
    if (hit) head.insertAdjacentHTML('afterbegin', dIcon(hit[1]));
    const chev = document.createElement('i');
    chev.className = 'xc-chev';
    chev.setAttribute('aria-hidden', 'true');
    head.appendChild(chev);
  });
}

/* ---------- Painel que sobe ---------- */

/* Os nós do detalhe mudam-se para o painel e voltam ao sítio ao fechar:
 * guardam os ids e os eventos, por isso selects, sliders e gráficos
 * continuam a funcionar e a ser redesenhados pela app. */
let sheetState = null;   // { moved: [{ node, mark, wasHidden }] }

function openSheet(o) {
  closeSheet(true);
  const sheet = $('#sheet');
  if (!sheet) return;
  $('#sheet-icon').innerHTML = o.icon ? dIcon(o.icon, 'is-big') : '';
  $('#sheet-kicker').textContent = o.kicker || '';
  $('#sheet-title').textContent = o.title || '';
  $('#sheet-hero').innerHTML = o.hero || '';
  $('#sheet-hero').hidden = !o.hero;
  const bodyHost = $('#sheet-body');
  bodyHost.innerHTML = '';
  const moved = [];
  (o.nodes || []).forEach((node) => {
    // Conteúdo gerado na hora (sem pai) só se mostra; o resto volta ao sítio.
    const mark = node.parentNode ? document.createComment('sheet') : null;
    if (mark) node.parentNode.insertBefore(mark, node);
    moved.push({ node, mark, wasHidden: node.hidden });
    if (node.classList.contains('xc-body')) node.hidden = false;   // o resto mantém o que a app escondeu
    bodyHost.appendChild(node);
  });
  sheetState = { moved };
  bodyHost.scrollTop = 0;
  sheet.hidden = false;
  document.documentElement.classList.add('sheet-lock');
  void sheet.offsetHeight;   // aplica o estado fechado antes de animar a subida
  sheet.classList.add('is-open');
  if (o.after) o.after(bodyHost);
  bodyHost.querySelectorAll('.heatmap-host').forEach((h) => { h.scrollLeft = h.scrollWidth; });
  $('#sheet-x').focus({ preventScroll: true });
}

function closeSheet(immediate) {
  const sheet = $('#sheet');
  if (!sheet || !sheetState) return;
  const st = sheetState;
  sheetState = null;
  const restore = () => {
    st.moved.forEach(({ node, mark, wasHidden }) => {
      // Se a página foi redesenhada entretanto, o marcador já não existe: o nó
      // antigo deixa de ser preciso.
      if (mark && mark.parentNode) { mark.parentNode.insertBefore(node, mark); mark.remove(); }
      else if (!mark) node.remove();
      node.hidden = wasHidden;
    });
  };
  sheet.classList.remove('is-open');
  $('#sheet-panel').style.transform = '';
  document.documentElement.classList.remove('sheet-lock');
  if (immediate) { restore(); sheet.hidden = true; return; }
  setTimeout(() => { restore(); if (!sheetState) sheet.hidden = true; }, 260);
}

function sheetFromCard(card) {
  const body = card.querySelector('.xc-body');
  const v = card.querySelector('.xc-v');
  const sum = card.querySelector('.xc-sum');
  const ic = card.querySelector('.xc-head .dico');
  openSheet({
    title: card.querySelector('.xc-t b').textContent,
    kicker: (card.querySelector('.xc-t span') || {}).textContent || '',
    hero: '<div class="sheet-num">' + (v ? v.innerHTML : '') + '</div>' + (sum ? '<div class="sheet-sum">' + sum.innerHTML + '</div>' : ''),
    nodes: body ? [body] : [],
    after: () => { if (card.dataset.chart) drawXcardChart(card, body); }
  });
  if (ic) $('#sheet-icon').innerHTML = ic.outerHTML.replace('class="dico"', 'class="dico is-big"');
}

function sheetFromPanel(p) {
  const head = p.querySelector('.xp-head');
  const title = (head.querySelector('h2') || head).textContent.trim();
  const ic = head.querySelector('.dico');
  const lensBtn = document.querySelector('#lens-picker .seg.is-active');
  const nodes = Array.from(p.children).filter((c) => c !== head);
  // O que está no título além do nome (ex.: contagem) vai para o subtítulo.
  const extra = Array.from(head.querySelectorAll('small')).map((s) => s.textContent.trim()).filter(Boolean).join(' · ');
  openSheet({
    title,
    kicker: (lensBtn ? lensBtn.textContent : '') + (extra ? ' · ' + extra : ''),
    nodes
  });
  if (ic) $('#sheet-icon').innerHTML = ic.outerHTML.replace('class="dico"', 'class="dico is-big"');
}

/* Arrastar o painel para baixo fecha-o. */
function bindSheetDrag() {
  const panel = $('#sheet-panel');
  if (!panel) return;
  let y0 = null, dy = 0;
  const start = (ev) => {
    if (!ev.target.closest('#sheet-grab, .sheet-head') || ev.target.closest('button')) return;
    y0 = ev.clientY; dy = 0;
    panel.style.transition = 'none';
    try { panel.setPointerCapture(ev.pointerId); } catch (e) { /* sem captura: o arrasto continua dentro do painel */ }
  };
  const move = (ev) => {
    if (y0 == null) return;
    dy = Math.max(0, ev.clientY - y0);
    panel.style.transform = 'translateY(' + dy + 'px)';
  };
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    panel.style.transition = '';
    if (dy > 90) closeSheet(); else panel.style.transform = '';
  };
  panel.addEventListener('pointerdown', start);
  panel.addEventListener('pointermove', move);
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
}

/* ---------- HYROX ou WOD ---------- */

const HYROX_STATION = /ski ?erg|sled|burpee broad|sandbag|farmers? carry|^row|wall ball/i;

function condKind(session, wods) {
  // Corrida: o WOD só tem Run (5 km, treino de corrida). Fica à parte do CrossFit.
  const moves = [].concat.apply([], wods.map((w) => w.movements || [])).filter((m) => m.exerciseId);
  if (moves.length && moves.every((m) => /^run/i.test(exerciseName(m.exerciseId) || ''))) return 'corrida';
  if (/hyrox/i.test(session.notes || '') || wods.some((w) => /hyrox/i.test(w.name || ''))) return 'hyrox';
  // Sem o nome: corrida mais pelo menos três estações típicas.
  let run = false;
  const st = new Set();
  wods.forEach((w) => (w.movements || []).forEach((m) => {
    const n = m.exerciseId ? exerciseName(m.exerciseId) || '' : '';
    if (/^run/i.test(n)) run = true;
    else if (HYROX_STATION.test(n)) st.add(n.toLowerCase());
  }));
  return run && st.size >= 3 ? 'hyrox' : 'wod';
}

const KIND_LABEL = { wod: 'WOD', hyrox: 'HYROX', corrida: 'Corrida' };

/* ---------- Intensidade: FC, calorias e tempo ---------- */

const INT_LEVELS = [
  { label: 'Leve', cls: 'lv-0' },
  { label: 'Moderada', cls: 'lv-1' },
  { label: 'Dura', cls: 'lv-2' },
  { label: 'Máxima', cls: 'lv-3' }
];

function clamp01(v) { return Math.max(0, Math.min(1, v)); }

function percentile(arr, q) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))];
}

/* Índice 0–100: metade vem da FC média (% da máxima), 30% das calorias por
 * minuto (relativas ao teu topo nessa família) e 20% da duração (aguentar o
 * esforço mais tempo pesa). Sem um dos dados, os outros repartem o peso. */
function intensityIndex(r, kcalTop) {
  const parts = [];
  if (r.pct != null) parts.push([0.5, clamp01((r.pct - 50) / 45)]);
  if (r.kcalMin != null && kcalTop) parts.push([0.3, clamp01(r.kcalMin / kcalTop)]);
  if (r.dur) parts.push([0.2, clamp01(Math.log(r.dur / 10) / Math.log(9))]);
  // Só a duração não diz nada sobre intensidade.
  if (!parts.length || (parts.length === 1 && r.pct == null && r.kcalMin == null)) return null;
  const w = parts.reduce((a, p) => a + p[0], 0);
  return Math.round(100 * parts.reduce((a, p) => a + p[0] * p[1], 0) / w);
}

function levelOf(idx) {
  if (idx == null) return null;
  return idx >= 75 ? 3 : idx >= 60 ? 2 : idx >= 45 ? 1 : 0;
}

function levelChip(lv) {
  return lv == null ? '<span class="dchip is-none">sem FC</span>'
    : '<span class="lvchip ' + INT_LEVELS[lv].cls + '">' + INT_LEVELS[lv].label + '</span>';
}

/* Uma linha por sessão de condicionamento: com WOD, ou só com métricas
 * (sem séries de força). As sessões só de força ficam de fora. */
function condRows(sessions, allWods, allSets) {
  const wodsBy = {};
  allWods.forEach((w) => { (wodsBy[w.sessionId] = wodsBy[w.sessionId] || []).push(w); });
  const hasSets = new Set(allSets.map((s) => s.sessionId));
  const rows = [];
  sessions.forEach((s) => {
    const wods = wodsBy[s.id] || [];
    if (!wods.length && hasSets.has(s.id)) return;
    if (!wods.length && !s.durationMin) return;
    rows.push({
      s, wods,
      kind: condKind(s, wods),
      dur: s.durationMin || null,
      kcalMin: kcalPerMin(s),
      pct: pctMaxHr(s.avgHr),
      name: (wods[0] && wods[0].name) || (wods.length ? 'WOD' : 'Sessão sem WOD'),
      mixed: hasSets.has(s.id),
      rpe: s.rpe || null
    });
  });
  // O topo das calorias por minuto é por família: HYROX e WOD gastam diferente.
  ['wod', 'hyrox', 'corrida'].forEach((k) => {
    const top = percentile(rows.filter((r) => r.kind === k && r.kcalMin != null).map((r) => r.kcalMin), 0.9);
    rows.filter((r) => r.kind === k).forEach((r) => {
      r.idx = intensityIndex(r, top);
      r.lv = levelOf(r.idx);
    });
  });
  return rows.sort((a, b) => b.s.date.localeCompare(a.s.date));
}

function avgOfRows(rows, f) {
  const v = rows.map(f).filter((x) => x != null && isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function condRowHtml(r) {
  const meta = [
    r.dur ? Math.round(r.dur) + ' min' : null,
    r.kcalMin ? dec(r.kcalMin) + ' kcal/min' : null,
    r.pct ? Math.round(r.pct) + '% FCmáx' : null,
    r.rpe ? 'RPE ' + r.rpe : null
  ].filter(Boolean).join(' · ');
  return '<div class="crow">' +
    '<div class="crow-main"><b>' + escapeHtml(r.name) + '</b>' +
      '<span>' + prettyDate(r.s.date).toLowerCase() + ' · <em class="slot-tag slot-' + sessionSlot(r.s) + '">T' + sessionSlot(r.s) + '</em>' +
      (meta ? ' · ' + meta : '') + (r.mixed ? ' · inclui força' : '') + '</span>' + rpeMismatchHtml(r) + '</div>' +
    '<div class="crow-val"><span class="crow-idx">' + (r.idx != null ? r.idx : '—') + '</span>' + levelChip(r.lv) + '</div>' +
  '</div>';
}

function levelBar(rows) {
  const c = [0, 0, 0, 0];
  let n = 0;
  rows.forEach((r) => { if (r.lv != null) { c[r.lv]++; n++; } });
  if (!n) return '';
  return '<div class="lvbar">' + c.map((v, i) => v
    ? '<i class="' + INT_LEVELS[i].cls + '" style="flex:' + v + '" title="' + INT_LEVELS[i].label + ': ' + v + '"></i>' : ''
  ).join('') + '</div>' +
  '<div class="lvlegend">' + c.map((v, i) => v ? '<span><i class="' + INT_LEVELS[i].cls + '"></i>' + INT_LEVELS[i].label + ' ' + v + '</span>' : '').join('') + '</div>';
}

/* Cartão de uma família: últimas 4 semanas contra as 4 anteriores. */
function kindCardHtml(kind, rows) {
  const today = todayISO();
  const a0 = addDaysISO(today, -27), b0 = addDaysISO(today, -55), b1 = addDaysISO(today, -28);
  const cur = rows.filter((r) => r.s.date >= a0 && r.s.date <= today);
  const prev = rows.filter((r) => r.s.date >= b0 && r.s.date <= b1);
  const A = (list, f) => avgOfRows(list, f);
  const idxNow = A(cur, (r) => r.idx), idxPrev = A(prev, (r) => r.idx);
  const stat = (label, now, before, unit, digits, good) =>
    '<div class="cstat"><span>' + label + '</span><b>' + (now != null ? kgTxt(now, digits) + (unit ? '<small>' + unit + '</small>' : '') : '—') + '</b>' +
    deltaChip(now != null && before != null ? now - before : null, '', good, digits) + '</div>';
  const summary =
    '<div class="cstats">' +
      stat('Treinos', cur.length, prev.length, '', 0, 'up') +
      stat('Duração', A(cur, (r) => r.dur), A(prev, (r) => r.dur), 'min', 0, null) +
      stat('kcal/min', A(cur, (r) => r.kcalMin), A(prev, (r) => r.kcalMin), '', 1, 'up') +
      stat('FC média', A(cur, (r) => r.pct), A(prev, (r) => r.pct), '%', 0, 'up') +
    '</div>' + levelBar(cur) + rpeLineHtml(cur, prev);
  const recent = rows.slice(0, 15);
  const body =
    '<div class="xc-chart" data-chart-host></div>' +
    '<p class="xc-cap">Índice de intensidade das últimas ' + Math.min(20, rows.length) + ' sessões</p>' +
    recent.map(condRowHtml).join('') +
    (rows.length > recent.length ? '<p class="hint">Mostra as 15 mais recentes de ' + rows.length + '.</p>' : '');
  return xcard({
    id: 'kind-' + kind, cls: 'xc-kind', icon: kind === 'hyrox' ? 'pulse' : 'bolt',
    title: KIND_LABEL[kind],
    meta: rows.length + (rows.length === 1 ? ' sessão' : ' sessões') + ' · índice médio, 4 semanas',
    value: idxNow != null ? Math.round(idxNow) : '—', unit: '/100',
    chip: deltaChip(idxNow != null && idxPrev != null ? idxNow - idxPrev : null, '', 'up', 0),
    summary, body
  });
}

/* ---------- Movimento a movimento ---------- */

/* As variações de uma família (Squat Clean, Power Clean, Hang…) juntam-se
 * num só cartão: o peso máximo é o mais alto de todas, e cada registo diz de
 * que variação veio. Movimentos sem família (Pull-up, Strict Pull-up…) ficam
 * cada um no seu cartão: são diferentes. */
function moveEntries(rows) {
  const by = {};
  rows.forEach((r) => {
    if (r.kind === 'corrida') return;   // as corridas têm o seu cartão
    r.wods.forEach((w) => (w.movements || []).forEach((m) => {
      if (!m.exerciseId) return;
      const fam = liftFamilyOf(m.exerciseId);
      const key = fam ? 'fam-' + fam.key : m.exerciseId;
      (by[key] = by[key] || []).push({
        ex: m.exerciseId, date: r.s.date, slot: sessionSlot(r.s), kind: r.kind, wod: w.name || 'WOD',
        total: movementTotal(w, m), per: w.format === 'amrap' && m.everyRound !== false ? m.qty : null, kg: m.weightKg != null ? Number(m.weightKg) : null,
        idx: r.idx, lv: r.lv
      });
    }));
  });
  return by;
}

function qtyTxt(total, unit) {
  if (total == null) return 'máx';
  return Math.round(total).toLocaleString('pt-PT') + (unit === 'reps' ? ' reps' : ' ' + UNITS[unit]);
}

/* Prescrição = variação + repetições (ou metros, calorias) + peso. Só
 * tentativas com a mesma prescrição se comparam entre si: aí, o que muda é o
 * esforço que custou. */
function moveCardHtml(key, list) {
  const fam = key.indexOf('fam-') === 0 ? LIFT_FAMILIES.find((f) => 'fam-' + f.key === key) : null;
  const unit = exerciseUnit(list[0].ex);
  list.sort((a, b) => b.date.localeCompare(a.date));
  const last = list[0];
  const withKg = list.filter((e) => e.kg != null);
  const top = withKg.length ? withKg.reduce((b, e) => (e.kg > b.kg ? e : b)) : null;
  // Numa família, a nota diz sempre a variação.
  const varOf = (e) => (fam ? exerciseName(e.ex) + ' · ' : '');

  const today = todayISO();
  const a0 = addDaysISO(today, -27), b0 = addDaysISO(today, -55), b1 = addDaysISO(today, -28);
  const vol = (from, to) => list.filter((e) => e.date >= from && e.date <= to && e.total != null).reduce((a, e) => a + e.total, 0);
  const vNow = vol(a0, today), vPrev = vol(b0, b1);

  const groups = {};
  list.forEach((e) => {
    // Num AMRAP a prescrição é a ronda; o total depende de quantas fizeste.
    const k = e.ex + '|' + (e.per != null ? 'r' + e.per : e.total != null ? Math.round(e.total) : 'max') + '|' + (e.kg != null ? e.kg : '');
    (groups[k] = groups[k] || []).push(e);
  });
  const repeated = Object.keys(groups).filter((k) => groups[k].length > 1)
    .sort((a, b) => groups[b].length - groups[a].length);

  const presc = (e) => qtyTxt(e.total, unit) + (e.kg != null ? ' · ' + kgTxt(e.kg, e.kg % 1 ? 1 : 0) + ' kg' : '');
  const same = repeated.map((k) => {
    const g = groups[k];   // mais recente primeiro
    // Com 4 ou mais tentativas, as 3 últimas contra as 3 de antes (menos ruído
    // que comparar dois dias soltos); com menos, a primeira contra a última.
    const n = g.length >= 4 ? Math.min(3, Math.floor(g.length / 2)) : 1;
    const avgIdx = (arr) => avgOfRows(arr, (e) => e.idx);
    const now = g.length >= 4 ? avgIdx(g.slice(0, n)) : g[0].idx;
    const before = g.length >= 4 ? avgIdx(g.slice(n, 2 * n)) : g[g.length - 1].idx;
    const d = now != null && before != null ? now - before : null;
    const txt = (v) => v != null ? Math.round(v) : '—';
    return '<div class="pgroup"><div class="pg-head"><b>' + escapeHtml(varOf(g[0])) + (g[0].per != null ? presc(Object.assign({}, g[0], { total: g[0].per })) + ' por ronda' : presc(g[0])) + '</b><span>' + g.length + '× · índice ' +
      txt(before) + ' → ' + txt(now) + ' ' +
      // Mesma prescrição com índice mais baixo = custou menos = estás melhor.
      deltaChip(d, '', 'down', 0) + '</span></div>' +
      g.slice(0, 6).map((e) => '<div class="pg-row"><span>' + prettyDate(e.date).toLowerCase() + ' · T' + e.slot + ' · ' + escapeHtml(e.wod) + '</span>' +
        '<span>' + (e.idx != null ? e.idx : '—') + '</span></div>').join('') +
      (g.length > 6 ? '<div class="pg-row"><span>+ ' + (g.length - 6) + ' mais antigas</span><span></span></div>' : '') +
    '</div>';
  }).join('');

  // Numa família, o melhor de cada variação (com a data), como na Força.
  let perVar = '';
  if (fam) {
    const best = {};
    withKg.forEach((e) => { if (!best[e.ex] || e.kg > best[e.ex].kg) best[e.ex] = e; });
    const ids = Object.keys(best).sort((a, b) => best[b].kg - best[a].kg);
    if (ids.length) {
      perVar = '<p class="xc-cap">Melhor de cada variação</p><div class="lvars">' + ids.map((id) =>
        '<div class="lvar"><span>' + escapeHtml(exerciseName(id)) + '</span><span>' + kgTxt(best[id].kg, best[id].kg % 1 ? 1 : 0) +
        ' kg <em>' + prettyDate(best[id].date).toLowerCase() + '</em></span></div>').join('') + '</div>';
    }
  }

  const hist = list.slice(0, 12).map((e) =>
    '<div class="pg-row"><span>' + prettyDate(e.date).toLowerCase() + ' · ' + KIND_LABEL[e.kind] + ' T' + e.slot + ' · ' + escapeHtml(e.wod) + '</span>' +
    '<span><b>' + escapeHtml(varOf(e)) + presc(e) + '</b></span></div>').join('');

  const body = perVar +
    (same
      ? '<p class="xc-cap">Mesma prescrição repetida</p>' + same +
        '<p class="hint">Mesma variação, mesmas repetições e mesmo peso: se o índice de intensidade da sessão desce, o treino custou-te menos. ' +
        'Com 4 ou mais vezes compara a média das últimas 3 com as 3 de antes.</p>'
      : '<p class="hint">Ainda não repetiste a mesma prescrição (variação, repetições e peso). Quando repetires, aparece aqui lado a lado.</p>') +
    '<p class="xc-cap">Histórico</p>' + hist;

  return xcard({
    id: 'mv-' + key, cls: 'xc-move', icon: unit === 'reps' ? 'dumbbell' : 'repeat',
    title: escapeHtml(fam ? fam.name : exerciseName(key)),
    meta: (top && fam ? 'máx em ' + exerciseName(top.ex) + ' · ' : '') + list.length + '× · último ' + varOf(last) + presc(last).toLowerCase(),
    value: top ? kgTxt(top.kg, top.kg % 1 ? 1 : 0) : (vNow ? Math.round(vNow).toLocaleString('pt-PT') : '—'),
    unit: top ? 'kg máx' : (unit === 'reps' ? 'reps' : UNITS[unit]) + ' 4 sem',
    chip: top ? '' : deltaChip(vNow && vPrev ? vNow - vPrev : null, '', 'up', 0),
    // Aqui 0 é mesmo zero (não fizeste), não "máx".
    summary: '<div class="cmini">Volume 4 semanas: <b>' + qtyTxt(vNow, unit) + '</b> · antes ' + qtyTxt(vPrev, unit) + ' ' +
      deltaChip(vNow || vPrev ? vNow - vPrev : null, '', 'up', 0) + '</div>',
    body
  });
}

/* ---------- Lente ---------- */

let condCache = null;   // séries do gráfico de cada cartão, para desenhar ao abrir

function renderCondLens(sessions, allWods, allSets) {
  const host = $('#cond-host');
  if (!host) return;
  const rows = condRows(sessions, allWods, allSets);
  condCache = {};
  if (!rows.length) {
    host.innerHTML = '<div class="dtile is-wide"><div class="dt-label">Sem treinos de condicionamento</div>' +
      '<div class="dt-sub">Regista um WOD ou um HYROX com duração, calorias e FC média.</div></div>';
    return;
  }

  const kinds = ['wod', 'hyrox'].filter((k) => rows.some((r) => r.kind === k));   // a corrida vem depois
  let html = '<p class="dash-caption">Últimas 4 semanas contra as 4 anteriores · intensidade pela FC, calorias e tempo · toca num cartão para abrir</p>';
  kinds.forEach((k) => {
    const kr = rows.filter((r) => r.kind === k);
    condCache['kind-' + k] = kr.filter((r) => r.idx != null).slice(0, 20).reverse()
      .map((r) => ({ x: r.s.date, y: r.idx }));
    html += kindCardHtml(k, kr);
  });

  // Corrida à parte: foge ao CrossFit; compara-se pelo ritmo e pelo 5 km.
  const runs = rows.filter((r) => r.kind === 'corrida');
  if (runs.length) html += runCardHtml(runs);

  const moves = moveEntries(rows);
  const label = (k) => (k.indexOf('fam-') === 0 ? k.slice(4) : exerciseName(k) || '');
  const ids = Object.keys(moves).sort((a, b) => moves[b].length - moves[a].length ||
    label(a).localeCompare(label(b), 'en'));
  html += '<h2 class="section-title">Movimento a movimento</h2>';
  html += ids.length
    ? ids.map((id) => moveCardHtml(id, moves[id])).join('')
    : '<p class="hint">Acrescenta os movimentos aos WODs (com repetições e peso) para os comparares entre treinos.</p>';

  html += '<p class="hint cond-note">Índice de intensidade (0–100): 50% FC média em % da máxima, 30% calorias por minuto ' +
    '(comparadas com o teu topo nessa família) e 20% duração. Leve &lt; 45, moderada 45–59, dura 60–74, máxima ≥ 75. ' +
    'HYROX: o nome ou as notas dizem "Hyrox", ou há corrida mais três estações (sled, ski, wall ball…). ' +
    'Só corrida é Corrida (ritmo e 5 km). O resto é WOD. A FC e as calorias são da sessão inteira, por isso incluem a força quando a houve. ' +
    'RPE = o esforço que marcaste (1–10): quando discorda muito do relógio, a linha avisa.' +
    (hrProfile.maxHr ? '' : ' Preenche a FC máxima em Definições para o índice usar a FC.') + '</p>';

  host.innerHTML = html;
  host.querySelectorAll('.xcard').forEach((c) => {
    if (condCache[c.dataset.x]) c.dataset.chart = '1';
  });
}

function drawXcardChart(card, root) {
  const h = (root || card).querySelector('[data-chart-host]');
  const c = condCache && condCache[card.dataset.x];
  const pts = c && (Array.isArray(c) ? c : c.pts);
  if (!h || !pts) return;
  Chart.line(h, pts, { format: (c && c.format) || ((v) => Math.round(v) + '/100') });
}

function bindCondEvents() {
const openCard = sheetFromCard;  const openPanel = sheetFromPanel;
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-sheet-close]')) { closeSheet(); return; }
    const head = ev.target.closest('.xc-head');
    if (head && !head.closest('#sheet')) { openCard(head.closest('.xcard')); return; }
    const ph = ev.target.closest('.xp-head');
    // Os botões dentro do título (ex.: "Ver tudo ›") continuam a funcionar.
    if (ph && !ev.target.closest('button, a, select, input')) openPanel(ph.closest('.xpanel'));
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && sheetState) { closeSheet(); return; }
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const ph = ev.target.closest && ev.target.closest('.xp-head');
    if (ph && ev.target === ph) { ev.preventDefault(); openPanel(ph.closest('.xpanel')); }
  });
  // Os gestos dentro do painel não chegam ao deslizar entre separadores.
  const sheet = $('#sheet');
  if (sheet) {
    ['touchstart', 'touchmove', 'touchend'].forEach((t) =>
      sheet.addEventListener(t, (ev) => ev.stopPropagation(), { passive: true }));
  }
  bindSheetDrag();
  document.querySelectorAll('#slot-filter .seg').forEach((b) => {
    b.addEventListener('click', () => {
      slotFilter = Number(b.dataset.slot);
      renderEvolution();
    });
  });
  collapsePanels();
}
