/* picker.js — v37: escolher movimentos com pesquisa e por grupos, e contar as
 * repetições ronda a ronda nos WODs "máximo até X".
 *
 * O grupo de cada movimento sai do nome e da categoria: nada muda nos dados.
 * A pesquisa também conhece as abreviaturas do "Colar treino" (t2b, hspu, kb).
 *
 * Carregado depois do wodpaste.js e antes do app.js. */

/* ---------- Grupos ---------- */

const EX_GROUPS = [
  ['squat', 'Agachamentos'], ['hinge', 'Peso morto e remadas'], ['clean', 'Clean e jerk'], ['snatch', 'Snatch'],
  ['press', 'Press'], ['db', 'Halteres e kettlebell'], ['gym', 'Barra fixa e argolas'], ['push', 'Flexões e pino'],
  ['core', 'Core'], ['burpee', 'Burpees'], ['legs', 'Pernas e saltos'], ['load', 'Bolas, trenó e transporte'],
  ['cardio', 'Corrida e máquinas'], ['other', 'Outros']
];

function exGroupOf(e) {
  const n = e.name.toLowerCase();
  const bar = e.category === 'barbell';
  if (/burpee|sprawl/.test(n)) return 'burpee';
  if (e.category === 'dumbbell' || /dumbbell|kettlebell|\bdb\b|\bkb\b/.test(n)) return 'db';
  if (/^(run|row|rowing|ski|echo|assault|air bike|erg|bike)\b|sprint|corrida/.test(n)) return 'cardio';
  if (/ball|sled|carry|sandbag/.test(n)) return 'load';
  if (bar && /snatch/.test(n)) return 'snatch';
  if (bar && /clean|jerk/.test(n)) return 'clean';
  if (bar && /squat|thruster|cluster|lunge/.test(n)) return 'squat';
  if (bar && /deadlift|row|good morning|thrust/.test(n)) return 'hinge';
  if (bar && /press|overhead/.test(n)) return 'press';
  if (/pull-? ?up|muscle|toes to|chest to|rope|ring/.test(n)) return 'gym';
  if (/push-? ?up|hand ?stand|wall walk|dip/.test(n)) return 'push';
  if (/sit-? ?up|v-? ?up|plank|hollow|pallof|leg raise|extension|glute|ghd|mountain|crunch/.test(n)) return 'core';
  if (/box|jump|lunge|squat|double ?under|high knees|step/.test(n)) return 'legs';
  return 'other';
}

/* [{ key, label, items }] sem grupos vazios. */
function exGrouped(list) {
  return EX_GROUPS.map(([key, label]) => ({ key, label, items: list.filter((e) => exGroupOf(e) === key) }))
    .filter((g) => g.items.length);
}

const exFold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let exAliasCache = null;

const EX_SHORT = { kb: 'kettlebell', kbs: 'kettlebell', db: 'dumbbell', dbs: 'dumbbell', halteres: 'dumbbell', corrida: 'run', remo: 'row' };

/* Todas as palavras têm de aparecer no nome, por qualquer ordem. Uma
 * abreviatura conhecida traz também o movimento a que corresponde. Primeiro o
 * nome certo, depois os que mais usas (used), depois os restantes. */
function exSearch(query, used) {
  const q = exFold(query).trim();
  const words = q.split(/[^a-z0-9]+/).filter(Boolean).map((w) => EX_SHORT[w] || w);
  if (!words.length) return exercises.slice();
  exAliasCache = exAliasCache || wpAliases([]);
  const norm = wpNormalize(q).trim();
  const byAlias = new Set();
  exAliasCache.forEach((a) => {
    a.re.lastIndex = 0;
    const m = a.re.exec(norm);
    if (m && m[0].length === norm.length) a.name.split('|').forEach((n) => byAlias.add(wpKey(n.replace(/^[mc]:/, ''))));
  });
  const joined = words.join('');
  const score = (e) => {
    const k = wpKey(e.name);
    if (k === joined || byAlias.has(k)) return 0;
    if (k.startsWith(joined)) return 1;
    if (k.includes(joined)) return 2;
    return words.every((w) => k.includes(w)) ? 3 : null;
  };
  const rank = (e) => { const i = (used || []).indexOf(e); return i < 0 ? 999 : i; };
  return exercises.map((e) => ({ e, s: score(e) })).filter((x) => x.s != null)
    .sort((a, b) => (a.s && b.s ? rank(a.e) - rank(b.e) : 0) || a.s - b.s || a.e.name.localeCompare(b.e.name, 'en')).map((x) => x.e);
}

