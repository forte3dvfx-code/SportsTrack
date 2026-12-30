/* app.js — interface e lógica de ecrã.
 * Toda a persistência passa pelo objecto DB definido em db.js.
 * Os gráficos passam pelo objecto Chart definido em chart.js. */

const APP_VERSION = 'v38';

/* A unidade de cada movimento é o que permite somar e comparar entre WODs.
 * Sem ela, "400" tanto são metros de corrida como repetições. */
const UNITS = { reps: 'reps', cal: 'cal', m: 'm', s: 's' };

function exerciseUnit(id) {
  const e = exercisesById[id];
  return (e && e.unit) ? e.unit : 'reps';
}

/* Total de um movimento num WOD, já com as rondas aplicadas. */
function movementTotal(w, m) {
  if (m.qty == null) return null;
  // Num AMRAP contam as rondas feitas, mais a parte da ronda a meio que coube
  // a este movimento (as reps extra gastam-se pela ordem do treino).
  if (w.format === 'amrap' && m.everyRound !== false && w.rounds != null) {
    let left = w.extraReps || 0, extra = 0;
    for (const o of w.movements || []) {
      if (o.qty == null || o.everyRound === false || exerciseUnit(o.exerciseId) === 'm') continue;
      const part = Math.min(left, o.qty);
      if (o === m) { extra = part; break; }
      left -= part;
    }
    return m.qty * w.rounds + extra;
  }
  const rounds = (m.everyRound && w.roundsPlanned) ? w.roundsPlanned : 1;
  return m.qty * rounds;
}

const MONTHS_PT = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

const MEASURE_LABELS = {
  waist: 'Cintura', hip: 'Anca', chest: 'Peito',
  armR: 'Braço direito', thighR: 'Coxa direita', neck: 'Pescoço'
};

/* A faixa deixou de ser uma etiqueta escolhida e passou a sair da
 * percentagem do PR a que trabalhaste. Marcas 78% e a app sabe que foi
 * trabalho de base; marcas 96% e sabe que foi tentativa de máximo. */
function bandFromPct(pct) {
  if (pct == null || !isFinite(pct)) return null;
  if (pct >= 95) return 'teste';
  if (pct >= 83) return 'pesado';
  if (pct >= 65) return 'moderado';
  return 'leve';
}

const BAND_RANGES = {
  leve: '< 65%', moderado: '65–82%', pesado: '83–94%', teste: '≥ 95%', '': '—'
};

const INTENTS = {
  leve:      { label: 'Leve',      color: '#8B93A7' },
  moderado:  { label: 'Moderado',  color: '#FFA552' },
  pesado:    { label: 'Pesado',    color: '#FF4D6A' },
  teste:     { label: 'Teste PR',  color: 'var(--ink)' },
  '':        { label: 'Sem referência', color: '#63656E' }
};

const INTENT_ORDER = ['leve', 'moderado', 'pesado', 'teste', ''];

let exercises = [];          // catálogo carregado uma vez
let exercisesById = {};      // atalho id -> registo
let wodNamesSeen = [];       // alimenta o autocompletar de nomes de WOD

let wodScaling = 'rx';       // 'rxplus' | 'rx' | 'scaled'
let wodMovements = [];       // [{ exerciseId, reps, weightKg }] do WOD em edição
let editor = null;           // estado do editor de sessão
let bodyEditor = null;       // estado do editor de medição

const $ = (sel) => document.querySelector(sel);

/* ---------- Arranque ---------- */

async function init() {
  await DB.openDB();
  await loadTheme();
  exercises = await DB.seedExercisesIfEmpty();
  indexExercises();
  await loadPrs();
  refreshExercisePickers();
  weeklyTarget = Number(await DB.getSetting('weeklyTarget', 5));
  weeklyTarget2 = Number(await DB.getSetting('weeklyTarget2', 6));
  await ensureDefaultPresets();
  await ensureLiftVariants();
  bindEvents();
  await renderSessionList();
  await loadDiet();
  await renderBodyList();
  await renderDietGrid();
  await refreshBackupState();
  registerServiceWorker();
  await switchTab('evolucao');   // a app abre na leitura, não no registo
  maybeAutoBackup();            // não bloqueia o arranque: corre em segundo plano
  askPersistentStorage();       // pede ao Android para não apagar os dados
  if (!(await takeSharedText()) && !(await takeBridgeActivity())) maybeWeekSummary();   // ao domingo à noite (ou depois), o resumo da semana
}

function indexExercises() {
  exercisesById = {};
  exercises.forEach((e) => { exercisesById[e.id] = e; });
}

/* ---------- Separadores ---------- */

async function switchTab(target) {
  document.querySelectorAll('#app > .view').forEach((v) => {
    v.hidden = v.dataset.view !== target;
  });
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.target === target);
  });
  $('#tabbar').hidden = false;
  window.scrollTo(0, 0);

  // Estes dois ecrãs recalculam à entrada em vez de manterem estado em memória:
  // é pouca conta e evita ficarem desactualizados depois de gravar noutro sítio.
  if (target === 'evolucao') await renderEvolution();
  if (target === 'definicoes') await renderSettings();
  if (target === 'nutricao') await renderNutri();
}

/* ---------- Deslizar entre separadores ---------- */

// Arrastar o dedo na horizontal muda de separador, pela ordem da barra.
// Só nos ecrãs principais (a barra visível): no editor um gesto acidental
// deitaria fora o que está a ser escrito. Sliders e zonas que deslizam
// sozinhas na horizontal (chips, tabelas largas) ficam com o gesto.
const SWIPE_MIN = 60;        // px de arrasto para contar
const SWIPE_FLICK = 0.45;    // px/ms: um toque rápido chega mesmo curto

function tabOrder() {
  return Array.from(document.querySelectorAll('.tab')).map((t) => t.dataset.target);
}

function currentTab() {
  const v = document.querySelector('#app > .view:not([hidden])');
  return v ? v.dataset.view : null;
}

function swipeBlocked(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.matches('input, textarea, select, [contenteditable], .no-swipe')) return true;
    if (n.scrollWidth > n.clientWidth + 2) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

function bindSwipe() {
  let start = null;   // {x, y, t, view}
  let dragging = false;

  const reset = (view) => {
    if (!view) return;
    view.style.transition = '';
    view.style.transform = '';
    view.style.opacity = '';
  };

  document.addEventListener('touchstart', (e) => {
    start = null; dragging = false;
    if (e.touches.length !== 1 || $('#tabbar').hidden) return;
    if (document.querySelector('dialog[open], .modal:not([hidden])')) return;
    if (swipeBlocked(e.target)) return;
    const view = document.querySelector('#app > .view:not([hidden])');
    if (!view) return;
    const p = e.touches[0];
    // a borda esquerda é do Android (gesto de voltar)
    if (p.clientX < 24 || p.clientX > window.innerWidth - 24) return;
    start = { x: p.clientX, y: p.clientY, t: Date.now(), view };
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!start) return;
    const p = e.touches[0];
    const dx = p.clientX - start.x;
    const dy = p.clientY - start.y;
    if (!dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }  // é scroll
      if (Math.abs(dx) < 12) return;
      dragging = true;
    }
    const order = tabOrder();
    const i = order.indexOf(currentTab());
    const edge = (dx > 0 && i === 0) || (dx < 0 && i === order.length - 1);
    const shift = edge ? dx * 0.25 : dx * 0.6;   // nas pontas resiste
    start.view.style.transition = 'none';
    start.view.style.transform = `translateX(${shift}px)`;
    start.view.style.opacity = String(1 - Math.min(Math.abs(shift) / window.innerWidth, 0.5));
  }, { passive: true });

  const end = async (e) => {
    if (!start) return;
    const s = start; start = null;
    if (!dragging) return;
    dragging = false;
    const p = e.changedTouches[0];
    const dx = p.clientX - s.x;
    const speed = Math.abs(dx) / Math.max(Date.now() - s.t, 1);
    const order = tabOrder();
    const i = order.indexOf(currentTab());
    const next = i + (dx < 0 ? 1 : -1);
    const go = (Math.abs(dx) > SWIPE_MIN || speed > SWIPE_FLICK) && next >= 0 && next < order.length;

    if (!go) {
      s.view.style.transition = 'transform .2s ease, opacity .2s ease';
      s.view.style.transform = '';
      s.view.style.opacity = '';
      setTimeout(() => reset(s.view), 220);
      return;
    }
    reset(s.view);
    await switchTab(order[next]);
    const view = document.querySelector('#app > .view:not([hidden])');
    if (view) {
      view.classList.remove('slide-from-left', 'slide-from-right');
      void view.offsetWidth;   // reinicia a animação
      view.classList.add(dx < 0 ? 'slide-from-right' : 'slide-from-left');
      setTimeout(() => view.classList.remove('slide-from-left', 'slide-from-right'), 260);
    }
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', () => {
    if (start) reset(start.view);
    start = null; dragging = false;
  }, { passive: true });
}

/* ---------- Lista de sessões ---------- */

async function renderSessionList() {
  const sessions = await DB.getSessions();
  const list = $('#session-list');
  list.innerHTML = '';

  $('#empty-sessions').hidden = sessions.length > 0;

  const details = await Promise.all(sessions.map(async (s) => ({
    session: s,
    sets: await DB.getSetsBySession(s.id),
    wods: await DB.getWodsBySession(s.id)
  })));

  const names = new Set();
  details.forEach((d) => d.wods.forEach((w) => { if (w.name) names.add(w.name); }));
  wodNamesSeen = Array.from(names).sort();

  details.forEach((d) => list.appendChild(buildCard(d)));
  trainingDates = new Set(sessions.map((s) => s.date));
  if (dietMonth) renderDietGrid();
  renderWeekStrip(sessions);
  await renderPasteButton();      // "Colar treino" (wodpaste.js)
  renderQuickRepeat(details);   // "Repetir o último Treino 1 / 2" (progress.js)
}

function buildCard({ session, sets, wods }) {
  const card = document.createElement('button');
  card.className = 'card';
  card.type = 'button';
  card.addEventListener('click', () => openEditor(session.id));

  const rail = buildRail(session.date);
  const slotTag = document.createElement('span');
  slotTag.className = 'slot-tag slot-' + sessionSlot(session);
  slotTag.textContent = 'T' + sessionSlot(session);
  slotTag.title = SLOT_LABELS[sessionSlot(session)];
  rail.appendChild(slotTag);
  card.appendChild(rail);

  const main = document.createElement('div');
  main.className = 'card-main';

  const metrics = [];
  if (session.durationMin) metrics.push(session.durationMin + ' min');
  if (session.calories) metrics.push(session.calories + ' kcal');
  if (session.avgHr) metrics.push(session.avgHr + ' bpm');
  if (session.rpe) metrics.push('RPE ' + session.rpe);
  if (metrics.length) {
    const el = document.createElement('div');
    el.className = 'card-metrics';
    metrics.forEach((t) => {
      const span = document.createElement('span');
      span.textContent = t;
      el.appendChild(span);
    });
    main.appendChild(el);
  }

  const working = sets.filter((s) => !s.warmup);
  const best = {};
  working.forEach((s) => {
    const current = best[s.exerciseId];
    if (!current) { best[s.exerciseId] = s; return; }
    // Sem carga, a melhor série é a de mais repetições; com carga, a mais pesada.
    const better = (s.weightKg > 0 || current.weightKg > 0)
      ? s.weightKg > current.weightKg
      : s.reps > current.reps;
    if (better) best[s.exerciseId] = s;
  });
  const bestList = Object.keys(best);

  if (bestList.length) {
    const el = document.createElement('div');
    el.className = 'card-lifts';
    bestList.slice(0, 3).forEach((exId) => {
      const s = best[exId];
      const p = pctOfRm(exId, s.weightKg);
      const detail = s.weightKg > 0
        ? '<b>' + s.weightKg + '</b> × ' + s.reps + (p != null ? ' <span class="card-pct">' + Math.round(p) + '%</span>' : '')
        : '<b>' + s.reps + '</b> reps';
      const line = document.createElement('div');
      line.innerHTML = escapeHtml(exerciseName(exId)) + '  ' + detail;
      el.appendChild(line);
    });
    if (bestList.length > 3) {
      const more = document.createElement('div');
      more.textContent = '+ ' + (bestList.length - 3) + ' movimentos';
      more.style.color = 'var(--ink-faint)';
      el.appendChild(more);
    }
    main.appendChild(el);
  }

  if (wods.length && (wods[0].name || wods[0].description ||
      (wods[0].movements && wods[0].movements.length))) {
    const w = wods[0];
    const el = document.createElement('div');
    el.className = 'card-wod';
    el.innerHTML = '<strong>' + escapeHtml(w.name || 'WOD') + '</strong>' +
      (wodResult(w) ? ' · ' + escapeHtml(wodResult(w)) : '') +
      ' · ' + scalingLabel(w);
    main.appendChild(el);

    const moves = movementsText(w);
    if (moves) {
      const sub = document.createElement('div');
      sub.className = 'card-wod-moves';
      sub.textContent = moves;
      main.appendChild(sub);
    }
  }

  const volume = working.reduce((sum, s) => sum + (s.reps * s.weightKg), 0);
  if (volume > 0) {
    const el = document.createElement('div');
    el.className = 'card-volume';
    el.textContent = 'Volume ' + Math.round(volume).toLocaleString('pt-PT') + ' kg';
    main.appendChild(el);
  }

  card.appendChild(main);
  return card;
}

function buildRail(dateISO) {
  const [y, m, day] = dateISO.split('-');
  const rail = document.createElement('div');
  rail.className = 'card-rail';
  rail.innerHTML =
    '<div class="card-day">' + day + '</div>' +
    '<span class="card-month">' + MONTHS_PT[Number(m) - 1] + ' ' + y.slice(2) + '</span>';
  return rail;
}

/* Nome tal como está gravado ("Row Cals"). */
function exerciseRawName(id) {
  return exercisesById[id] ? exercisesById[id].name : 'Movimento removido';
}

/* Nome para mostrar: numa máquina a unidade já aparece ao lado, por isso
 * "Row Cals" e "Row Meters" leem-se "Row". */
function exerciseName(id) {
  const mc = machineOf(exercisesById[id]);
  return mc ? mc.base : exerciseRawName(id);
}

const SCALING_LABELS = { rxplus: 'Rx+', rx: 'Rx', scaled: 'Scaled' };

function scalingLabel(w) {
  return SCALING_LABELS[w.scaling] || 'Scaled';
}

function wodResult(w) {
  if (w.format === 'amrap' && w.rounds != null) {
    return w.rounds + (w.extraReps ? '+' + w.extraReps : '') + ' rondas';
  }
  if (w.format === 'emom' && w.timeSec == null && w.capMin) {
    return w.capMin + ' min' + (w.roundsPlanned ? ' · ' + w.roundsPlanned + ' rondas' : '');
  }
  if (w.finished === false) {
    const cap = w.capMin != null ? 'CAP ' + w.capMin + ':00' : 'CAP';
    return cap + (w.repsDone != null ? ' · ' + w.repsDone + ' reps' : '');
  }
  if (w.timeSec != null) {
    const min = Math.floor(w.timeSec / 60);
    const sec = w.timeSec % 60;
    return min + ':' + String(sec).padStart(2, '0');
  }
  return '';
}

/* ---------- Editor de sessão ---------- */

async function openEditor(sessionId) {
  let session = null;
  let sets = [];
  let wods = [];

  if (sessionId) {
    session = await DB.getSession(sessionId);
    sets = await DB.getSetsBySession(sessionId);
    wods = await DB.getWodsBySession(sessionId);
  }

  editor = {
    id: session ? session.id : DB.uid(),
    existing: !!session,
    wodCapped: !!(wods[0] && wods[0].finished === false),
    groups: groupSets(sets)
  };

  $('#editor-title').textContent = session ? 'Editar sessão' : 'Nova sessão';
  $('#btn-delete').hidden = !session;

  $('#f-date').value = session ? session.date : todayISO();
  // Treino 1 (CrossFit) ou Treino 2; numa sessão nova, adivinha pelo dia e hora.
  setEditorSlot(session ? sessionSlot(session) : await guessSlot(todayISO()));
  fillPresetSelect($('#f-date').value);
  $('#f-duration').value = session && session.durationMin != null ? session.durationMin : '';
  $('#f-calories').value = session && session.calories != null ? session.calories : '';
  $('#f-avghr').value = session && session.avgHr != null ? session.avgHr : '';
  setEditorRpe(session && session.rpe ? session.rpe : null);
  editor.externalId = session ? session.externalId || null : null;
  editor.source = session ? session.source || 'manual' : 'manual';
  editor.maxHr = session ? session.maxHr || null : null;
  editor.hrBins = session ? session.hrBins || null : null;
  renderEditorHr();
  $('#f-notes').value = session ? (session.notes || '') : '';

  const w = wods[0] || null;
  $('#f-wod-name').value = w ? (w.name || '') : '';
  $('#f-wod-format').value = w ? w.format : 'forTime';
  setWodScaling(w ? (w.scaling || 'rx') : 'rx');
  $('#f-wod-min').value = w && w.timeSec != null ? Math.floor(w.timeSec / 60) : '';
  $('#f-wod-sec').value = w && w.timeSec != null ? w.timeSec % 60 : '';
  // Nos WODs antigos marcados como "bateu no cap" o tempo gravado já era o
  // do limite, por isso o cálculo devolve o mesmo resultado sem conversão.
  $('#f-wod-rounds').value = w && w.rounds != null ? w.rounds : '';
  $('#f-wod-extra').value = w && w.extraReps != null ? w.extraReps : '';
  $('#f-wod-cap').value = w && w.capMin != null ? w.capMin : '';
  $('#f-wod-rounds-planned').value = w && w.roundsPlanned != null ? w.roundsPlanned : '';
  $('#f-wod-repsdone').value = w && w.repsDone != null ? w.repsDone : '';
  $('#f-wod-desc').value = w ? (w.description || '') : '';

  // WODs gravados antes de haver movimentos tinham uma carga única.
  // Essa carga é recuperada como primeiro movimento sem nome definido,
  // para não se perder ao reabrir a sessão.
  wodMovements = (w && Array.isArray(w.movements))
    ? w.movements.map((m) => ({
        exerciseId: m.exerciseId,
        // Movimentos gravados antes das unidades tinham reps em texto.
        qty: m.qty != null ? m.qty : (m.reps != null && m.reps !== '' && isFinite(Number(m.reps))
              ? Number(m.reps) : null),
        weightKg: m.weightKg != null ? m.weightKg : null,
        everyRound: m.everyRound !== false,
        scheme: m.scheme || (m.qty == null && m.reps && !isFinite(Number(m.reps)) ? m.reps : null),
        ...wodMoveExtras(m)
      }))
    : [];
  if (w && !wodMovements.length && w.weightKg != null) {
    wodMovements.push({ exerciseId: null, qty: null, weightKg: w.weightKg,
      everyRound: true, scheme: null });
  }
  renderWodMovements();



  refreshWodFields();
  fillWodNames();
  renderGroups();
  showOnly('#view-editor');
}

function showOnly(selector) {
  document.querySelectorAll('#app > .view').forEach((v) => { v.hidden = true; });
  $(selector).hidden = false;
  $('#tabbar').hidden = true;
  window.scrollTo(0, 0);
}

function groupSets(sets) {
  const groups = [];
  const byExercise = {};
  sets.forEach((s) => {
    if (!byExercise[s.exerciseId]) {
      byExercise[s.exerciseId] = {
        exerciseId: s.exerciseId,
        pctPr: s.pctPr != null ? s.pctPr : null,
        sets: []
      };
      groups.push(byExercise[s.exerciseId]);
    }
    byExercise[s.exerciseId].sets.push({
      reps: s.reps,
      weightKg: s.weightKg,
      warmup: !!s.warmup,
      isMax: !!s.isMax,
      scheme: s.scheme || null,   // "1.1.1 + 1 Jerk"
      cx: s.cx || null            // séries do mesmo complexo, em movimentos diferentes
    });
  });
  return groups;
}

function fillWodNames() {
  const dl = $('#wod-names');
  dl.innerHTML = '';
  wodNamesSeen.forEach((n) => {
    const opt = document.createElement('option');
    opt.value = n;
    dl.appendChild(opt);
  });
}

function setWodScaling(value) {
  wodScaling = value;
  document.querySelectorAll('#wod-scaling .seg').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.scaling === value);
  });
}

/* O que se pede depende do formato:
 *   For time          o tempo; com time cap, "acabei" ou "bati no cap" (e as reps)
 *   AMRAP             rondas completas e reps a mais, nunca um tempo
 *   EMOM              duração e rondas; não há tempo a bater */
function computeWodOutcome() {
  const format = $('#f-wod-format').value;
  const capMin = numOrNull($('#f-wod-cap').value);
  const min = numOrNull($('#f-wod-min').value);
  const sec = numOrNull($('#f-wod-sec').value);
  const typed = (min != null || sec != null) ? ((min || 0) * 60 + (sec || 0)) : null;
  const timed = format === 'forTime' || format === 'other';
  const capped = timed && capMin > 0 && !!editor.wodCapped;
  return { capMin, capped, timed, timeSec: format === 'amrap' ? null : capped ? capMin * 60 : typed };
}

/* Num EMOM, as rondas saem da duração e do número de exercícios (um por
 * minuto): 20 minutos com 4 dão 5. Só preenche o que não escreveste. */
function syncEmomRounds() {
  if (!editor || editor.existing || $('#f-wod-format').value !== 'emom' || wodMovements.some((m) => m.goal)) return;
  const field = $('#f-wod-rounds-planned');
  if (field.value && Number(field.value) !== editor.emomAuto) return;
  const cap = numOrNull($('#f-wod-cap').value);
  const n = wodMovements.length;
  const k = editor.emomK ? Math.max(1, editor.emomK + n - editor.emomN) : n;
  editor.emomAuto = cap && k && cap % k === 0 ? cap / k : null;
  field.value = editor.emomAuto || '';
}

/* Linha de leitura por baixo dos campos: diz o que a app percebeu. */
function wodOutcomeText(format, o) {
  if (format === 'emom') {
    const r = numOrNull($('#f-wod-rounds-planned').value);
    if (!o.capMin || wodMovements.some((m) => m.goal)) return '';
    if (!r) return wodMovements.length ? 'Escreve quantas rondas fazes em ' + o.capMin + ' minutos.' : '';
    const per = o.capMin / r;
    return per === 1 ? r + ' rondas de 1 minuto: tudo no mesmo minuto.'
      : Number.isInteger(per) ? r + ' rondas de ' + per + ' minutos.' : r + ' rondas não dão certo com ' + o.capMin + ' minutos: confirma.';
  }
  if (format === 'amrap') {
    const rounds = numOrNull($('#f-wod-rounds').value), extra = numOrNull($('#f-wod-extra').value) || 0;
    const each = wodMovements.filter((m) => m.everyRound !== false);
    const units = each.map((m) => exerciseUnit(m.exerciseId));
    // Só há uma soma com sentido se tudo se contar em reps ou calorias.
    if (!each.length || each.some((m) => m.qty == null) || units.some((u) => u === 'm' || u === 's')) return '';
    const one = each.reduce((a, m) => a + m.qty, 0);
    if (rounds == null) return 'Uma ronda são ' + one + ' reps.';
    if (one && extra >= one) return extra + ' reps a mais já dão outra ronda (uma ronda são ' + one + ').';
    return 'Total: ' + (rounds * one + extra).toLocaleString('pt-PT') + ' reps.';
  }
  if (!o.capMin) return '';
  if (o.capped) return 'Não acabaste dentro do cap de ' + o.capMin + ' min. Conta as reps que fizeste.';
  if (o.timeSec == null) return '';
  return o.timeSec < o.capMin * 60 ? 'Acabaste com ' + fmtTime(o.capMin * 60 - o.timeSec) + ' de sobra.' : 'Esse tempo já chega ao cap: escolhe "Bati no cap".';
}

const WOD_CAP_LABEL = {
  forTime: 'Time cap <em>min, só se houver</em>', other: 'Time cap <em>min, só se houver</em>',
  amrap: 'Duração do AMRAP <em>min</em>', emom: 'Duração do EMOM <em>min</em>'
};