/* Já existe com este nome ou com esta abreviatura? */
function exKnown(q) {
  const first = exSearch(q)[0];
  const norm = wpNormalize(q).trim();
  return !!first && (wpKey(first.name) === wpKey(q) || exAliasCache.some((a) => {
    a.re.lastIndex = 0;
    const m = a.re.exec(norm);
    return m && m[0].length === norm.length && a.name.split('|').some((n) => wpKey(n.replace(/^[mc]:/, '')) === wpKey(first.name));
  }));
}

/* Os que mais usaste nos últimos 90 dias (uma vez por sessão). */
async function exMostUsed() {
  const [sessions, sets, wods] = await Promise.all([DB.getSessions(), DB.getAllSets(), DB.getAllWods()]);
  const since = addDaysISO(todayISO(), -90);
  const recent = new Set(sessions.filter((s) => s.date >= since).map((s) => s.id));
  const seen = {};
  const add = (sid, ex) => { if (ex && exercisesById[ex] && recent.has(sid)) (seen[ex] = seen[ex] || new Set()).add(sid); };
  sets.forEach((s) => add(s.sessionId, s.exerciseId));
  wods.forEach((w) => (w.movements || []).forEach((m) => add(w.sessionId, m.exerciseId)));
  return Object.keys(seen).sort((a, b) => seen[b].size - seen[a].size).map((id) => exercisesById[id]);
}

/* ---------- Máquinas: calorias ou metros ---------- */

/* "Row Cals" e "Row Meters" são o mesmo movimento contado de outra maneira. */
function machineOf(e) {
  const m = e && String(e.name).match(/^(.+) (cals|meters)$/i);
  return m ? { base: m[1], cal: /cals/i.test(m[2]) } : null;
}

async function machineId(base, cal) {
  const name = base + (cal ? ' Cals' : ' Meters');
  await ensureExercises([[name, 'other', cal ? 'cal' : 'm']]);
  return exerciseIdByName(name);
}

/* Botões cal / m de uma linha do WOD. */
function machineToggle(m, index) {
  const mc = machineOf(exercisesById[m.exerciseId]);
  if (!mc) return null;
  const box = document.createElement('div');
  box.className = 'unit-toggle';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Contar ' + mc.base + ' em');
  [['calorias', true], ['metros', false]].forEach(([label, cal]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(mc.cal === cal));
    b.addEventListener('click', async () => {
      if (mc.cal === cal) return;
      const id = await machineId(mc.base, cal);
      if (!wodMovements.includes(m)) return;   // o editor mudou entretanto
      m.exerciseId = id;
      renderWodMovements();
      const next = document.querySelectorAll('#wod-movements [data-move="' + index + '"] .unit-toggle button')[cal ? 0 : 1];
      if (next) next.focus({ preventScroll: true });
    });
    box.appendChild(b);
  });
  return box;
}

/* ---------- Janela de escolha ---------- */

/* { title, selectedId, multi, onPick(ids) } — por cima de tudo, também do
 * painel que sobe (o formulário dos RM vive dentro dele). */
let pickerState = null;