function refreshWodFields() {
  if (!editor) return;
  const format = $('#f-wod-format').value;
  syncEmomRounds();
  const o = computeWodOutcome();
  const hasTime = $('#f-wod-min').value !== '' || $('#f-wod-sec').value !== '';

  $('#wod-cap-label').innerHTML = WOD_CAP_LABEL[format] || WOD_CAP_LABEL.other;
  $('#wod-round-fields').hidden = format !== 'amrap';
  $('#wod-finish').hidden = !(o.timed && o.capMin > 0);
  document.querySelectorAll('#wod-finish .seg').forEach((b) => {
    const on = (b.dataset.capped === '1') === o.capped;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  // Um EMOM antigo pode ter um tempo gravado: nesse caso mostra-se.
  $('#wod-time-fields').hidden = format === 'amrap' || o.capped || (format === 'emom' && !hasTime);
  $('#wod-reps-field').hidden = !o.capped;
  // Num AMRAP as rondas são o resultado, não a prescrição.
  $('#wod-rounds-planned-field').hidden = format === 'amrap';
  refreshWodNote();
}

function refreshWodNote() {
  const o = computeWodOutcome();
  const note = $('#wod-outcome-note');
  note.textContent = wodOutcomeText($('#f-wod-format').value, o);
  note.hidden = !note.textContent;
  note.className = 'outcome-note ' + (o.capped ? 'is-capped' : 'is-done');
}

/* Ao sair do campo do tempo: quem chega ao cap não acabou. */
function checkWodCap() {
  const o = computeWodOutcome();
  if (o.timed && o.capMin > 0 && o.timeSec != null && o.timeSec >= o.capMin * 60) editor.wodCapped = true;
  refreshWodFields();
}

function setWodCapped(on) {
  editor.wodCapped = on;
  const o = computeWodOutcome();
  // De volta a "Acabei", um tempo igual ou acima do cap não pode ficar.
  if (!on && o.timeSec != null && o.timeSec >= o.capMin * 60) { $('#f-wod-min').value = ''; $('#f-wod-sec').value = ''; }
  refreshWodFields();
}

function renderGroups() {
  const host = $('#groups');
  host.innerHTML = '';

  editor.groups.forEach((group, gi) => {
    const el = document.createElement('div');
    el.className = 'group';

    const head = document.createElement('div');
    head.className = 'group-head';
    const name = document.createElement('span');
    name.className = 'group-name';
    name.textContent = exerciseName(group.exerciseId);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'group-remove';
    remove.textContent = 'remover';
    remove.addEventListener('click', () => {
      editor.groups.splice(gi, 1);
      renderGroups();
    });
    head.appendChild(name);
    head.appendChild(remove);
    el.appendChild(head);

    // Percentagem do PR a que este movimento foi trabalhado. Em branco,
    // a app calcula pela carga contra o teu melhor registo — mas o valor
    // que escreveres ganha sempre, porque só tu sabes o plano do dia.
    const pctRow = document.createElement('div');
    pctRow.className = 'pct-row';
    const pctLabel = document.createElement('span');
    pctLabel.className = 'pct-label';
    pctLabel.textContent = '% do PR';
    const pctInput = document.createElement('input');
    pctInput.type = 'number';
    pctInput.inputMode = 'numeric';
    pctInput.min = '0';
    pctInput.max = '150';
    pctInput.step = '1';
    pctInput.placeholder = 'auto';
    pctInput.value = group.pctPr != null ? group.pctPr : '';
    pctInput.setAttribute('aria-label', 'Percentagem do PR para ' + exerciseName(group.exerciseId));
    // Com RM registado, a % de cada série calcula-se sozinha; o campo fica
    // só para quando o plano do dia é dado noutra base.
    const rmHere = rmFor(group.exerciseId);
    const hintFor = () => group.pctPr != null || !rmHere
      ? bandHintFor(group.pctPr)
      : 'RM ' + rmHere + ' kg · % por série';
    pctInput.addEventListener('input', () => {
      group.pctPr = numOrNull(pctInput.value);
      pctHint.textContent = hintFor();
    });
    const pctHint = document.createElement('span');
    pctHint.className = 'pct-hint';
    pctHint.textContent = hintFor();

    pctRow.appendChild(pctLabel);
    pctRow.appendChild(pctInput);
    pctRow.appendChild(pctHint);
    el.appendChild(pctRow);
    if (group.range) {   // "75% = 75 kg · 80% = 80 kg", quando o treino colado traz um intervalo
      const r = document.createElement('p');
      r.className = 'group-range';
      r.textContent = group.range;
      el.appendChild(r);
    }

    group.sets.forEach((set, si) => el.appendChild(buildSetRow(group, gi, set, si)));

    const actions = document.createElement('div');
    actions.className = 'group-actions';

    const addSet = document.createElement('button');
    addSet.type = 'button';
    addSet.className = 'btn-secondary';
    addSet.textContent = '+ Série';
    addSet.addEventListener('click', () => {
      group.sets.push({ reps: null, weightKg: null, warmup: false });
      renderGroups();
    });

    const repeat = document.createElement('button');
    repeat.type = 'button';
    repeat.className = 'btn-secondary';
    repeat.textContent = 'Repetir última';
    repeat.addEventListener('click', () => {
      const last = group.sets[group.sets.length - 1];
      if (last && last.cx) {   // um complexo repete-se inteiro
        const cx = DB.uid();
        editor.groups.forEach((g) => {
          const s = g.sets.find((x) => x.cx === last.cx);
          if (s) g.sets.push(Object.assign({}, s, { cx, isMax: false }));
        });
        return renderGroups();
      }
      group.sets.push(last
        ? { reps: last.reps, weightKg: last.weightKg, warmup: last.warmup, scheme: last.scheme || null }
        : { reps: null, weightKg: null, warmup: false });
      renderGroups();
    });

    actions.appendChild(addSet);
    actions.appendChild(repeat);
    el.appendChild(actions);
    host.appendChild(el);
  });
}

/* Movimentos do WOD: o mesmo banco de exercícios da força. O nome de cada
 * linha é um botão que abre a escolha (picker.js), para se poder trocar o
 * movimento sem apagar a linha. */
function renderWodMovements() {
  const host = $('#wod-movements');
  host.innerHTML = '';

  wodMovements.forEach((m, i) => {
    const block = document.createElement('div');
    block.className = 'wod-move';
    block.dataset.move = i;

    // Linha de cima: o movimento e o botão de remover.
    const top = document.createElement('div');
    top.className = 'wod-move-top';

    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'wod-move-name pick-btn';
    name.textContent = m.exerciseId ? exerciseName(m.exerciseId) : 'Escolher movimento';
    name.setAttribute('aria-label', 'Movimento ' + (i + 1) + ': ' + name.textContent + '. Trocar');
    name.addEventListener('click', () => openPicker({
      title: 'Trocar movimento', selectedId: m.exerciseId,
      onPick: ([id]) => { m.exerciseId = id; renderWodMovements(); }   // a unidade muda com o movimento
    }));

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'set-remove';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Remover movimento ' + (i + 1));
    del.addEventListener('click', () => {
      wodMovements.splice(i, 1);
      renderWodMovements();
    });

    top.appendChild(name);
    top.appendChild(del);
    // Minuto do EMOM a que pertence, quando os minutos são diferentes.
    const cycle = (wodMovements.find((x) => x.cycle) || {}).cycle;
    if (cycle && m.at && m.at.length) {
      const tag = document.createElement('p');
      tag.className = 'wod-min-tag';
      tag.textContent = m.at.length === cycle ? 'Em todos os minutos' : m.at.map((a) => 'Minuto ' + (a + 1)).join(' e ') + ' de cada ' + cycle;
      block.appendChild(tag);
    }
    block.appendChild(top);

    // Linha de baixo: quantidade na unidade do movimento, carga, e se
    // repete em cada ronda.
    const bottom = document.createElement('div');
    bottom.className = 'wod-move-bottom';

    const qty = document.createElement('input');
    qty.type = 'number';
    qty.className = 'wod-move-qty';
    qty.inputMode = 'decimal';
    qty.min = '0';
    qty.step = 'any';
    qty.placeholder = 'máx';
    qty.value = m.qty != null ? m.qty : '';
    qty.setAttribute('aria-label', 'Quantidade do movimento ' + (i + 1));
    qty.addEventListener('input', () => {
      m.qty = numOrNull(qty.value);
      refreshWodNote();
      delete m.each;   // escrito à mão: deixa de seguir as rondas
      perRound.hidden = m.qty != null;
    });

    // Máximo em cada ronda: caixas por ronda em vez de um número só.
    const perRound = document.createElement('button');
    perRound.type = 'button';
    perRound.className = 'link-btn wod-per-round';
    perRound.textContent = m.perRound ? 'Escrever só o total' : 'Foi ao máximo? Contar ronda a ronda';
    perRound.hidden = !m.perRound && m.qty != null;
    perRound.addEventListener('click', () => {
      if (m.perRound) {
        if (roundsFilled(m) && !confirm('Apagar as rondas e ficar só com o total?')) return;
        ['perRound', 'goal', 'of', 'cycle', 'at'].forEach((k) => delete m[k]);
        m.scheme = null;
      } else {
        m.perRound = [];
        m.of = numOrNull($('#f-wod-rounds-planned').value) || undefined;
        m.everyRound = false;
        m.scheme = 'máx';
      }
      renderWodMovements();
    });

    const unit = document.createElement('span');
    unit.className = 'wod-move-unit';
    unit.textContent = UNITS[exerciseUnit(m.exerciseId)] || 'reps';

    const kg = document.createElement('input');
    kg.type = 'number';
    kg.className = 'wod-move-kg';
    kg.inputMode = 'decimal';
    kg.min = '0';
    kg.step = '0.5';
    kg.placeholder = 'kg';
    kg.value = m.weightKg != null ? m.weightKg : '';
    kg.setAttribute('aria-label', 'Carga do movimento ' + (i + 1));
    kg.addEventListener('input', () => { m.weightKg = numOrNull(kg.value); });

    // Um buy-in ou um acessório não se multiplica pelas rondas.
    const every = document.createElement('button');
    every.type = 'button';
    every.className = 'round-toggle';
    every.textContent = '/ronda';
    every.title = 'Repete em cada ronda. Desliga para buy-in, acessório ou total já somado.';
    every.setAttribute('aria-pressed', String(m.everyRound !== false));
    every.addEventListener('click', () => {
      m.everyRound = !(m.everyRound !== false);
      every.setAttribute('aria-pressed', String(m.everyRound));
    });

    const machine = machineToggle(m, i);
    if (machine && m.weightKg == null) {   // numa máquina não há carga: escolhe-se a unidade
      bottom.classList.add('is-machine');
      kg.hidden = unit.hidden = true;
      bottom.appendChild(machine);
    }
    if (m.perRound) {
      bottom.classList.add('is-rounds');
      bottom.appendChild(kg);
      block.appendChild(buildRoundsBox(m, i));
    } else {
      bottom.insertBefore(qty, bottom.firstChild);
      bottom.appendChild(unit);
      bottom.appendChild(kg);
      bottom.appendChild(every);
    }
    block.appendChild(bottom);

    // Esquema original, quando veio de uma descrição ("12-9-6").
    const sch = document.createElement('p');
    sch.className = 'wod-move-scheme';
    sch.textContent = m.scheme || '';
    sch.hidden = !m.scheme || !!m.perRound;
    block.appendChild(sch);
    block.appendChild(perRound);

    host.appendChild(block);
  });

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn-secondary pick-add';
  add.textContent = '+ Adicionar movimentos';
  add.addEventListener('click', () => openPicker({
    title: 'Movimentos do WOD', multi: true,
    onPick: (ids) => {
      ids.forEach((id) => wodMovements.push({ exerciseId: id, qty: null, weightKg: null, everyRound: true, scheme: null }));
      renderWodMovements();
    }
  }));
  host.appendChild(add);
  if (editor) refreshWodFields();
}

/* Redesenha o que mostra nomes do catálogo, quando ele muda. */
function refreshExercisePickers() {
  if ($('#wod-movements')) renderWodMovements();
}

/* Texto compacto dos movimentos, para cartões, tabelas e CSV. */
function movementsText(w) {
  if (!w || !Array.isArray(w.movements) || !w.movements.length) return '';
  const body = w.movements.map((m) => {
    const parts = [];
    const unit = exerciseUnit(m.exerciseId);
    // A quantidade manda; o esquema é uma nota ao lado. Antes o esquema
    // substituía o número e escondia "20 m" por trás de "cada lado".
    if (m.qty != null) parts.push(m.qty + (unit === 'reps' ? '' : ' ' + UNITS[unit]));
    else parts.push(m.scheme ? '' : 'máx' + (machineOf(exercisesById[m.exerciseId]) ? ' ' + UNITS[unit] : ''));
    parts.push(m.exerciseId ? exerciseName(m.exerciseId) : 'movimento');
    if (m.weightKg != null) parts.push('@ ' + m.weightKg + ' kg');
    if (m.scheme) parts.push('(' + m.scheme + ')');
    if (m.everyRound === false && w.roundsPlanned) parts.push('[fora das rondas]');
    return parts.filter(Boolean).join(' ');
  }).join(' + ');

  return (w.roundsPlanned != null && w.roundsPlanned > 0)
    ? w.roundsPlanned + ' rondas: ' + body
    : body;
}

function bandHintFor(pct) {
  const band = bandFromPct(pct);
  if (!band) return 'calcula pela carga';
  return INTENTS[band].label;
}

function buildSetRow(group, gi, set, si) {
  const row = document.createElement('div');
  row.className = 'set-row' + (set.warmup ? ' is-warmup' : '');

  const index = document.createElement('span');
  index.className = 'set-index';
  index.textContent = (si + 1);

  const reps = document.createElement('input');
  reps.type = 'number';
  reps.inputMode = 'numeric';
  reps.min = '0';
  reps.step = '1';
  reps.placeholder = 'reps';
  reps.value = set.reps != null ? set.reps : '';
  reps.setAttribute('aria-label', 'Repetições da série ' + (si + 1));
  reps.addEventListener('input', () => {
    set.reps = numOrNull(reps.value);
    if (set.scheme) { set.scheme = null; note.remove(); }   // mudaste as reps: a nota já não vale
    syncMax();
  });

  const kg = document.createElement('input');
  kg.type = 'number';
  kg.inputMode = 'decimal';
  kg.min = '0';
  kg.step = '0.5';
  kg.placeholder = 'kg';
  kg.value = set.weightKg != null ? set.weightKg : '';
  kg.setAttribute('aria-label', 'Carga da série ' + (si + 1));
  // % do RM desta série, ao vivo, quando o movimento tem RM registado.
  const pct = document.createElement('span');
  pct.className = 'set-pct';
  function syncPct() {
    const p = pctOfRm(group.exerciseId, set.weightKg);
    pct.textContent = p != null ? Math.round(p) + '%' : '';
    pct.title = p != null ? Math.round(p) + '% do RM (' + rmFor(group.exerciseId) + ' kg)' : '';
    pct.className = 'set-pct' + (p != null ? ' band-' + (bandFromPct(p) || 'none') : '');
  }
  kg.addEventListener('input', () => {
    const before = set.weightKg;
    set.weightKg = numOrNull(kg.value);
    syncPct();
    // A barra do complexo é a mesma: a carga segue para o outro movimento,
    // a não ser que lá tenhas escrito uma diferente.
    if (set.cx) {
      document.querySelectorAll('#groups input[data-cx="' + CSS.escape(set.cx) + '"]').forEach((o) => {
        if (o !== kg && (o.value === '' || numOrNull(o.value) === before)) { o.value = kg.value; o.dispatchEvent(new Event('follow')); }
      });
    }
  });
  if (set.cx) {
    kg.dataset.cx = set.cx;
    kg.addEventListener('follow', () => { set.weightKg = numOrNull(kg.value); syncPct(); });
  }
  const note = document.createElement('p');
  note.className = 'set-scheme';
  const above = group.sets[si - 1];
  note.textContent = set.scheme && !(above && above.scheme === set.scheme) ? set.scheme : '';
  syncPct();

  const warm = document.createElement('button');
  warm.type = 'button';
  warm.className = 'warmup-toggle';
  warm.textContent = 'aq';
  warm.title = 'Marcar como aquecimento (fica fora dos recordes e do volume)';
  warm.setAttribute('aria-pressed', String(!!set.warmup));
  warm.addEventListener('click', () => {
    set.warmup = !set.warmup;
    warm.setAttribute('aria-pressed', String(set.warmup));
    row.classList.toggle('is-warmup', set.warmup);
    syncMax();
  });

  // RM: tentativa de máximo. Só existe num single que não é aquecimento;
  // é o único caso em que a carga entra como 1RM medido, sem fórmula.
  const max = document.createElement('button');
  max.type = 'button';
  max.className = 'max-toggle';
  max.textContent = 'RM';
  max.title = 'Tentativa de máximo (1 repetição). Sem isto, o 1RM é estimado pelas séries.';
  function syncMax() {
    const allowed = set.reps === 1 && !set.warmup;
    if (!allowed) set.isMax = false;
    max.disabled = !allowed;
    max.setAttribute('aria-pressed', String(!!set.isMax));
    row.classList.toggle('is-max', !!set.isMax);
  }
  max.addEventListener('click', () => {
    set.isMax = !set.isMax;
    syncMax();
  });
  syncMax();

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'set-remove';
  del.textContent = '×';
  del.setAttribute('aria-label', 'Remover série ' + (si + 1));
  del.addEventListener('click', () => {
    group.sets.splice(si, 1);
    if (!group.sets.length) editor.groups.splice(gi, 1);
    renderGroups();
  });

  row.appendChild(index);
  row.appendChild(reps);
  row.appendChild(kg);
  row.appendChild(pct);
  row.appendChild(warm);
  row.appendChild(max);
  row.appendChild(del);
  if (note.textContent) row.appendChild(note);
  return row;
}

async function saveEditor() {
  const date = $('#f-date').value;
  if (!date) return toast('Falta a data.');

  const session = {
    id: editor.id,
    date: date,
    durationMin: numOrNull($('#f-duration').value),
    calories: numOrNull($('#f-calories').value),
    avgHr: numOrNull($('#f-avghr').value),
    notes: $('#f-notes').value.trim(),
    slot: editor.slot === 2 ? 2 : 1,   // 1 = Treino 1 (CrossFit), 2 = Treino 2
    rpe: editor.rpe || null,           // esforço percebido 1–10 (progress.js)
    source: editor.source || 'manual', // 'garmin' quando veio do ficheiro do Garmin
    externalId: editor.externalId || null,
    maxHr: editor.maxHr || null,       // FC máxima e segundos por classes de 5 bpm (bridge.js)
    hrBins: editor.hrBins || null,
    updatedAt: new Date().toISOString()
  };

  const sets = [];
  let order = 0;
  editor.groups.forEach((group) => {
    group.sets.forEach((s) => {
      // Séries em branco são ignoradas em vez de gravadas a zeros.
      if (s.reps == null && s.weightKg == null) return;
      sets.push({
        id: DB.uid(),
        sessionId: session.id,
        exerciseId: group.exerciseId,
        pctPr: group.pctPr != null ? group.pctPr : null,
        order: order++,
        reps: s.reps != null ? s.reps : 0,
        weightKg: s.weightKg != null ? s.weightKg : 0,
        warmup: !!s.warmup,
        // Só um single pode ser RM; um aquecimento nunca é.
        isMax: !!s.isMax && s.reps === 1 && !s.warmup,
        ...(s.scheme ? { scheme: s.scheme } : {}),
        ...(s.cx ? { cx: s.cx } : {})
      });
    });
  });

  const wods = [];
  const wodName = $('#f-wod-name').value.trim();
  const wodDesc = $('#f-wod-desc').value.trim();
  const hasMovements = wodMovements.some((m) => m.exerciseId || m.qty != null || m.weightKg != null);
  if (wodName || wodDesc || hasMovements) {
    // (as rondas prescritas sozinhas não chegam para criar um WOD)
    const format = $('#f-wod-format').value;
    const isAmrap = (format === 'amrap');
    const outcome = computeWodOutcome();
    const capped = outcome.capped;

    wods.push({
      id: DB.uid(),
      sessionId: session.id,
      name: wodName,
      format: format,
      timeSec: outcome.timeSec,
      capMin: outcome.capMin,
      finished: isAmrap ? true : !capped,
      repsDone: capped ? numOrNull($('#f-wod-repsdone').value) : null,
      rounds: isAmrap ? numOrNull($('#f-wod-rounds').value) : null,
      extraReps: isAmrap ? numOrNull($('#f-wod-extra').value) : null,
      roundsPlanned: isAmrap ? null : numOrNull($('#f-wod-rounds-planned').value),
      movements: wodMovements
        .filter((m) => m.exerciseId || m.qty != null || m.weightKg != null)
        .map((m) => ({
          exerciseId: m.exerciseId || null,
          qty: m.qty != null ? m.qty : null,
          weightKg: m.weightKg != null ? m.weightKg : null,
          everyRound: m.everyRound !== false,
          scheme: m.scheme || null,
          ...wodMoveExtras(m)
        })),
      scaling: wodScaling,
      description: wodDesc
    });
  }

  if (!sets.length && !wods.length && session.durationMin == null) {
    return toast('Sessão vazia. Preenche pelo menos a duração.');
  }

  await DB.saveSession(session, sets, wods);
  await clearPastedDraft();

  // Um single marcado RM acima do registado passa a ser o novo RM.
  let newRm = 0;
  for (const s of sets) {
    if (s.isMax && s.weightKg > (rmFor(s.exerciseId) || 0)) {
      await DB.savePr({ exerciseId: s.exerciseId, kg: s.weightKg, date: session.date,
        updatedAt: new Date().toISOString() });
      prMap[s.exerciseId] = { exerciseId: s.exerciseId, kg: s.weightKg, date: session.date };
      newRm++;
    }
  }

  await renderSessionList();
  editor = null;
  switchTab('treino');
  toast(newRm ? 'Sessão guardada · ' + (newRm === 1 ? 'novo RM registado' : newRm + ' novos RM') : 'Sessão guardada');
}

async function removeSession() {
  if (!confirm('Apagar esta sessão e tudo o que tem dentro?')) return;
  await DB.deleteSession(editor.id);
  await renderSessionList();
  editor = null;
  switchTab('treino');
  toast('Sessão apagada');
}

/* ---------- Plano alimentar ---------- */

let dietMonth = null;   // { year, month } do mês visível na grelha
let dietMap = {};       // 'YYYY-MM-DD' -> true/false

const MONTH_NAMES_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/* Calorias dos dois planos (perda e manutenção), em dias de treino e de
 * descanso. Não há valores por omissão: são pessoais e o código é público.
 * Se só um dos dois dias estiver preenchido, vale para ambos. */
function dietPair(train, rest) {
  const t = Number(train) || null, r = Number(rest) || null;
  return [t || r, r || t];
}

let dietStart = null;            // primeiro dia marcado: antes dele nada conta
let trainingDates = new Set();   // dias com sessão registada
let dietPlan = { mode: 'loss', lossTrain: null, lossRest: null, maintTrain: null, maintRest: null };

async function loadDiet() {
  const rows = await DB.getDietDays();
  dietMap = {};
  rows.forEach((r) => { dietMap[r.date] = !!r.ok; });
  const keys = Object.keys(dietMap).sort();
  dietStart = keys.length ? keys[0] : null;
  await loadDietPlan();
}

async function loadDietPlan() {
  const get = (k) => DB.getSetting(k, null);
  const [lossTrain, lossRest] = dietPair(await get('dietKcalTrain'), await get('dietKcalRest'));
  const [maintTrain, maintRest] = dietPair(await get('maintKcalTrain'), await get('maintKcalRest'));
  dietPlan = { mode: await DB.getSetting('dietMode', 'loss'), lossTrain, lossRest, maintTrain, maintRest };
}

/* Estado de um dia do plano:
 *   true  — marcado como cumprido
 *   false — não marcado: conta como falhado
 *   null  — não conta (antes do primeiro registo, hoje ainda a decorrer, ou futuro)
 * Só se marca o que se cumpriu; um dia sem marca é um dia em que o plano falhou. */
function dietStatus(date) {
  if (dietMap[date] === true) return true;
  const today = todayISO();
  if (!dietStart || date < dietStart || date >= today) return null;
  return false;
}

/* Contagem entre duas datas (from exclusivo, to inclusivo). */
function dietCount(fromISO, toISO) {
  let done = 0, counted = 0;
  const d = new Date(fromISO + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  const end = new Date(toISO + 'T00:00:00');
  while (d <= end) {
    const st = dietStatus(isoOf(d));
    if (st !== null) { counted++; if (st) done++; }
    d.setDate(d.getDate() + 1);
  }
  return { done: done, counted: counted };
}

/* Dia de treino se houver sessão registada nesse dia; senão, descanso. */
function dayTarget(date) {
  const train = trainingDates.has(date);
  const maint = dietPlan.mode === 'maint';
  return {
    train: train,
    kcal: maint ? (train ? dietPlan.maintTrain : dietPlan.maintRest)
                : (train ? dietPlan.lossTrain : dietPlan.lossRest)
  };
}

async function renderDietGrid() {
  if (!dietMonth) {
    const now = new Date();
    dietMonth = { year: now.getFullYear(), month: now.getMonth() };
  }

  const { year, month } = dietMonth;
  $('#diet-month').textContent = MONTH_NAMES_PT[month] + ' ' + year;

  const maint = dietPlan.mode === 'maint';
  document.querySelectorAll('#diet-mode .seg').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.mode === dietPlan.mode);
  });
  const kT = maint ? dietPlan.maintTrain : dietPlan.lossTrain, kR = maint ? dietPlan.maintRest : dietPlan.lossRest;
  $('#diet-plan-note').innerHTML = '<b>' + (maint ? 'Manutenção' : 'Perda de peso') + '</b> · ' + (kT
    ? kT + ' kcal a treinar · ' + kR + ' kcal a descansar'
    : 'faltam as calorias deste plano. Escreve-as em Definições → Perfil para teres a previsão de peso.');

  // Não deixa navegar para o futuro: marcar amanhã não faz sentido.
  const now = new Date();
  $('#diet-next').disabled =
    (year > now.getFullYear()) ||
    (year === now.getFullYear() && month >= now.getMonth());

  const grid = $('#diet-grid');
  grid.innerHTML = '';

  ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].forEach((d) => {
    const head = document.createElement('span');
    head.className = 'diet-head';
    head.textContent = d;
    grid.appendChild(head);
  });

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;   // segunda = 0
  for (let i = 0; i < offset; i++) {
    grid.appendChild(document.createElement('span'));
  }

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = todayISO();

  for (let day = 1; day <= daysInMonth; day++) {
    const date = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'diet-cell';
    cell.textContent = day;

    const state = dietStatus(date);
    const target = dayTarget(date);
    if (state === true) cell.classList.add('yes');
    else if (state === false) cell.classList.add('no');
    if (target.train) cell.classList.add('train');
    if (date === todayStr) cell.classList.add('today');

    if (date > todayStr) {
      cell.disabled = true;
    } else {
      cell.addEventListener('click', () => toggleDietDay(date));
    }

    cell.title = (target.train ? 'Treino' : 'Descanso') + (target.kcal ? ' · ' + target.kcal + ' kcal' : '');
    cell.setAttribute('aria-label', date + ': ' +
      (state === true ? 'cumpri' : state === false ? 'não cumpri' : 'sem contar') +
      ', ' + (target.train ? 'dia de treino' : 'dia de descanso') + (target.kcal ? ', ' + target.kcal + ' kcal' : ''));
    grid.appendChild(cell);
  }

  renderDietTiles();
}

/* Dois estados: cumpri ou não. Só se marca o que se cumpriu; tocar outra
 * vez desmarca, e o dia volta a contar como falhado. */
async function toggleDietDay(date) {
  if (dietMap[date] === true) {
    await DB.deleteDietDay(date);
    delete dietMap[date];
  } else {
    await DB.setDietDay(date, true);
    dietMap[date] = true;
  }
  const keys = Object.keys(dietMap).sort();
  dietStart = keys.length ? keys[0] : null;
  renderDietGrid();
}

function renderDietTiles() {
  const { year, month } = dietMonth;
  const prefix = year + '-' + String(month + 1).padStart(2, '0');
  const todayStr = todayISO();

  // Dias do mês que contam: do primeiro registo até ontem (hoje ainda decorre;
  // conta só se já estiver marcado).
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let done = 0, counted = 0, failed = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const date = prefix + '-' + String(day).padStart(2, '0');
    const st = dietStatus(date);
    if (st === null) continue;
    counted++;
    if (st) done++; else failed++;
  }

  // Sequência de dias cumpridos a contar para trás. Hoje sem marca não
  // interrompe (o dia ainda não acabou); qualquer outro dia sem marca sim.
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 400; i++) {
    const key = isoOf(cursor);
    if (dietMap[key] === true) streak++;
    else if (i > 0) break;
    cursor.setDate(cursor.getDate() - 1);
  }

  const pct = counted ? Math.round((done / counted) * 100) : 0;
  const today = dayTarget(todayStr);

  const host = $('#diet-tiles');
  host.innerHTML = '';
  [
    ['Cumpridos', done + '/' + counted, 'dias neste mês'],
    ['Taxa', pct + '%', failed + (failed === 1 ? ' dia falhado' : ' dias falhados')],
    ['Sequência', String(streak), streak === 1 ? 'dia' : 'dias'],
    ['Hoje', today.kcal ? today.kcal.toLocaleString('pt-PT') : '—', 'kcal · ' + (today.train ? 'treino' : 'descanso')]
  ].forEach(([label, value, unit]) => {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML =
      '<span class="tile-label">' + label + '</span>' +
      '<span class="tile-value">' + escapeHtml(value) + '</span>' +
      '<span class="tile-unit">' + escapeHtml(unit) + '</span>';
    host.appendChild(tile);
  });
}

/* Relação semanal entre adesão e peso.
 * Deliberadamente sem coeficientes de correlação nem linhas de tendência:
 * com uma pesagem por semana, a variação é dominada por hidratação e
 * glicogénio, e qualquer estatística a esta escala seria inventada. */
function renderDietAnalysis(body) {
  const tbody = $('#diet-table').querySelector('tbody');
  tbody.innerHTML = '';
  $('#diet-groups').innerHTML = '';

  const weights = body.filter((b) => b.weightKg != null);

  if (!dietStart) {
    tbody.innerHTML = '<tr><td colspan="4" class="table-empty">Marca dias no separador Corpo.</td></tr>';
    $('#diet-hint').textContent = '';
    return;
  }

  // Todos os dias desde o primeiro registo contam: sem marca é falhado.
  const byWeek = {};
  const cur = new Date(dietStart + 'T00:00:00');
  const end = new Date(todayISO() + 'T00:00:00');
  while (cur <= end) {
    const d = isoOf(cur);
    const st = dietStatus(d);
    if (st !== null) {
      const k = weekKey(d);
      if (!byWeek[k]) byWeek[k] = { done: 0, marked: 0, weight: null };
      byWeek[k].marked++;
      if (st) byWeek[k].done++;
    }
    cur.setDate(cur.getDate() + 1);
  }

  // Peso da semana: a MÉDIA das pesagens dessa semana (v31). A última
  // pesagem sozinha fazia a variação semanal oscilar com a água do dia.
  weeklyWeightAverages(weights).forEach((w) => {
    if (!byWeek[w.key]) byWeek[w.key] = { done: 0, marked: 0, weight: null };
    byWeek[w.key].weight = w.avg;
  });

  const keys = Object.keys(byWeek).sort();
  let previousWeight = null;
  const rows = keys.map((k) => {
    const w = byWeek[k];
    let delta = null;
    if (w.weight != null && previousWeight != null) delta = w.weight - previousWeight;
    if (w.weight != null) previousWeight = w.weight;
    return { key: k, done: w.done, marked: w.marked, weight: w.weight, delta: delta };
  });

  rows.slice().reverse().slice(0, 16).forEach((r) => {
    const tr = document.createElement('tr');
    const deltaTxt = r.delta == null ? '—'
      : (r.delta > 0 ? '+' : r.delta < 0 ? '−' : '±') + Math.abs(r.delta).toFixed(1);
    const cls = r.delta == null ? 'trend-flat' : r.delta < 0 ? 'trend-up' : r.delta > 0 ? 'trend-down' : 'trend-flat';
    tr.innerHTML =
      '<td>' + r.key.slice(5) + ' <span class="muted">' + r.key.slice(2, 4) + '</span></td>' +
      '<td>' + r.done + '/' + r.marked + '</td>' +
      '<td>' + (r.weight != null ? r.weight.toFixed(1) : '—') + '</td>' +
      '<td class="' + cls + '">' + deltaTxt + '</td>';
    tbody.appendChild(tr);
  });

  // Comparação por grupos, só quando há semanas suficientes para não
  // ser uma média de dois casos.
  const usable = rows.filter((r) => r.delta != null && r.marked >= 4);
  if (usable.length >= 8) {
    const high = usable.filter((r) => r.done >= 6);
    const low = usable.filter((r) => r.done <= 4);
    const mean = (arr) => arr.reduce((a, r) => a + r.delta, 0) / arr.length;

    if (high.length >= 3 && low.length >= 3) {
      const host = $('#diet-groups');
      fillRows(host, [
        ['Semanas com 6–7 dias', (mean(high) >= 0 ? '+' : '−') + Math.abs(mean(high)).toFixed(2) + ' kg',
          high.length + (high.length === 1 ? ' semana' : ' semanas')],
        ['Semanas com 4 ou menos', (mean(low) >= 0 ? '+' : '−') + Math.abs(mean(low)).toFixed(2) + ' kg',
          low.length + (low.length === 1 ? ' semana' : ' semanas')]
      ]);
      $('#diet-hint').textContent =
        'Variação média do peso por grupo de semanas. São médias de poucos casos, ' +
        'não uma relação de causa e efeito: o peso semanal mexe com hidratação, ' +
        'sal e glicogénio muito mais do que com uma semana de plano.';
      return;
    }
  }

  $('#diet-hint').textContent =
    'A comparação entre semanas cumpridas e não cumpridas aparece a partir de ' +
    '8 semanas com marcações e pesagem. Com menos, qualquer padrão seria ruído. ' +
    'Tens ' + usable.length + (usable.length === 1 ? ' semana utilizável' : ' semanas utilizáveis') + '.';
}

/* ---------- Corpo ---------- */

async function renderBodyList() {
  const rows = await DB.getBodyMetrics();
  const heightCm = Number(await DB.getSetting('heightCm', 0));
  const sex = await DB.getSetting('sex', '');
  const list = $('#body-list');
  list.innerHTML = '';
  $('#empty-body').hidden = rows.length > 0;

  rows.forEach((row, i) => {
    const card = document.createElement('button');
    card.className = 'card';
    card.type = 'button';
    card.addEventListener('click', () => openBodyEditor(row.date));

    card.appendChild(buildRail(row.date));

    const main = document.createElement('div');
    main.className = 'card-main';

    if (row.weightKg != null) {
      const w = document.createElement('div');
      w.className = 'body-weight';
      w.innerHTML = '<b>' + row.weightKg.toFixed(1) + '</b> kg';

      // Diferença para a medição anterior (a lista vem da mais recente para a mais antiga)
      const prev = rows[i + 1];
      if (prev && prev.weightKg != null) {
        const delta = row.weightKg - prev.weightKg;
        const span = document.createElement('span');
        span.className = 'delta';
        span.textContent = signed(delta);
        w.appendChild(span);
      }
      main.appendChild(w);
    }

    const bits = [];
    // Gordura pelas medidas desta medição (RFM: altura e cintura).
    const bf = rfmBodyFat(row.measures, heightCm, sex);
    if (bf != null) bits.push('MG ' + dec(bf) + '% (RFM)');
    if (row.bodyFatPct != null) bits.push('balança ' + row.bodyFatPct.toFixed(1).replace('.', ',') + '%');
    Object.keys(MEASURE_LABELS).forEach((k) => {
      const v = row.measures ? row.measures[k] : null;
      if (v != null) bits.push(MEASURE_LABELS[k] + ' ' + v);
    });
    if (bits.length) {
      const el = document.createElement('div');
      el.className = 'card-metrics';
      bits.forEach((t) => {
        const span = document.createElement('span');
        span.textContent = t;
        el.appendChild(span);
      });
      main.appendChild(el);
    }

    card.appendChild(main);
    list.appendChild(card);
  });
}

async function openBodyEditor(dateISO) {
  const existing = dateISO ? await DB.getBodyMetric(dateISO) : null;
  const all = await DB.getBodyMetrics();
  const last = all[0] || null;

  bodyEditor = { originalDate: existing ? existing.date : null };

  $('#body-editor-title').textContent = existing ? 'Editar medição' : 'Nova medição';
  $('#btn-body-delete').hidden = !existing;
  $('#b-date').value = existing ? existing.date : lastFridayISO();

  const m = existing ? (existing.measures || {}) : {};
  $('#b-weight').value = existing && existing.weightKg != null ? existing.weightKg : '';
  $('#b-bodyfat').value = existing && existing.bodyFatPct != null ? existing.bodyFatPct : '';
  $('#b-notes').value = existing ? (existing.notes || '') : '';

  Object.keys(MEASURE_LABELS).forEach((k) => {
    $('#b-' + k).value = m[k] != null ? m[k] : '';
    // Numa medição nova, o valor anterior aparece como sugestão em cinzento:
    // só se escreve o que mudou, em vez de copiar seis números à mão.
    if (!existing && last) {
      const prev = last.measures ? last.measures[k] : null;
      $('#b-' + k).placeholder = prev != null ? String(prev) : '—';
    } else {
      $('#b-' + k).placeholder = '—';
    }
  });
  if (!existing && last && last.weightKg != null) {
    $('#b-weight').placeholder = String(last.weightKg);
  }

  showOnly('#view-body-editor');
}

async function saveBodyEditor() {
  const date = $('#b-date').value;
  if (!date) return toast('Falta a data.');

  const measures = {};
  let anyMeasure = false;
  Object.keys(MEASURE_LABELS).forEach((k) => {
    const v = numOrNull($('#b-' + k).value);
    if (v != null) { measures[k] = v; anyMeasure = true; }
  });

  const weight = numOrNull($('#b-weight').value);
  const bodyFat = numOrNull($('#b-bodyfat').value);

  if (weight == null && bodyFat == null && !anyMeasure) {
    return toast('Preenche pelo menos o peso.');
  }

  // Se a data mudou, o registo antigo tem de sair: a data é a chave primária.
  if (bodyEditor.originalDate && bodyEditor.originalDate !== date) {
    await DB.deleteBodyMetric(bodyEditor.originalDate);
  }

  await DB.saveBodyMetric({
    date: date,
    weightKg: weight,
    bodyFatPct: bodyFat,
    measures: measures,
    notes: $('#b-notes').value.trim(),
    updatedAt: new Date().toISOString()
  });

  await renderBodyList();
  bodyEditor = null;
  switchTab('corpo');
  toast('Medição guardada');
}

async function removeBodyMetric() {
  if (!confirm('Apagar esta medição?')) return;
  await DB.deleteBodyMetric(bodyEditor.originalDate);
  await renderBodyList();
  bodyEditor = null;
  switchTab('corpo');
  toast('Medição apagada');
}

/* ---------- Evolução ---------- */

/* Fórmula de Epley: converte qualquer série numa carga máxima teórica de
 * uma repetição, para 5×100 e 3×110 ficarem na mesma escala. */