async function openPicker(o) {
  if (pickerState) return;
  const state = pickerState = { o, picked: [], group: '', used: [], creating: false, back: document.activeElement };
  try { state.used = await exMostUsed(); } catch (e) { /* sem histórico: só os grupos */ }
  const el = state.el = document.createElement('div');
  el.className = 'picker';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', o.title);
  el.innerHTML =
    '<div class="picker-back" data-pk-close></div><div class="picker-panel">' +
      '<div class="picker-head"><h2>' + escapeHtml(o.title) + '</h2>' +
        '<button type="button" class="sheet-x" data-pk-close aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<input type="search" class="picker-q" placeholder="Procurar: squat, t2b, wall ball…" aria-label="Procurar movimento" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
      '<div class="picker-chips"></div><div class="picker-list"></div>' +
      (o.multi ? '<button type="button" class="btn-primary picker-cta" data-pk-done disabled>Escolhe um ou mais</button>' : '') +
    '</div>';
  document.body.appendChild(el);
  document.documentElement.classList.add('picker-lock');
  el.querySelector('.picker-q').addEventListener('input', () => { state.creating = false; renderPicker(); });
  el.addEventListener('click', onPickerClick);
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { ev.stopPropagation(); closePicker(); }
  });
  renderPicker();
  el.querySelector('.picker-panel [data-pk-close]').focus({ preventScroll: true });
}

function closePicker() {
  const st = pickerState;
  if (!st) return;
  pickerState = null;
  if (st.el) st.el.remove();
  document.documentElement.classList.remove('picker-lock');
  if (st.back && st.back.isConnected) st.back.focus({ preventScroll: true });
}

function renderPicker() {
  const st = pickerState;
  const q = st.el.querySelector('.picker-q').value.trim();
  const groups = exGrouped(exercises);
  const chips = st.el.querySelector('.picker-chips');
  chips.hidden = !!q;
  chips.innerHTML = [{ key: '', label: 'Todos' }].concat(groups).map((g) =>
    '<button type="button" data-pk-group="' + g.key + '" aria-pressed="' + (st.group === g.key) + '">' + escapeHtml(g.label) + '</button>').join('');

  const row = (e) => {
    const on = st.o.multi ? st.picked.includes(e.id) : e.id === st.o.selectedId;
    const unit = e.unit && e.unit !== 'reps' ? '<small>' + escapeHtml(UNITS[e.unit] || e.unit) + '</small>' : '';
    return '<button type="button" class="picker-row' + (on ? ' is-on' : '') + '" data-pk-id="' + escapeHtml(e.id) + '" aria-pressed="' + on + '"><span>' +
      escapeHtml(e.name) + '</span>' + (rmFor(e.id) ? '<small>RM ' + kgTxt(rmFor(e.id), 1, 0) + ' kg</small>' : '') + unit + '<i aria-hidden="true"></i></button>';
  };
  // Uma máquina é uma linha só, com a escolha entre calorias e metros.
  const rows = (items) => {
    const seen = new Set();
    return items.map((e) => {
      const mc = machineOf(e);
      if (!mc) return row(e);
      if (seen.has(mc.base)) return '';
      seen.add(mc.base);
      return '<div class="picker-row is-machine"><span>' + escapeHtml(mc.base) + '</span>' + [['calorias', true], ['metros', false]].map(([l, cal]) => {
        const id = exerciseIdByName(mc.base + (cal ? ' Cals' : ' Meters'));
        const on = !!id && (st.o.multi ? st.picked.includes(id) : id === st.o.selectedId);
        return '<button type="button" data-pk-machine="' + escapeHtml(mc.base) + '" data-cal="' + (cal ? 1 : '') + '" aria-pressed="' + on + '">' + l + '</button>';
      }).join('') + '</div>';
    }).join('');
  };
  const section = (label, items) => '<h3>' + escapeHtml(label) + '</h3>' + rows(items);
  let html;
  if (q) {
    const found = exSearch(q, st.used);
    html = rows(found) || '<p class="hint">Nenhum movimento com “' + escapeHtml(q) + '”.</p>';
    if (!exKnown(q)) html += st.creating ? pickerCreateHtml(q)
      : '<button type="button" class="btn-secondary picker-new" data-pk-new>+ Criar “' + escapeHtml(q) + '”</button>';
  } else if (st.group) {
    html = groups.filter((g) => g.key === st.group).map((g) => section(g.label, g.items)).join('');
  } else {
    html = (st.used.length ? section('Os que mais usas', st.used.slice(0, 8)) : '') + groups.map((g) => section(g.label, g.items)).join('') +
      '<p class="hint">Não está cá? Escreve o nome na pesquisa para o criar.</p>';
  }
  st.el.querySelector('.picker-list').innerHTML = html;
  const cta = st.el.querySelector('[data-pk-done]');
  if (cta) {
    const n = st.picked.length;
    cta.disabled = !n;
    cta.textContent = !n ? 'Escolhe um ou mais' : 'Adicionar ' + n + (n === 1 ? ' movimento' : ' movimentos');
  }
}