function epley(weightKg, reps) {
  if (!weightKg || !reps) return 0;
  // Uma repetição já é o máximo: a fórmula daria +3%, que não existe.
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

/* 1RM a partir da conjugação de séries, e não de cada série isolada.
 *
 * Epley assume que a série foi até à falha. Quase nenhuma é: 5×5 a 120 kg
 * deixa 2–3 repetições na reserva em cada série, e um single a meio de uma
 * onda não é um máximo. Por isso, por movimento e por sessão:
 *   · RM marcado (1 repetição, botão "RM")  → é o 1RM medido, sem fórmula.
 *   · % do PR indicada                       → 1RM = carga ÷ %.
 *   · séries retas (todas à mesma carga)     → 3 reps na reserva (2 se < 3 séries).
 *   · carga de topo repetida em várias séries → 2 reps na reserva.
 *   · topo único de uma subida ou onda        → 1 rep na reserva (perto, mas não testado).
 *   · séries abaixo do topo                   → 3 reps na reserva.
 * O 1RM estimado = Epley com (repetições feitas + reserva). */
const RM_KIND = { rm: 'RM medido', pct: 'pela % do PR', est: 'estimado' };

/* ---------- Tabela dos RM ----------
 * Um RM por movimento, escrito à mão (os teus máximos "de sempre") ou
 * actualizado quando marcas um single como RM. Onde existe, é ele que manda:
 * é o 1RM usado nas tabelas e a base da % de cada série. */
let prMap = {};   // exerciseId -> { exerciseId, kg, date, updatedAt }

async function loadPrs() {
  prMap = {};
  (await DB.getPrs()).forEach((p) => { prMap[p.exerciseId] = p; });
}

function rmFor(exerciseId) {
  return prMap[exerciseId] ? prMap[exerciseId].kg : null;
}

function pctOfRm(exerciseId, kg) {
  const rm = rmFor(exerciseId);
  return rm && kg > 0 ? (kg / rm) * 100 : null;
}

function annotateSets(sets) {
  const blocks = {};
  sets.forEach((s) => {
    const k = s.sessionId + '|' + s.exerciseId;
    (blocks[k] = blocks[k] || []).push(s);
  });
  Object.keys(blocks).forEach((k) => {
    const work = blocks[k].filter((s) => !s.warmup && s.reps > 0 && s.weightKg > 0);
    if (!work.length) return;
    const top = Math.max.apply(null, work.map((s) => s.weightKg));
    const straight = new Set(work.map((s) => s.weightKg)).size === 1;
    work.forEach((s) => {
      const sameLoad = work.filter((x) => x.weightKg === s.weightKg).length;
      let rir = 0;
      let kind = 'est';
      if (s.isMax && s.reps === 1) {
        kind = 'rm';
      } else if (s.pctPr > 0 && s.weightKg === top) {
        kind = 'pct';
      } else if (straight) {
        rir = work.length >= 3 ? 3 : 2;
      } else if (s.weightKg < top) {
        rir = 3;
      } else {
        rir = sameLoad >= 2 ? 2 : 1;
      }
      s._rir = rir;
      s._kind = kind;
      s._e1rm = kind === 'rm' ? s.weightKg
        : kind === 'pct' ? s.weightKg / (s.pctPr / 100)
        : repsToMax(s.weightKg, s.reps + rir);
    });
    // Numa subida ou onda, as séries abaixo do topo não podem prometer mais
    // do que o próprio topo: se depois fizeste 1×90, o 2×85 não tinha 3 reps
    // na reserva. O topo manda.
    if (!straight) {
      const topEst = Math.max.apply(null, work.filter((s) => s.weightKg === top).map((s) => s._e1rm));
      work.forEach((s) => {
        if (s.weightKg < top && s._kind === 'est') s._e1rm = Math.min(s._e1rm, topEst);
      });
    }
  });
  // % do RM de cada série, quando há RM registado para o movimento.
  sets.forEach((s) => { s._pct = pctOfRm(s.exerciseId, s.weightKg); });
  return sets;
}

/* Epley com as repetições até à falha; acima de 15 a fórmula deixa de valer. */
function repsToMax(weightKg, repsToFailure) {
  if (repsToFailure <= 1) return weightKg;
  return weightKg * (1 + Math.min(repsToFailure, 15) / 30);
}

/* 1RM de uma série já anotada; sem anotação, cai para Epley simples. */
function setE1rm(s) {
  return s._e1rm != null ? s._e1rm : epley(s.weightKg, s.reps);
}

function getAnnotatedSets() {
  return DB.getAllSets().then(annotateSets);
}

let weeklyTarget = 5;        // alvo semanal do Treino 1 (CrossFit), editável em Definições
let weeklyTarget2 = 6;       // alvo semanal do Treino 2
let currentLens = 'resumo';
let currentPeriodDays = 0;   // 0 = todos os treinos registados

/* Só recalcula a lente visível: os gráficos das outras não estão no ecrã
 * e recalcular tudo a cada troca era trabalho deitado fora. */
async function renderEvolution() {
  document.querySelectorAll('[data-lens-panel]').forEach((p) => {
    p.hidden = p.dataset.lensPanel !== currentLens;
  });
  document.querySelectorAll('#lens-picker .seg').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.lens === currentLens);
  });
  // Os filtros deslizam na horizontal: o activo tem de ficar à vista.
  const activeLens = document.querySelector('#lens-picker .seg.is-active');
  if (activeLens) activeLens.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  // Sessões, Força e WOD podem ver só o Treino 1 ou só o Treino 2.
  syncSlotFilter();

  if (currentLens === 'resumo') {
    await renderOverview();
    return;
  }

  if (currentLens === 'sessoes') {
    const sessions = bySlot(await DB.getSessions());
    await loadCompareProfile();
    renderDashSessoes(sessions);
    renderSessionsLens(sessions);
    renderLoadSection(sessions);
    return;
  }

  if (currentLens === 'forca') {
    const [allSessions, everySet] = await Promise.all([
      DB.getSessions(), getAnnotatedSets()
    ]);
    const sessions = bySlot(allSessions);
    const keep = new Set(sessions.map((s) => s.id));
    const allSets = slotFilter ? everySet.filter((s) => keep.has(s.sessionId)) : everySet;
    const dateBySession = {};
    const intentBySession = {};
    sessions.forEach((s) => {
      dateBySession[s.id] = s.date;
      intentBySession[s.id] = s.intent || '';
    });
    await renderDashForca(allSets, dateBySession);
    renderStrengthSection(allSets, dateBySession, intentBySession);
    renderVolumeSection(allSets, dateBySession);
    await renderPatternSection(allSets, dateBySession);
    renderRmTable(allSets, dateBySession);
    await renderPotentialSection(allSets, dateBySession);
    return;
  }

  if (currentLens === 'wod') {
    const [sessions, allWods, allSets] = await Promise.all([
      DB.getSessions(), DB.getAllWods(), DB.getAllSets()
    ]);
    await loadCompareProfile();
    renderCondLens(bySlot(sessions), allWods, allSets);
    return;
  }

  const [body, sessionsForBmr] = await Promise.all([
    DB.getBodyMetrics(), DB.getSessions()
  ]);
  await renderDashCorpo(body);
  renderWeightSection(body);
  renderMeasureSection(body);
  renderDietAnalysis(body);
  await renderMetabolism(body, sessionsForBmr);
  await renderForecast(body, sessionsForBmr);
}

/* ---------- Lente: sessões ---------- */

function renderSessionsLens(allSessions) {
  $('#period-select').value = String(currentPeriodDays);

  // Ordem crescente: os gráficos leem-se da esquerda para a direita.
  const inPeriod = filterByPeriod(allSessions, currentPeriodDays)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  renderSessionTiles(allSessions, inPeriod);
  renderConsistency(allSessions, inPeriod);
  renderRestRows(inPeriod);
  renderPerWeekChart(inPeriod);
  renderWeekdayChart(inPeriod);

  renderMetricChart('#chart-duration', inPeriod, 'durationMin',
    (v) => Math.round(v) + ' min', 'var(--load)');

  renderMonthTable(allSessions);
}

/* ---------- Consistência e descanso ---------- */

function renderConsistency(allSessions, inPeriod) {
  const target = weeklyTarget;
  // Uma semana está no alvo quando cumpre os dois: Treino 1 e Treino 2.
  // O alvo do Treino 2 só conta a partir da primeira semana em que houve
  // um Treino 2, para o histórico antigo não ficar todo "falhado".
  const t2Weeks = allSessions.filter((s) => sessionSlot(s) === 2).map((s) => weekKey(s.date)).sort();
  const t2Start = t2Weeks.length ? t2Weeks[0] : null;
  const hit = (w) => bySlot[w] && bySlot[w][1] >= target &&
    (!t2Start || w < t2Start || !weeklyTarget2 || bySlot[w][2] >= weeklyTarget2);

  // Dias distintos com treino: duas sessões no mesmo dia contam como um dia.
  const days = {};
  allSessions.forEach((s) => { days[s.date] = (days[s.date] || 0) + 1; });
  Chart.heatmap($('#heatmap-host'), days, { weeks: 53 });

  const bySlot = {};
  allSessions.forEach((s) => {
    const k = weekKey(s.date);
    bySlot[k] = bySlot[k] || { 1: 0, 2: 0 };
    bySlot[k][sessionSlot(s)]++;
  });

  const weeks = Object.keys(bySlot).sort();
  const thisWeek = weekKey(todayISO());

  // Sequência: a semana em curso não conta como falhada, porque ainda não
  // acabou. Contá-la punia-te por consultares a app a uma segunda-feira.
  let current = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i] === thisWeek) continue;
    if (hit(weeks[i])) current++;
    else break;
  }

  let best = 0;
  let run = 0;
  weeks.forEach((w) => {
    if (hit(w)) { run++; best = Math.max(best, run); }
    else run = 0;
  });

  const weeksAtTarget = weeks.filter(hit).length;
  const pct = weeks.length ? Math.round((weeksAtTarget / weeks.length) * 100) : 0;

  const host = $('#consistency-tiles');
  host.innerHTML = '';
  [
    ['Alvo', target + (weeklyTarget2 ? ' + ' + weeklyTarget2 : ''), 'T1 + T2 por semana'],
    ['Sequência', String(current), current === 1 ? 'semana' : 'semanas'],
    ['Melhor', String(best), best === 1 ? 'semana' : 'semanas'],
    ['Semanas no alvo', pct + '%', 'do histórico']
  ].forEach(([label, value, unit]) => {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML =
      '<span class="tile-label">' + label + '</span>' +
      '<span class="tile-value">' + escapeHtml(value) + '</span>' +
      '<span class="tile-unit">' + escapeHtml(unit) + '</span>';
    host.appendChild(tile);
  });
}

function renderRestRows(inPeriod) {
  const host = $('#rest-rows');
  host.innerHTML = '';

  const dates = Array.from(new Set(inPeriod.map((s) => s.date))).sort();
  if (dates.length < 2) {
    host.innerHTML = '<p class="chart-empty">Poucos treinos no período para analisar descanso.</p>';
    return;
  }

  const gaps = [];
  for (let i = 1; i < dates.length; i++) {
    const a = new Date(dates[i - 1] + 'T00:00:00');
    const b = new Date(dates[i] + 'T00:00:00');
    gaps.push(Math.round((b - a) / 86400000));
  }

  const avgGap = gaps.reduce((x, y) => x + y, 0) / gaps.length;

  // Séries de dias consecutivos: um intervalo de 1 dia significa treinar
  // no dia seguinte, ou seja, sem descanso pelo meio.
  let run = 1;
  let longest = 1;
  let longRuns = 0;
  gaps.forEach((g) => {
    if (g === 1) {
      run++;
      longest = Math.max(longest, run);
      if (run === 4) longRuns++;   // conta cada série de 4+ uma só vez
    } else {
      run = 1;
    }
  });

  const fullRestDays = gaps.filter((g) => g >= 2).length;

  fillRows(host, [
    ['Intervalo médio', avgGap.toFixed(1) + ' dias', 'entre treinos'],
    ['Máximo seguido', longest + (longest === 1 ? ' dia' : ' dias'), 'sem descanso'],
    ['Blocos de 4+ dias', String(longRuns), longRuns === 1 ? 'ocorrência' : 'ocorrências'],
    ['Pausas de 2+ dias', String(fullRestDays), 'no período']
  ]);

  if (longRuns > 0) {
    const note = document.createElement('p');
    note.className = 'flag';
    note.textContent = 'Fizeste ' + longRuns + (longRuns === 1 ? ' bloco' : ' blocos') +
      ' de 4 ou mais dias seguidos. Vale a pena olhar para isso se andas a sentir-te estagnado ou dorido.';
    host.appendChild(note);
  }
}

function fillRows(host, rows) {
  rows.forEach(([label, value, unit]) => {
    const row = document.createElement('div');
    row.className = 'pr-row';
    row.innerHTML =
      '<span class="pr-label">' + escapeHtml(label) + '</span>' +
      '<span class="pr-value">' + escapeHtml(value) + '</span>' +
      '<span class="pr-date">' + escapeHtml(unit) + '</span>';
    host.appendChild(row);
  });
}

/* ---------- Metabolismo ---------- */

/* Mifflin-St Jeor: a fórmula mais usada para estimar o metabolismo basal.
 * É uma estimativa estatística, não uma medição — erra facilmente 10%. */
function mifflinStJeor(weightKg, heightCm, age, sex) {
  const base = (10 * weightKg) + (6.25 * heightCm) - (5 * age);
  return sex === 'f' ? base - 161 : base + 5;
}

async function renderMetabolism(body, sessions) {
  const host = $('#bmr-tiles');
  host.innerHTML = '';

  const heightCm = Number(await DB.getSetting('heightCm', 0));
  const birthYear = Number(await DB.getSetting('birthYear', 0));
  const sex = await DB.getSetting('sex', '');
  const latest = body.filter((b) => b.weightKg != null)[0];

  if (!heightCm || !birthYear || !sex || !latest) {
    $('#bmr-hint').textContent =
      'Preenche a altura, o ano de nascimento e o sexo em Definições, e regista ' +
      'pelo menos uma pesagem. Sem os quatro valores não há cálculo possível.';
    host.innerHTML = '<p class="chart-empty">Faltam dados.</p>';
    return;
  }

  const age = new Date().getFullYear() - birthYear;
  const bmr = mifflinStJeor(latest.weightKg, heightCm, age, sex);

  // O multiplicador sai da tua frequência real dos últimos 90 dias, em vez
  // de te perguntar o "nível de atividade", que toda a gente sobrestima.
  const recent = filterByPeriod(sessions, 90);
  const perWeek = recent.length / (90 / 7);
  let factor = 1.2;
  let factorLabel = 'sedentário';
  if (perWeek >= 6.5) { factor = 1.9; factorLabel = 'muito intenso'; }
  else if (perWeek >= 5) { factor = 1.725; factorLabel = 'intenso'; }
  else if (perWeek >= 3) { factor = 1.55; factorLabel = 'moderado'; }
  else if (perWeek >= 1) { factor = 1.375; factorLabel = 'ligeiro'; }

  const tdee = bmr * factor;

  [
    ['Basal', Math.round(bmr).toLocaleString('pt-PT'), 'kcal/dia'],
    ['Manutenção', Math.round(tdee).toLocaleString('pt-PT'), 'kcal/dia'],
    ['Atividade', factor.toFixed(3).replace(/0+$/, ''), factorLabel],
    ['Base', latest.weightKg.toFixed(1) + ' kg', prettyDate(latest.date)]
  ].forEach(([label, value, unit]) => {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML =
      '<span class="tile-label">' + label + '</span>' +
      '<span class="tile-value">' + escapeHtml(value) + '</span>' +
      '<span class="tile-unit">' + escapeHtml(unit) + '</span>';
    host.appendChild(tile);
  });

  $('#bmr-hint').textContent =
    'Basal é o que o corpo gasta em repouso absoluto; manutenção é a estimativa ' +
    'com a tua frequência real de treino (' + perWeek.toFixed(1) + ' sessões/semana ' +
    'nos últimos 90 dias). São fórmulas estatísticas, não medições: contam com ' +
    'um erro de cerca de 10% para cada lado, e não substituem aconselhamento ' +
    'de um nutricionista.';
}

/* days = 0 significa "tudo". */
function filterByPeriod(sessions, days) {
  if (!days) return sessions;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffISO = isoOf(cutoff);
  return sessions.filter((s) => s.date >= cutoffISO);
}