function pickerCreateHtml(name) {
  const opt = (list) => list.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('');
  return '<div class="picker-create"><b>Criar “' + escapeHtml(name) + '”</b><div>' +
    '<select class="pk-cat" aria-label="Tipo">' + opt([['barbell', 'Barra'], ['dumbbell', 'Halteres / KB'], ['gymnastics', 'Ginástica'], ['other', 'Outro']]) + '</select>' +
    '<select class="pk-unit" aria-label="Conta-se em">' + opt([['reps', 'repetições'], ['cal', 'calorias'], ['m', 'metros'], ['s', 'segundos']]) + '</select>' +
    '<button type="button" class="btn-primary" data-pk-create>Criar</button></div></div>';
}

async function onPickerClick(ev) {
  const st = pickerState;
  const t = ev.target;
  if (!st) return;
  if (t.closest('[data-pk-close]')) return closePicker();
  const g = t.closest('[data-pk-group]');
  if (g) {
    st.group = g.dataset.pkGroup;
    const x = st.el.querySelector('.picker-chips').scrollLeft;
    renderPicker();
    st.el.querySelector('.picker-chips').scrollLeft = x;
    st.el.querySelector('.picker-list').scrollTop = 0;
    return;
  }
  if (t.closest('[data-pk-done]')) {
    const ids = st.picked.slice();
    closePicker();
    return st.o.onPick(ids);
  }
  if (t.closest('[data-pk-new]')) { st.creating = true; return renderPicker(); }
  if (t.closest('[data-pk-create]')) {
    if (st.busy) return;
    st.busy = true;   // dois toques seguidos não criam dois
    const name = st.el.querySelector('.picker-q').value.trim();
    const rec = await DB.addExercise(name, st.el.querySelector('.pk-cat').value, st.el.querySelector('.pk-unit').value);
    exercises = await DB.getExercises();
    indexExercises();
    refreshExercisePickers();
    toast('Movimento criado');
    st.busy = false;
    st.creating = false;
    if (pickerState !== st) return;
    st.el.querySelector('.picker-q').value = '';
    return pickExercise(rec.id);
  }
  const mb = t.closest('[data-pk-machine]');
  if (mb) {
    const id = await machineId(mb.dataset.pkMachine, !!mb.dataset.cal);
    if (pickerState === st) pickExercise(id);
    return;
  }
  const r = t.closest('[data-pk-id]');
  if (r) pickExercise(r.dataset.pkId);
}

function pickExercise(id) {
  const st = pickerState;
  if (!st.o.multi) { closePicker(); return st.o.onPick([id]); }
  const i = st.picked.indexOf(id);
  if (i >= 0) st.picked.splice(i, 1); else st.picked.push(id);
  const top = st.el.querySelector('.picker-list').scrollTop;
  renderPicker();
  st.el.querySelector('.picker-list').scrollTop = top;
}

/* ---------- Repetições ronda a ronda ---------- */

/* Campos que só alguns movimentos têm:
 *   perRound [18, 16…]  feitas em cada ronda     goal 150  soma que faz parar
 *   of 5                rondas previstas          cycle 3, at [0, 2]  minutos do ciclo
 *   each 12             quantidade de uma passagem (qty passa a ser o total) */
function wodMoveExtras(m) {
  const out = {};
  const num = (v) => v != null && Number.isFinite(Number(v)) && Number(v) > 0;
  if (Array.isArray(m.perRound)) {
    out.perRound = m.perRound.slice(0, 200).map((v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)));
    while (out.perRound.length && out.perRound[out.perRound.length - 1] == null) out.perRound.pop();
  }
  ['goal', 'of', 'cycle', 'each'].forEach((k) => { if (num(m[k])) out[k] = Number(m[k]); });
  if (Array.isArray(m.at) && m.at.length) out.at = m.at.map(Number).filter((v) => Number.isInteger(v) && v >= 0);
  return out;
}