function average(values) {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function renderSessionTiles(allSessions, inPeriod) {
  const host = $('#session-tiles');
  host.innerHTML = '';

  const durations = inPeriod.filter((s) => s.durationMin).map((s) => s.durationMin);
  const calories = inPeriod.filter((s) => s.calories).map((s) => s.calories);
  const hrs = inPeriod.filter((s) => s.avgHr).map((s) => s.avgHr);

  // Semanas cobertas pelo período, para a média por semana não mentir
  // quando ainda há pouco histórico.
  let weeks;
  if (currentPeriodDays) {
    weeks = currentPeriodDays / 7;
  } else if (allSessions.length) {
    // Sem filtro, a base é o teu histórico todo, da primeira sessão até hoje.
    const first = new Date(allSessions[allSessions.length - 1].date + 'T00:00:00');
    weeks = Math.max(1, (Date.now() - first.getTime()) / (7 * 86400000));
  } else {
    weeks = 1;
  }

  // Intensidade: calorias por minuto, só nas sessões que têm os dois campos.
  const withBoth = inPeriod.filter((s) => s.calories && s.durationMin);
  const kcalMin = withBoth.length
    ? average(withBoth.map((s) => s.calories / s.durationMin))
    : null;

  const withHr = inPeriod.filter((s) => s.avgHr);
  const avgPct = (withHr.length && hrProfile.maxHr)
    ? average(withHr.map((s) => (s.avgHr / hrProfile.maxHr) * 100))
    : null;

  let sinceLast = null;
  if (allSessions.length) {
    const lastDate = new Date(allSessions[0].date + 'T00:00:00');
    sinceLast = Math.floor((Date.now() - lastDate.getTime()) / 86400000);
  }

  const tiles = [
    ['Sessões', String(inPeriod.length), 'no período'],
    ['Por semana', (inPeriod.length / weeks).toFixed(1), 'média'],
    ['Duração', durations.length ? Math.round(average(durations)) : '—', 'min em média'],
    ['Calorias', calories.length ? Math.round(average(calories)) : '—', 'kcal em média'],
    ['FC média', hrs.length ? Math.round(average(hrs)) : '—', avgPct != null ? Math.round(avgPct) + '% da máx' : 'bpm'],
    ['Intensidade', kcalMin != null ? kcalMin.toFixed(1) : '—', 'kcal/min'],
    ['Último treino', sinceLast == null ? '—' : (sinceLast === 0 ? 'hoje' : sinceLast), sinceLast > 0 ? 'dias atrás' : '']
  ];

  tiles.forEach(([label, value, unit]) => {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.innerHTML =
      '<span class="tile-label">' + label + '</span>' +
      '<span class="tile-value">' + escapeHtml(String(value)) + '</span>' +
      '<span class="tile-unit">' + escapeHtml(unit) + '</span>';
    host.appendChild(tile);
  });
}

function renderPerWeekChart(inPeriod) {
  const byWeek = {};
  inPeriod.forEach((s) => {
    const k = weekKey(s.date);
    byWeek[k] = (byWeek[k] || 0) + 1;
  });

  // Preenche as semanas sem treino: um buraco no gráfico diz mais
  // do que duas barras encostadas a fingir continuidade.
  const keys = Object.keys(byWeek).sort();
  const bars = [];
  if (keys.length) {
    const all = weekRange(inPeriod[0].date, inPeriod[inPeriod.length - 1].date);
    all.forEach((k) => bars.push({ label: k.slice(5), value: byWeek[k] || 0 }));
  }

  Chart.bar($('#chart-perweek'), bars.slice(-26), {
    format: (v) => v.toFixed(0) + ' treinos',
    target: slotFilter === 1 ? weeklyTarget : slotFilter === 2 ? weeklyTarget2 : weeklyTarget + weeklyTarget2
  });
}

/* Todas as chaves de semana entre duas datas, inclusive. */
function weekRange(startISO, endISO) {
  const out = [];
  const d = new Date(startISO + 'T00:00:00');
  const end = new Date(endISO + 'T00:00:00');
  const seen = {};
  while (d <= end) {
    const k = weekKey(isoOf(d));
    if (!seen[k]) { seen[k] = true; out.push(k); }
    d.setDate(d.getDate() + 7);
  }
  const lastK = weekKey(endISO);
  if (!seen[lastK]) out.push(lastK);
  return out;
}

function renderWeekdayChart(inPeriod) {
  const names = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  inPeriod.forEach((s) => {
    const d = new Date(s.date + 'T00:00:00');
    counts[(d.getDay() + 6) % 7] += 1;   // segunda = 0
  });

  const bars = names.map((n, i) => ({ label: n, value: counts[i] }));
  Chart.bar($('#chart-weekday'), bars, { format: (v) => v.toFixed(0) + ' treinos', allLabels: true });
}

function renderMetricChart(selector, inPeriod, field, format, color) {
  const points = inPeriod
    .filter((s) => s[field] != null && s[field] > 0)
    .map((s) => ({ x: s.date, y: s[field] }));
  Chart.line($(selector), points, { format: format, color: color });
}

function renderMonthTable(allSessions) {
  const byMonth = {};
  allSessions.forEach((s) => {
    const key = s.date.slice(0, 7);
    if (!byMonth[key]) byMonth[key] = { n: 0, dur: [], cal: [], hr: [] };
    byMonth[key].n += 1;
    if (s.durationMin) byMonth[key].dur.push(s.durationMin);
    if (s.calories) byMonth[key].cal.push(s.calories);
    if (s.avgHr) byMonth[key].hr.push(s.avgHr);
  });

  const tbody = $('#month-table').querySelector('tbody');
  tbody.innerHTML = '';

  const keys = Object.keys(byMonth).sort().reverse().slice(0, 12);
  if (!keys.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="table-empty">Sem sessões registadas.</td></tr>';
    return;
  }

  keys.forEach((key) => {
    const m = byMonth[key];
    const [y, mm] = key.split('-');
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td>' + MONTHS_PT[Number(mm) - 1] + ' ' + y.slice(2) + '</td>' +
      '<td>' + m.n + '</td>' +
      '<td>' + (m.dur.length ? Math.round(average(m.dur)) : '—') + '</td>' +
      '<td>' + (m.cal.length ? Math.round(average(m.cal)) : '—') + '</td>' +
      '<td>' + (m.hr.length ? Math.round(average(m.hr)) : '—') + '</td>';
    tbody.appendChild(tr);
  });
}

function renderStrengthSection(allSets, dateBySession, intentBySession) {
  const select = $('#ev-exercise');

  // Basta haver repetições; o tipo de gráfico decide-se por movimento.
  const working = allSets.filter((s) => !s.warmup && s.reps > 0);

  renderLiftsTable(working, dateBySession);

  const used = {};
  working.forEach((s) => { used[s.exerciseId] = true; });
  const ids = Object.keys(used).sort((a, b) => exerciseName(a).localeCompare(exerciseName(b), 'en'));

  const previous = select.value;
  select.innerHTML = '';
  ids.forEach((id) => {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = exerciseName(id);
    select.appendChild(opt);
  });
  if (ids.indexOf(previous) >= 0) select.value = previous;

  if (!ids.length) {
    select.hidden = true;
    $('#chart-strength').innerHTML = '<p class="chart-empty">Regista séries de força para ver a evolução.</p>';
    $('#strength-prs').innerHTML = '';
    $('#band-rows').innerHTML = '';
    $('#intent-legend').innerHTML = '';
    $('#strength-hint').textContent = '';
    return;
  }
  select.hidden = false;

  const chosen = select.value || ids[0];
  const mine = working.filter((s) => s.exerciseId === chosen);
  const loaded = mine.filter((s) => s.weightKg > 0);

  if (!loaded.length) {
    renderBodyweightProgress(mine, dateBySession, intentBySession);
  } else {
    renderLoadedProgress(loaded, mine.length - loaded.length, dateBySession, intentBySession);
  }
}

/* Resume cada sessão de um movimento numa linha: a série mais pesada,
 * o 1RM que ela estima, e a intenção com que a sessão foi marcada. */
function summariseByDate(sets, dateBySession, intentBySession, useReps) {
  const byDate = {};
  sets.forEach((s) => {
    const date = dateBySession[s.sessionId];
    if (!date) return;
    const score = useReps ? s.reps : setE1rm(s);
    if (!byDate[date] || score > byDate[date].score) {
      byDate[date] = {
        date: date,
        score: score,
        set: s,
        pctPr: s.pctPr != null ? s.pctPr : null,
        legacyIntent: intentBySession[s.sessionId] || ''
      };
    }
  });

  const entries = Object.keys(byDate).sort().map((d) => byDate[d]);

  // Percentagem em falta: calcula-se pela carga contra o melhor registo
  // até àquela data. Usar o PR actual reclassificaria o passado todo
  // sempre que batesses um recorde novo.
  let best = 0;
  entries.forEach((e) => {
    // Com RM registado, a % é contra ele; sem RM, contra o melhor até à data.
    const rm = useReps ? null : rmFor(e.set.exerciseId);
    if (e.pctPr == null && rm) {
      e.pctPr = (e.set.weightKg / rm) * 100;
      e.pctAuto = true;
    } else if (e.pctPr == null && best > 0 && !useReps) {
      e.pctPr = (e.set.weightKg / best) * 100;
      e.pctAuto = true;
    }
    e.band = bandFromPct(e.pctPr) || e.legacyIntent || '';
    best = Math.max(best, e.score);
  });

  return entries;
}

/* Recorde acumulado até cada data. Serve de referência no gráfico e é o que
 * permite dizer "isto foi um dia leve" em vez de "isto foi uma queda". */
function runningBest(entries) {
  let best = 0;
  return entries.map((e) => {
    best = Math.max(best, e.score);
    return { x: e.date, y: best };
  });
}

/* Tendência dentro de uma faixa: metade recente contra metade antiga.
 * Com menos de 4 sessões não há tendência nenhuma, e dizê-lo é mais honesto
 * do que desenhar uma seta a partir de dois pontos. */
function bandTrend(entries) {
  if (entries.length < 4) return null;
  const half = Math.floor(entries.length / 2);
  const older = entries.slice(0, half);
  const recent = entries.slice(entries.length - half);
  const avg = (arr) => arr.reduce((a, e) => a + e.set.weightKg, 0) / arr.length;
  const a = avg(older);
  const b = avg(recent);
  if (!a) return null;
  return ((b - a) / a) * 100;
}

function trendMark(pct) {
  if (pct == null) return { text: '—', cls: 'flat' };
  if (pct > 2) return { text: '↑ ' + pct.toFixed(0) + '%', cls: 'up' };
  if (pct < -2) return { text: '↓ ' + Math.abs(pct).toFixed(0) + '%', cls: 'down' };
  return { text: '→ estável', cls: 'flat' };
}

/* Movimentos com carga: 1RM estimado, escala em kg. */
function renderLoadedProgress(loaded, ignoredCount, dateBySession, intentBySession) {
  const entries = summariseByDate(loaded, dateBySession, intentBySession, false);

  const points = entries.map((e) => ({
    x: e.date,
    y: e.score,
    color: INTENTS[e.band] ? INTENTS[e.band].color : INTENTS[''].color
  }));

  // Com RM registado, a referência nunca fica abaixo dele.
  const rmReg = rmFor(loaded[0].exerciseId);
  const reference = runningBest(entries).map((r) => ({ x: r.x, y: rmReg ? Math.max(r.y, rmReg) : r.y }));
  Chart.line($('#chart-strength'), points, {
    format: (v) => v.toFixed(1) + ' kg',
    pathColor: 'var(--ink-faint)',
    reference: reference
  });

  renderIntentLegend(entries);
  renderBandRows(entries, (e) => e.set.weightKg + ' kg');

  let hint = 'Cada ponto é a melhor série do dia, convertida em 1RM estimado ' +
    '(Epley). A cor vem da percentagem do PR a que trabalhaste; a linha tracejada ' +
    'é o teu recorde acumulado. Um ponto baixo a 55% não é queda, é um dia leve.';
  if (ignoredCount > 0) {
    hint += ' ' + ignoredCount + (ignoredCount === 1 ? ' série sem carga ficou' : ' séries sem carga ficaram') +
      ' de fora.';
  }
  $('#strength-hint').textContent = hint;

  const heaviest = loaded.slice().sort((a, b) => b.weightKg - a.weightKg)[0];
  const bestEpley = loaded.slice().sort((a, b) => setE1rm(b) - setE1rm(a))[0];
  const bestVolumeSet = loaded.slice().sort((a, b) => (b.reps * b.weightKg) - (a.reps * a.weightKg))[0];

  const prRow = prMap[loaded[0].exerciseId];
  fillPrList([].concat(prRow ? [['RM registado', prRow.kg + ' kg',
      prRow.date ? prRow.date : 'de sempre']] : [], [
    ['Série mais pesada', heaviest.weightKg + ' kg × ' + heaviest.reps, dateBySession[heaviest.sessionId]],
    ['Melhor 1RM ' + (bestEpley._kind === 'rm' ? 'medido (RM)' : 'estimado'), setE1rm(bestEpley).toFixed(1) + ' kg', dateBySession[bestEpley.sessionId]],
    ['Série de maior volume', (bestVolumeSet.reps * bestVolumeSet.weightKg).toFixed(0) + ' kg', dateBySession[bestVolumeSet.sessionId]]
  ]));
}

/* Movimentos de peso corporal: escala em repetições. */
function renderBodyweightProgress(mine, dateBySession, intentBySession) {
  const entries = summariseByDate(mine, dateBySession, intentBySession, true);

  const points = entries.map((e) => ({
    x: e.date,
    y: e.score,
    color: INTENTS[e.band] ? INTENTS[e.band].color : INTENTS[''].color
  }));

  Chart.line($('#chart-strength'), points, {
    format: (v) => Math.round(v) + ' reps',
    pathColor: 'var(--ink-faint)',
    reference: runningBest(entries)
  });

  renderIntentLegend(entries);
  renderBandRows(entries, (e) => e.set.reps + ' reps');

  $('#strength-hint').textContent =
    'Movimento sem carga registada, por isso a escala é em repetições. ' +
    'Se começares a usar colete, regista o peso e passa sozinho para quilos.';

  const byDate = {};
  mine.forEach((s) => {
    const d = dateBySession[s.sessionId];
    if (!d) return;
    if (!byDate[d]) byDate[d] = { total: 0, sets: 0 };
    byDate[d].total += s.reps;
    byDate[d].sets += 1;
  });
  const dates = Object.keys(byDate).sort();
  const bestSet = mine.slice().sort((a, b) => b.reps - a.reps)[0];
  const bestTotal = dates.slice().sort((a, b) => byDate[b].total - byDate[a].total)[0];
  const mostSets = dates.slice().sort((a, b) => byDate[b].sets - byDate[a].sets)[0];

  fillPrList([
    ['Melhor série', bestSet.reps + ' reps', dateBySession[bestSet.sessionId]],
    ['Mais repetições num dia', byDate[bestTotal].total + ' reps', bestTotal],
    ['Mais séries num dia', byDate[mostSets].sets + ' séries', mostSets]
  ]);
}

function renderIntentLegend(entries) {
  const present = {};
  entries.forEach((e) => { present[e.band] = true; });

  const host = $('#intent-legend');
  host.innerHTML = '';
  INTENT_ORDER.filter((k) => present[k]).forEach((k) => {
    const item = document.createElement('span');
    item.className = 'legend-item';
    item.innerHTML = '<i style="background:' + INTENTS[k].color + '"></i>' +
      INTENTS[k].label + (BAND_RANGES[k] && k ? ' <em>' + BAND_RANGES[k] + '</em>' : '');
    host.appendChild(item);
  });
}

/* A leitura de progresso que interessa: dentro de cada faixa, as cargas
 * estão a subir? Comparar um dia leve com um dia pesado nunca diz nada. */
function renderBandRows(entries, formatLoad) {
  const host = $('#band-rows');
  host.innerHTML = '';

  INTENT_ORDER.forEach((key) => {
    const inBand = entries.filter((e) => e.band === key);
    if (!inBand.length) return;

    const avgLoad = inBand.reduce((a, e) => a + e.set.weightKg, 0) / inBand.length;
    const usesLoad = avgLoad > 0;
    const trend = usesLoad ? bandTrend(inBand) : null;
    const mark = trendMark(trend);
    const last = inBand[inBand.length - 1];

    const withPct = inBand.filter((e) => e.pctPr != null);
    const avgPct = withPct.length
      ? withPct.reduce((a, e) => a + e.pctPr, 0) / withPct.length
      : null;

    const row = document.createElement('div');
    row.className = 'pr-row band-row';
    row.innerHTML =
      '<span class="pr-label"><i class="band-dot" style="background:' + INTENTS[key].color + '"></i>' +
        INTENTS[key].label +
        (avgPct != null ? ' · ' + Math.round(avgPct) + '% médio' : '') +
        ' · ' + inBand.length + (inBand.length === 1 ? ' sessão' : ' sessões') + '</span>' +
      '<span class="pr-value">' + (usesLoad ? avgLoad.toFixed(1) + ' kg' : '—') + '</span>' +
      '<span class="pr-date">última ' + escapeHtml(formatLoad(last)) + ' · ' +
        '<b class="trend-' + mark.cls + '">' + mark.text + '</b></span>';
    host.appendChild(row);
  });

  if (host.children.length) {
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'A faixa vem da percentagem que escreveste no exercício; em branco, ' +
      'da carga contra o teu RM registado (tabela "Os meus RM") ou, sem RM, contra o ' +
      'teu melhor registo até à data. Menos de 4 sessões numa faixa não dá tendência fiável.';
    host.appendChild(note);
  }
}

/* Tabela com todos os movimentos de uma vez — responde a "estou a aumentar
 * pesos?" sem percorrer a lista de movimentos um a um. */
function renderLiftsTable(working, dateBySession) {
  const tbody = $('#lifts-table').querySelector('tbody');
  tbody.innerHTML = '';

  const byExercise = {};
  working.forEach((s) => {
    if (!byExercise[s.exerciseId]) byExercise[s.exerciseId] = [];
    byExercise[s.exerciseId].push(s);
  });

  const ids = Object.keys(byExercise);
  if (!ids.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="table-empty">Sem séries registadas.</td></tr>';
    return;
  }

  const rows = ids.map((id) => {
    const sets = byExercise[id];
    const loaded = sets.filter((s) => s.weightKg > 0);
    const useReps = loaded.length === 0;
    const source = useReps ? sets : loaded;

    const byDate = {};
    source.forEach((s) => {
      const d = dateBySession[s.sessionId];
      if (!d) return;
      const score = useReps ? s.reps : setE1rm(s);
      if (!byDate[d] || score > byDate[d].score) byDate[d] = { score: score, set: s };
    });

    const dates = Object.keys(byDate).sort();
    if (!dates.length) return null;

    let best = Math.max.apply(null, dates.map((d) => byDate[d].score));
    const bestSet = dates.map((d) => byDate[d]).reduce((a, b) => (b.score > a.score ? b : a)).set;
    let measured = !useReps && bestSet._kind === 'rm';
    // O RM registado é medido: é sempre ele o 1RM. Uma estimativa acima dele
    // só serve de aviso para testar (ver a tabela dos RM).
    const rmReg = useReps ? null : rmFor(id);
    if (rmReg) { best = rmReg; measured = true; }
    const lastDate = dates[dates.length - 1];
    const lastSet = byDate[lastDate].set;
    const days = Math.floor((Date.now() - new Date(lastDate + 'T00:00:00').getTime()) / 86400000);

    // Três últimas contra as três anteriores: reage a mudanças recentes
    // sem saltar por causa de uma sessão isolada.
    let trend = null;
    if (dates.length >= 4) {
      const scores = dates.map((d) => byDate[d].score);
      const recent = scores.slice(-3);
      const older = scores.slice(Math.max(0, scores.length - 6), scores.length - 3);
      if (older.length) {
        const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
        const o = avg(older);
        if (o) trend = ((avg(recent) - o) / o) * 100;
      }
    }

    // Movimentos sem carga mostram-se na sua unidade: a prancha é em
    // segundos, a bicicleta em calorias — não em "reps".
    const unit = UNITS[exerciseUnit(id)] || 'reps';
    return {
      name: exerciseName(id),
      best: useReps ? Math.round(best) + ' ' + unit : (measured ? '' : '≈') + best.toFixed(1),
      measured: measured,
      last: useReps ? lastSet.reps + ' ' + unit : lastSet.weightKg + ' kg',
      days: days,
      trend: trend
    };
  }).filter(Boolean);

  // Ordem por recência: o que treinaste ontem no topo, o abandonado no fundo.
  rows.sort((a, b) => a.days - b.days);

  rows.forEach((r) => {
    const mark = trendMark(r.trend);
    const stale = r.days > 30 ? ' class="stale"' : '';
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td' + stale + '>' + escapeHtml(r.name) + '</td>' +
      '<td>' + escapeHtml(r.best) + (r.measured ? ' <span class="rm-badge">RM</span>' : '') + '</td>' +
      '<td>' + escapeHtml(r.last) + '</td>' +
      '<td>' + (r.days === 0 ? 'hoje' : r.days + 'd') + '</td>' +
      '<td class="trend-' + mark.cls + '">' + mark.text + '</td>';
    tbody.appendChild(tr);
  });
}

function fillPrList(rows) {
  const prs = $('#strength-prs');
  prs.innerHTML = '';
  rows.forEach(([label, value, date]) => {
    const row = document.createElement('div');
    row.className = 'pr-row';
    row.innerHTML = '<span class="pr-label">' + label + '</span>' +
      '<span class="pr-value">' + escapeHtml(value) + '</span>' +
      '<span class="pr-date">' + (date ? (/^\d{4}-/.test(date) ? prettyDate(date) : escapeHtml(date)) : '') + '</span>';
    prs.appendChild(row);
  });
}

/* v31: o gráfico mostra a média de cada semana (pesagens soltas mexem ±1 kg
 * com água e sal e escondiam a tendência). As pesagens ficam na lista do Corpo. */
function renderWeightSection(body) {
  const points = weeklyWeightAverages(body).map((w) => ({ x: weekMondayISO(w.key), y: w.avg }));
  Chart.line($('#chart-weight'), points, { format: (v) => v.toFixed(1) + ' kg' });
}

/* Todas as medidas de uma vez. Com o selector, para comparar cintura e anca
 * era preciso alternar e guardar os números de cabeça — que é o contrário
 * do que um gráfico serve para fazer. */
function renderMeasureSection(body) {
  const host = $('#measures-host');
  host.innerHTML = '';

  let drawn = 0;

  Object.keys(MEASURE_LABELS).forEach((key) => {
    const points = body
      .filter((b) => b.measures && b.measures[key] != null)
      .map((b) => ({ x: b.date, y: b.measures[key] }))
      .sort((a, b) => a.x.localeCompare(b.x));

    // Medidas que nunca registaste não ocupam espaço.
    if (!points.length) return;

    const block = document.createElement('div');
    block.className = 'measure-block';

    const title = document.createElement('h3');
    title.className = 'measure-title';
    title.textContent = MEASURE_LABELS[key];
    block.appendChild(title);

    const chart = document.createElement('div');
    chart.className = 'chart-host';
    block.appendChild(chart);

    host.appendChild(block);
    Chart.line(chart, points, { format: (v) => v.toFixed(1) + ' cm' });
    drawn++;
  });

  if (!drawn) {
    host.innerHTML = '<p class="chart-empty">Regista medidas no separador Corpo para as veres aqui.</p>';
  }
}

function renderVolumeSection(allSets, dateBySession) {
  const byWeek = {};
  allSets.filter((s) => !s.warmup).forEach((s) => {
    const date = dateBySession[s.sessionId];
    if (!date) return;
    const key = weekKey(date);
    byWeek[key] = (byWeek[key] || 0) + (s.reps * s.weightKg);
  });

  const bars = Object.keys(byWeek).sort().slice(-12).map((k) => ({
    label: k.slice(5),          // "S23" em vez de "2026-S23"
    value: byWeek[k]
  }));

  Chart.bar($('#chart-volume'), bars, {
    format: (v) => Math.round(v).toLocaleString('pt-PT') + ' kg'
  });
}

/* Perfil cardíaco, lido uma vez e guardado para os cálculos de intensidade. */
let hrProfile = { maxHr: null, restHr: null, estimated: false };

async function loadHrProfile() {
  const maxHr = Number(await DB.getSetting('maxHr', 0)) || null;
  const restHr = Number(await DB.getSetting('restingHr', 0)) || null;
  const birthYear = Number(await DB.getSetting('birthYear', 0));

  // Tanaka: 208 − 0,7 × idade. Mais fiável que o velho 220 − idade, mas
  // continua a ser média populacional — o valor do Garmin é melhor.
  let estimated = false;
  let effectiveMax = maxHr;
  if (!effectiveMax && birthYear) {
    effectiveMax = Math.round(208 - 0.7 * (new Date().getFullYear() - birthYear));
    estimated = true;
  }

  hrProfile = { maxHr: effectiveMax, restHr: restHr, estimated: estimated };
  return hrProfile;
}

/* Percentagem da FC máxima. */
function pctMaxHr(avgHr) {
  if (!avgHr || !hrProfile.maxHr) return null;
  return (avgHr / hrProfile.maxHr) * 100;
}

/* Percentagem da reserva cardíaca (Karvonen). Descontar a FC de repouso
 * separa melhor sessões duras de sessões mornas do que a % da máxima. */
function pctReserve(avgHr) {
  if (!avgHr || !hrProfile.maxHr || !hrProfile.restHr) return null;
  const denom = hrProfile.maxHr - hrProfile.restHr;
  if (denom <= 0) return null;
  return ((avgHr - hrProfile.restHr) / denom) * 100;
}

function kcalPerMin(session) {
  if (!session || !session.calories || !session.durationMin) return null;
  return session.calories / session.durationMin;
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}

/* Semana ISO, para as barras baterem certo com a semana de treino. */
function weekKey(dateISO) {
  const d = new Date(dateISO + 'T00:00:00');
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7;          // segunda = 0
  target.setDate(target.getDate() - dayNr + 3); // quinta da mesma semana
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const diff = target - firstThursday;
  const week = 1 + Math.round(diff / (7 * 24 * 3600 * 1000));
  return target.getFullYear() + '-S' + String(week).padStart(2, '0');
}

/* ---------- Definições ---------- */

async function renderSettings() {
  const [sessions, sets, wods, body] = await Promise.all([
    DB.getSessions(), getAnnotatedSets(), DB.getAllWods(), DB.getBodyMetrics()
  ]);

  $('#app-version').textContent = 'Versão ' + APP_VERSION;
  $('#stat-line').textContent =
    sessions.length + ' sessões · ' + sets.length + ' séries · ' +
    wods.length + ' WODs · ' + body.length + ' medições';

  const last = await DB.getSetting('lastBackupAt', null);
  $('#last-backup-line').textContent = last
    ? 'Última exportação: ' + prettyDate(last.slice(0, 10))
    : 'Nunca exportaste. Faz uma cópia agora.';

  const interval = await DB.getSetting('backupIntervalDays', 14);
  $('#f-backup-interval').value = String(interval);

  $('#p-height').value = await DB.getSetting('heightCm', '') || '';
  $('#p-birthyear').value = await DB.getSetting('birthYear', '') || '';
  $('#p-sex').value = await DB.getSetting('sex', '') || '';
  $('#p-maxhr').value = await DB.getSetting('maxHr', '') || '';
  $('#p-resthr').value = await DB.getSetting('restingHr', '') || '';
  $('#p-weekly-target').value = String(weeklyTarget);
  $('#p-weekly-target2').value = String(weeklyTarget2);
  renderPresetList();
  const goalWeight = await DB.getSetting('goalWeight', null);
  const kcalFields = [['#p-diet-train', 'dietKcalTrain'], ['#p-diet-rest', 'dietKcalRest'],
    ['#p-maint-train', 'maintKcalTrain'], ['#p-maint-rest', 'maintKcalRest']];
  for (const [sel, key] of kcalFields) {
    const v = await DB.getSetting(key, null);
    $(sel).value = v != null ? v : '';
  }
  $('#p-calibrate').checked = !!(await DB.getSetting('calibrateMaint', true));
  $('#p-goal-weight').value = goalWeight != null ? goalWeight : '';
  $('#p-offplan').value = String(await DB.getSetting('offPlanKcal', 0));
  await renderDietCalcHint();

  await loadHrProfile();
  $('#hr-hint').textContent = hrProfile.maxHr
    ? (hrProfile.estimated
        ? 'A usar ' + hrProfile.maxHr + ' bpm, estimado pela tua idade. O Garmin dá-te o valor real — vale a pena substituir.'
        : 'A usar ' + hrProfile.maxHr + ' bpm.' + (hrProfile.restHr ? '' : ' A FC de repouso é opcional, mas afina os cálculos de esforço.'))
    : 'Vai buscar os dois valores ao Garmin Connect. Sem a FC máxima não há cálculo de esforço.';

  await renderDriveStatus();
  renderCatalog();
}

/* ---------- Google Drive ---------- */

async function renderDriveStatus() {
  const status = $('#drive-status');
  const auto = await DB.getSetting('driveAuto', false);
  $('#f-drive-auto').checked = !!auto;

  if (!Drive.configured()) {
    status.textContent = 'Falta colar o Client ID no ficheiro js/drive.js.';
    $('#btn-drive-backup').disabled = true;
    $('#btn-drive-restore').disabled = true;
    $('#f-drive-auto').disabled = true;
    return;
  }

  $('#btn-drive-backup').disabled = false;
  $('#btn-drive-restore').disabled = false;
  $('#f-drive-auto').disabled = false;

  const last = await DB.getSetting('lastDriveBackupAt', null);
  status.textContent = last
    ? 'Última cópia no Drive: ' + prettyDate(last.slice(0, 10))
    : 'Ainda não há cópia no Drive.';
}

async function doDriveBackup(silent) {
  try {
    if (!silent) toast('A enviar para o Drive…');
    await Drive.backup();
    await renderDriveStatus();
    await refreshBackupState();
    toast('Cópia enviada para o Drive');
    return true;
  } catch (err) {
    console.error(err);
    // Em silêncio não vale a pena incomodar: o botão manual continua lá.
    if (!silent) toast('Falhou: ' + err.message);
    return false;
  }
}

async function doDriveRestore() {
  if (!confirm('Trazer a cópia do Drive e juntar aos dados actuais?')) return;
  try {
    toast('A descarregar…');
    const result = await Drive.restore();

    exercises = await DB.getExercises();
    indexExercises();
    refreshExercisePickers();
    await loadDiet();
    await renderSessionList();
    await renderBodyList();
    await renderDietGrid();
    await renderSettings();

    toast(result.sessions + ' sessões e ' + result.bodyMetrics + ' medições restauradas' +
      (result.skipped ? ' · ' + result.skipped + ' mais recentes cá ficaram' : ''));
  } catch (err) {
    console.error(err);
    toast('Falhou: ' + err.message);
  }
}

/* Corre ao abrir a app: se o prazo passou e há autorização válida guardada,
 * a cópia sobe sozinha. Se a autorização já expirou, falha em silêncio e
 * o aviso encarnado aparece para carregares no botão. */
async function maybeAutoBackup() {
  if (!Drive.configured()) return;
  if (!await DB.getSetting('driveAuto', false)) return;

  const interval = Number(await DB.getSetting('backupIntervalDays', 14));
  if (!interval) return;

  const last = await DB.getSetting('lastDriveBackupAt', null);
  if (last) {
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
    if (days < interval) return;
  }

  const sessions = await DB.getSessions();
  if (!sessions.length) return;   // nada para copiar

  await doDriveBackup(true);
}

function renderCatalog() {
  const host = $('#catalog-list');
  host.innerHTML = '';
  const q = $('#cat-search').value.trim();
  const groups = exGrouped(q ? exSearch(q) : exercises);
  if (!groups.length) host.innerHTML = '<p class="hint">Nenhum movimento com esse nome.</p>';
  groups.forEach((g) => {
    const box = document.createElement('details');
    box.className = 'catalog-group';
    box.dataset.group = g.key;
    box.open = !!q || catalogOpen.has(g.key);
    box.innerHTML = '<summary>' + escapeHtml(g.label) + ' <small>' + g.items.length + '</small></summary>';
    box.addEventListener('toggle', () => { if (!q) catalogOpen[box.open ? 'add' : 'delete'](g.key); });
    host.appendChild(box);
    g.items.forEach((e) => box.appendChild(catalogRow(e)));
  });
}

const catalogOpen = new Set();   // grupos abertos, para não fecharem ao apagar um movimento
const UNIT_LABELS = { reps: 'repetições', cal: 'calorias', m: 'metros', s: 'segundos' };

function catalogRow(e) {
    const row = document.createElement('div');
    row.className = 'catalog-row';

    const name = document.createElement('span');
    name.className = 'catalog-name';
    name.textContent = exerciseName(e.id);

    const cat = document.createElement('span');
    cat.className = 'catalog-cat';
    cat.textContent = UNIT_LABELS[e.unit || 'reps'] || e.unit;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'set-remove';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Apagar ' + e.name);
    del.addEventListener('click', async () => {
      const used = await DB.countSetsForExercise(e.id);
      if (used > 0) {
        return toast('Tem ' + used + ' séries gravadas. Não pode ser apagado.');
      }
      const inWods = (await DB.getAllWods()).filter((w) => (w.movements || []).some((m) => m.exerciseId === e.id)).length;
      if (inWods) return toast('Está em ' + inWods + (inWods === 1 ? ' WOD gravado' : ' WODs gravados') + '. Não pode ser apagado.');
      await DB.deleteExercise(e.id);
      exercises = await DB.getExercises();
      indexExercises();
      refreshExercisePickers();
      renderCatalog();
      toast('Movimento apagado');
    });

    row.appendChild(name);
    row.appendChild(cat);
    row.appendChild(del);
    return row;
}

async function refreshBackupState() {
  const interval = Number(await DB.getSetting('backupIntervalDays', 14));
  const banner = $('#backup-banner');

  if (!interval) { banner.hidden = true; return; }

  const last = await DB.getSetting('lastBackupAt', null);
  if (!last) {
    $('#backup-banner-text').textContent = 'Nunca fizeste uma cópia dos dados.';
    banner.hidden = false;
    return;
  }

  const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
  if (days >= interval) {
    $('#backup-banner-text').textContent = 'Última cópia há ' + days + ' dias.';
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

async function exportJSON() {
  const payload = await DB.exportAll();
  downloadFile(
    JSON.stringify(payload, null, 2),
    'treino-' + todayISO() + '.json',
    'application/json'
  );
  await DB.setSetting('lastBackupAt', new Date().toISOString());
  await refreshBackupState();
  toast('Exportado');
}

async function importJSON(file) {
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    if (payload.app && payload.app !== 'treino') {
      return toast('Este ficheiro é de outra app.');
    }
    const result = await DB.importAll(payload);

    exercises = await DB.getExercises();
    indexExercises();
    refreshExercisePickers();
    await loadDiet();
    await renderSessionList();
    await renderBodyList();
    await renderDietGrid();
    await renderSettings();

    toast(result.sessions + ' sessões e ' + result.bodyMetrics + ' medições importadas' +
      (result.skipped ? ' · ' + result.skipped + ' mais recentes cá ficaram' : ''));
  } catch (err) {
    console.error(err);
    toast('Ficheiro inválido: ' + err.message);
  }
}

/* CSV com ponto e vírgula e BOM — é o que o Excel português lê sem perguntar nada. */
function toCSV(headers, rows) {
  const esc = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [headers.join(';')];
  rows.forEach((r) => lines.push(r.map(esc).join(';')));
  return '\ufeff' + lines.join('\r\n');
}

async function exportCSV(kind) {
  const [sessions, sets, wods, body] = await Promise.all([
    DB.getSessions(), getAnnotatedSets(), DB.getAllWods(), DB.getBodyMetrics()
  ]);
  const dateBySession = {};
  sessions.forEach((s) => { dateBySession[s.id] = s.date; });

  let csv, name;

  if (kind === 'sessions') {
    name = 'sessoes';
    csv = toCSV(
      ['data', 'duracao_min', 'calorias', 'fc_media', 'notas'],
      sessions.map((s) => [s.date, s.durationMin, s.calories, s.avgHr, s.notes])
    );
  } else if (kind === 'sets') {
    name = 'series';
    const rows = sets
      .map((s) => ({ s: s, date: dateBySession[s.sessionId] }))
      .filter((r) => r.date)
      .sort((a, b) => a.date.localeCompare(b.date) || a.s.order - b.s.order);
    csv = toCSV(
      ['data', 'movimento', 'ordem', 'reps', 'carga_kg', 'pct_pr', 'aquecimento', 'volume_kg', 'e1rm_kg'],
      rows.map((r) => [
        r.date, exerciseName(r.s.exerciseId), r.s.order, r.s.reps, r.s.weightKg,
        r.s.pctPr != null ? r.s.pctPr : '',
        r.s.warmup ? 'sim' : 'nao',
        (r.s.reps * r.s.weightKg).toFixed(1),
        r.s.warmup ? '' : setE1rm(r.s).toFixed(1)
      ])
    );
  } else if (kind === 'wods') {
    name = 'wods';
    const rows = wods
      .map((w) => ({ w: w, date: dateBySession[w.sessionId] }))
      .filter((r) => r.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    csv = toCSV(
      ['data', 'nome', 'formato', 'tempo_seg', 'concluiu', 'cap_min', 'reps_feitas',
       'rondas', 'reps_extra', 'movimentos', 'escala', 'descricao'],
      rows.map((r) => [
        r.date, r.w.name, r.w.format, r.w.timeSec,
        r.w.finished === false ? 'nao' : 'sim', r.w.capMin, r.w.repsDone,
        r.w.rounds, r.w.extraReps, movementsText(r.w), r.w.scaling, r.w.description
      ])
    );
  } else {
    name = 'corpo';
    // A marcação do plano vai na mesma folha: é a mesma linha temporal
    // e evita andar a cruzar dois ficheiros à mão no Excel.
    csv = toCSV(
      ['data', 'peso_kg', 'massa_gorda_pct', 'cintura_cm', 'anca_cm', 'peito_cm',
       'braco_dto_cm', 'coxa_dta_cm', 'pescoco_cm', 'plano_alimentar', 'notas'],
      body.slice().sort((a, b) => a.date.localeCompare(b.date)).map((b) => {
        const m = b.measures || {};
        const diet = dietStatus(b.date);
        return [b.date, b.weightKg, b.bodyFatPct, m.waist, m.hip, m.chest,
          m.armR, m.thighR, m.neck,
          diet === true ? 'cumpri' : diet === false ? 'nao cumpri' : '', b.notes];
      })
    );
  }

  downloadFile(csv, 'treino-' + name + '-' + todayISO() + '.csv', 'text/csv;charset=utf-8');
  toast('CSV exportado');
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Sem o atraso, o Android por vezes cancela a transferência a meio.
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function wipeEverything() {
  if (!confirm('Isto apaga sessões, séries, WODs, medições e catálogo. Tens uma exportação recente?')) return;
  if (!confirm('Confirmas mesmo? Não há forma de desfazer.')) return;

  await DB.clearAllData();
  exercises = await DB.seedExercisesIfEmpty();
  indexExercises();
  refreshExercisePickers();
  await loadDiet();
  await renderSessionList();
  await renderBodyList();
  await renderDietGrid();
  await renderSettings();
  toast('Tudo apagado');
}

/* ---------- Eventos ---------- */

function bindEvents() {
  document.querySelectorAll('.tab').forEach((t) => {
    t.addEventListener('click', () => switchTab(t.dataset.target));
  });
  bindSwipe();

  // Sessões
  $('#btn-new-session').addEventListener('click', () => openEditor(null));
  $('#btn-cancel').addEventListener('click', () => { editor = null; switchTab('treino'); });
  $('#btn-save').addEventListener('click', saveEditor);
  $('#btn-delete').addEventListener('click', removeSession);
  $('#f-wod-format').addEventListener('change', refreshWodFields);

  ['#f-wod-cap', '#f-wod-min', '#f-wod-sec'].forEach((sel) => {
    $(sel).addEventListener('input', refreshWodFields);
    $(sel).addEventListener('change', checkWodCap);
  });
  ['#f-wod-rounds', '#f-wod-extra', '#f-wod-rounds-planned'].forEach((sel) => $(sel).addEventListener('input', refreshWodNote));
  document.querySelectorAll('#wod-finish .seg').forEach((b) => {
    b.addEventListener('click', () => setWodCapped(b.dataset.capped === '1'));
  });

  document.querySelectorAll('#wod-scaling .seg').forEach((b) => {
    b.addEventListener('click', () => setWodScaling(b.dataset.scaling));
  });

  $('#btn-exercise-pick').addEventListener('click', () => openPicker({
    title: 'Exercício de força', onPick: ([id]) => addGroup(id)
  }));
  $('#cat-search').addEventListener('input', renderCatalog);

  // Corpo
  $('#btn-new-body').addEventListener('click', () => openBodyEditor(null));

  $('#diet-prev').addEventListener('click', () => {
    dietMonth.month -= 1;
    if (dietMonth.month < 0) { dietMonth.month = 11; dietMonth.year -= 1; }
    renderDietGrid();
  });
  $('#diet-next').addEventListener('click', () => {
    dietMonth.month += 1;
    if (dietMonth.month > 11) { dietMonth.month = 0; dietMonth.year += 1; }
    renderDietGrid();
  });
  $('#btn-body-cancel').addEventListener('click', () => { bodyEditor = null; switchTab('corpo'); });
  $('#btn-body-save').addEventListener('click', saveBodyEditor);
  $('#btn-body-delete').addEventListener('click', removeBodyMetric);

  // Evolução
  $('#ev-exercise').addEventListener('change', renderEvolution);

  document.querySelectorAll('#lens-picker .seg').forEach((b) => {
    b.addEventListener('click', () => {
      currentLens = b.dataset.lens;
      renderEvolution();
    });
  });

  $('#period-select').addEventListener('change', (ev) => {
    currentPeriodDays = Number(ev.target.value);
    renderEvolution();
  });

  // Definições
  $('#btn-export-json').addEventListener('click', exportJSON);
  $('#btn-banner-backup').addEventListener('click', exportJSON);
  $('#btn-import-json').addEventListener('click', () => $('#file-import').click());
  $('#file-import').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    if (file) importJSON(file);
    ev.target.value = '';   // permite reimportar o mesmo ficheiro
  });
  $('#f-backup-interval').addEventListener('change', async (ev) => {
    await DB.setSetting('backupIntervalDays', Number(ev.target.value));
    await refreshBackupState();
  });
  $('#btn-csv-sessions').addEventListener('click', () => exportCSV('sessions'));
  $('#btn-csv-sets').addEventListener('click', () => exportCSV('sets'));
  $('#btn-csv-wods').addEventListener('click', () => exportCSV('wods'));
  $('#btn-csv-body').addEventListener('click', () => exportCSV('body'));
  $('#btn-cat-add').addEventListener('click', async () => {
    const name = $('#f-cat-name').value.trim();
    if (!name) return toast('Escreve o nome do movimento.');
    await DB.addExercise(name, $('#f-cat-category').value, $('#f-cat-unit').value);
    exercises = await DB.getExercises();
    indexExercises();
    refreshExercisePickers();
    renderCatalog();
    $('#f-cat-name').value = '';
    toast('Movimento criado');
  });
  $('#btn-wipe').addEventListener('click', wipeEverything);

  // Perfil
  $('#p-height').addEventListener('change', (ev) =>
    DB.setSetting('heightCm', numOrNull(ev.target.value)));
  $('#p-birthyear').addEventListener('change', (ev) =>
    DB.setSetting('birthYear', numOrNull(ev.target.value)));
  $('#p-sex').addEventListener('change', (ev) =>
    DB.setSetting('sex', ev.target.value));
  $('#p-maxhr').addEventListener('change', async (ev) => {
    await DB.setSetting('maxHr', numOrNull(ev.target.value));
    await renderSettings();
  });
  $('#p-resthr').addEventListener('change', async (ev) => {
    await DB.setSetting('restingHr', numOrNull(ev.target.value));
    await renderSettings();
  });
  $('#p-weekly-target').addEventListener('change', async (ev) => {
    weeklyTarget = Number(ev.target.value);
    await DB.setSetting('weeklyTarget', weeklyTarget);
    toast('Alvo do Treino 1: ' + weeklyTarget + ' por semana');
  });
  $('#p-weekly-target2').addEventListener('change', async (ev) => {
    weeklyTarget2 = Number(ev.target.value);
    await DB.setSetting('weeklyTarget2', weeklyTarget2);
    toast('Alvo do Treino 2: ' + weeklyTarget2 + ' por semana');
  });
  bindPresetEvents();
  bindLibraryEvents();
  bindTimerEvents();
  bindDashEvents();
  bindCondEvents();
  bindProgressEvents();
  bindPasteEvents();
  bindBridgeEvents();
  bindHrEvents();
  bindNutriEvents();
  [['#p-diet-train', 'dietKcalTrain'], ['#p-diet-rest', 'dietKcalRest'],
   ['#p-maint-train', 'maintKcalTrain'], ['#p-maint-rest', 'maintKcalRest']].forEach(([sel, key]) => {
    $(sel).addEventListener('change', async (ev) => {
      await DB.setSetting(key, numOrNull(ev.target.value));
      await loadDietPlan();
      renderDietGrid();
      await renderDietCalcHint();
    });
  });
  $('#p-calibrate').addEventListener('change', async (ev) => {
    await DB.setSetting('calibrateMaint', ev.target.checked);
    await renderDietCalcHint();
  });
  $('#p-goal-weight').addEventListener('change', (ev) =>
    DB.setSetting('goalWeight', numOrNull(ev.target.value)));
  $('#p-offplan').addEventListener('change', (ev) =>
    DB.setSetting('offPlanKcal', Number(ev.target.value)));

  bindRmEvents();

  // Simulação de composição corporal (lente Força): só redesenha.
  $('#sim-w').addEventListener('input', (ev) => {
    potentialSim.weight = Number(ev.target.value);
    drawPotential();
  });
  $('#sim-f').addEventListener('input', (ev) => {
    potentialSim.fat = Number(ev.target.value);
    drawPotential();
  });
  document.querySelectorAll('[data-sim]').forEach((b) => {
    b.addEventListener('click', () => simPreset(b.dataset.sim));
  });

  // Plano activo: perda ou manutenção. Muda as calorias de cada dia e a previsão.
  document.querySelectorAll('#diet-mode .seg').forEach((b) => {
    b.addEventListener('click', async () => {
      await DB.setSetting('dietMode', b.dataset.mode);
      await loadDietPlan();
      renderDietGrid();
      toast(b.dataset.mode === 'maint' ? 'Plano: manutenção' : 'Plano: perda de peso');
    });
  });

  // Botão central da barra: o atalho mais usado da app.
  $('#btn-fab').addEventListener('click', () => openEditor(null));
  $('#btn-goto-body').addEventListener('click', () => openBodyEditor(null));

  // Atalhos do Resumo para as outras lentes.
  document.querySelectorAll('[data-goto-lens]').forEach((b) => {
    b.addEventListener('click', () => {
      currentLens = b.dataset.gotoLens;
      renderEvolution();
      window.scrollTo(0, 0);
    });
  });

  // Previsão de peso: os controlos só redesenham, não voltam à base de dados.
  $('#fx-p').addEventListener('input', (ev) => {
    forecastState.p = Number(ev.target.value);
    drawForecast();
  });
  $('#fx-spw').addEventListener('input', (ev) => {
    forecastState.spw = Number(ev.target.value);
    drawForecast();
  });
  document.querySelectorAll('#fx-weeks .seg').forEach((b) => {
    b.addEventListener('click', () => {
      forecastState.weeks = Number(b.dataset.weeks);
      drawForecast();
    });
  });
  document.querySelectorAll('#fx-int .seg').forEach((b) => {
    b.addEventListener('click', () => {
      forecastState.intensity = Number(b.dataset.int);
      drawForecast();
    });
  });
  $('#fx-reset').addEventListener('click', resetForecastState);

  // Google Drive
  $('#btn-drive-backup').addEventListener('click', async () => {
    // Primeiro carregar pede autorização; a partir daí é silencioso.
    try {
      if (!await DB.getSetting('lastDriveBackupAt', null)) await Drive.connect();
    } catch (err) {
      return toast('Autorização falhou: ' + err.message);
    }
    doDriveBackup(false);
  });

  $('#btn-drive-restore').addEventListener('click', async () => {
    try {
      if (!await DB.getSetting('lastDriveBackupAt', null)) await Drive.connect();
    } catch (err) {
      return toast('Autorização falhou: ' + err.message);
    }
    doDriveRestore();
  });

  $('#f-drive-auto').addEventListener('change', async (ev) => {
    if (ev.target.checked) {
      try {
        await Drive.connect();
      } catch (err) {
        ev.target.checked = false;
        return toast('Autorização falhou: ' + err.message);
      }
    }
    await DB.setSetting('driveAuto', ev.target.checked);
    toast(ev.target.checked ? 'Cópia automática ligada' : 'Cópia automática desligada');
  });
}

function addGroup(exerciseId) {
  // Se o exercício já está na sessão, acrescenta uma série ao grupo existente.
  const existing = editor.groups.find((g) => g.exerciseId === exerciseId);
  if (existing) {
    const last = existing.sets[existing.sets.length - 1];
    existing.sets.push(last
      ? { reps: last.reps, weightKg: last.weightKg, warmup: false }
      : { reps: null, weightKg: null, warmup: false });
  } else {
    editor.groups.push({
      exerciseId: exerciseId,
      pctPr: null,
      sets: [{ reps: null, weightKg: null, warmup: false }]
    });
  }
  renderGroups();
}

/* ---------- Utilitários ---------- */

function numOrNull(value) {
  if (value === '' || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function todayISO() {
  return isoOf(new Date());
}

function isoOf(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/* Sexta-feira mais recente, hoje inclusive. */
function lastFridayISO() {
  const d = new Date();
  const back = (d.getDay() - 5 + 7) % 7;
  d.setDate(d.getDate() - back);
  return isoOf(d);
}

function prettyDate(iso) {
  const [y, m, day] = String(iso).split('-');
  return day + ' ' + MONTHS_PT[Number(m) - 1].toLowerCase() + ' ' + y;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function registerServiceWorker() {
  // Só funciona em http/https. Aberto do disco, é ignorado sem erro visível.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