/* O mesmo treino para voltar a fazer: sem os resultados da outra vez. */
function wodMoveBlank(m) {
  const x = wodMoveExtras(m);
  if (x.perRound) return Object.assign({}, m, x, { perRound: [], qty: null, scheme: 'máx' });
  if (x.each) return Object.assign({}, m, x, { qty: x.each, everyRound: true, scheme: null });
  return Object.assign({}, m, x);
}

/* Num treino-modelo, "4 × 20\" máx" ou "30\" máx" por ronda: em vez de um
 * total, a app pede quantas fizeste em cada série (podes deixar em branco). */
function wodAskRounds(m, rounds) {
  if (m.qty != null || m.perRound) return m;
  const t = String(m.scheme || '').match(/(?:(\d+) × )?\d+" máx$/);
  const n = t && (t[1] ? Number(t[1]) : m.everyRound !== false ? rounds : null);
  return n > 1 ? Object.assign({}, m, { perRound: [], of: n, everyRound: false, scheme: 'máx' }) : m;
}

const wodRoundsAuto = (moves) => moves.some((m) => m.goal && m.perRound && !m.cycle);
const roundsSum = (m) => m.perRound.reduce((a, v) => a + (v || 0), 0);

function roundsFilled(m) {
  let n = m.perRound.length;
  while (n && m.perRound[n - 1] == null) n--;
  return n;
}

/* Minuto do EMOM em que cai a ronda i (a contar de 0). */
function roundMinute(m, i) {
  if (!m.cycle || !m.at || !m.at.length) return i + 1;
  return Math.floor(i / m.at.length) * m.cycle + m.at[i % m.at.length] + 1;
}

/* Atualiza os totais: o do próprio movimento e, quando há objetivo, quantas
 * vezes se fez cada um dos outros até o atingir. */
function syncRounds(m) {
  const n = roundsFilled(m);
  m.qty = n ? roundsSum(m) : null;
  m.scheme = n ? m.perRound.slice(0, n).map((v) => v || 0).join('-') + (m.goal ? ' · até ' + m.goal : '') : 'máx';
  if (!m.goal) return;
  if (!m.cycle) { $('#f-wod-rounds-planned').value = n || ''; return; }
  const last = n ? roundMinute(m, n - 1) : 0;
  wodMovements.forEach((o, i) => {
    if (o === m || !o.each || !o.at || !o.at.length) return;
    let times = 0;
    for (let t = 0; t < last; t++) if (o.at.includes(t % m.cycle)) times++;
    o.qty = n ? o.each * times : o.each;
    o.everyRound = !n;
    o.scheme = n ? o.each + ' × ' + times : null;
    const box = document.querySelector('#wod-movements [data-move="' + i + '"]');
    if (!box) return;
    box.querySelector('.wod-move-qty').value = o.qty;
    box.querySelector('.round-toggle').setAttribute('aria-pressed', String(o.everyRound));
    const sch = box.querySelector('.wod-move-scheme');
    sch.textContent = o.scheme || '';
    sch.hidden = !o.scheme;
  });
}

/* As caixas das rondas. Aparece uma nova à medida que preenches e param
 * quando a soma chega ao objetivo. Não redesenha: o teclado fica aberto. */
function buildRoundsBox(m, index) {
  const box = document.createElement('div');
  box.className = 'wod-rounds';
  box.innerHTML = '<div class="wr-top"><b></b><label>Parar às <input type="number" inputmode="numeric" min="1" step="1" placeholder="—" aria-label="Total que faz parar"></label></div>' +
    '<div class="wr-bar" hidden><i></i></div><div class="wr-cells"></div><p class="wr-msg" aria-live="polite"></p>';
  const cells = box.querySelector('.wr-cells');
  const goal = box.querySelector('.wr-top input');
  const unit = UNITS[exerciseUnit(m.exerciseId)] || 'reps';
  goal.value = m.goal || '';
  // Uma coluna por minuto da volta, com o que se fez antes do máximo.
  if (m.cycle && m.at && m.at.length > 1 && m.at.length <= 4) {
    cells.style.gridTemplateColumns = 'repeat(' + m.at.length + ', 1fr)';
    cells.insertAdjacentHTML('beforebegin', '<div class="wr-cols" style="grid-template-columns:' + cells.style.gridTemplateColumns + '">' + m.at.map((a) => {
      const before = wodMovements.filter((o) => o !== m && o.at && o.at.includes(a)).map((o) => (o.each ? o.each + ' ' + (exerciseUnit(o.exerciseId) === 'reps' ? '' : UNITS[exerciseUnit(o.exerciseId)] + ' ') : '') + exerciseName(o.exerciseId));
      return '<span>' + (before.length ? 'depois de ' + escapeHtml(before.join(' + ')) : 'minuto ' + (a + 1)) + '</span>';
    }).join('') + '</div>');
  }

  const update = () => {
    const sum = roundsSum(m);
    const done = m.goal && sum >= m.goal;
    const filled = roundsFilled(m);
    // Com minutos diferentes, mostra sempre a volta completa.
    const per = m.cycle && m.at && m.at.length ? m.at.length : 1;
    const want = done ? filled : Math.max(Math.ceil((filled + 1) / per) * per, m.goal ? 0 : m.of || 0);
    while (cells.children.length > want) cells.lastChild.remove();
    while (cells.children.length < want) cells.appendChild(cell(cells.children.length));
    let at = -1, acc = 0;
    if (done) for (let i = 0; i < filled && at < 0; i++) { acc += m.perRound[i] || 0; if (acc >= m.goal) at = i; }
    Array.from(cells.children).forEach((c, i) => c.classList.toggle('is-goal', i === at));
    box.classList.toggle('is-done', !!done);
    box.querySelector('.wr-top b').textContent = sum + (m.goal ? ' / ' + m.goal : '') + ' ' + unit;
    const bar = box.querySelector('.wr-bar');
    bar.hidden = !m.goal;
    if (m.goal) bar.firstChild.style.width = Math.min(100, (sum / m.goal) * 100) + '%';
    const where = m.cycle ? 'no minuto ' : 'na ronda ';
    box.querySelector('.wr-msg').textContent = done
      ? 'Chegaste às ' + m.goal + ' ' + where + roundMinute(m, at) + '.' + (at < filled - 1 ? ' Há rondas preenchidas depois dessa: confirma.' : ' Acabou aqui.')
      : m.goal ? (filled ? 'Faltam ' + (m.goal - sum) + '.' : 'Escreve quantas fizeste em cada ronda.')
      : filled ? 'Média de ' + dec(sum / filled, 1) + ' por ronda.' : 'Escreve quantas fizeste em cada ronda.';
  };

  function cell(i) {
    const l = document.createElement('label');
    const name = (m.cycle ? 'Min ' : 'R') + roundMinute(m, i);
    l.innerHTML = '<span>' + name + '</span><input type="number" inputmode="numeric" min="0" step="1" enterkeyhint="next" aria-label="Quantidade em ' + name + ' do movimento ' + (index + 1) + '">';
    const inp = l.lastChild;
    inp.value = m.perRound[i] != null ? m.perRound[i] : '';
    inp.addEventListener('input', () => {
      while (m.perRound.length < i) m.perRound.push(null);
      m.perRound[i] = numOrNull(inp.value);
      syncRounds(m);
      update();
    });
    inp.addEventListener('keydown', (ev) => {
      const next = l.nextElementSibling;
      if (ev.key === 'Enter' && next) { ev.preventDefault(); next.lastChild.focus(); }
    });
    return l;
  }

  goal.addEventListener('input', () => {
    m.goal = numOrNull(goal.value) > 0 ? Number(goal.value) : null;
    syncRounds(m);
    update();
  });
  update();
  return box;
}
