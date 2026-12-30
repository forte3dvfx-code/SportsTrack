/* progress.js — v34: avaliar o progresso e registar com menos trabalho.
 *
 *  - Esforço percebido (RPE 1–10) em cada sessão; carga = RPE × minutos.
 *    Quando o relógio e o RPE discordam muito, a linha avisa.
 *  - Corrida: ritmo por km, melhor 5 km e "5 km equivalente" (Riegel) para
 *    comparar corridas de outras distâncias.
 *  - Repetir o último Treino 1 / Treino 2 (o plano, sem os resultados).
 *  - Resumo da semana, num painel que sobe (domingo à noite ou num toque).
 *  - Objetivos com prazo (peso ou levantamento): ritmo preciso vs ritmo atual.
 *  - Importar o CSV de atividades do Garmin Connect (só o ficheiro, offline).
 *  - Pedir ao browser armazenamento persistente.
 *
 * Carregado depois do cond.js e antes do app.js. */

/* ---------- Esforço percebido (RPE) ---------- */

const RPE_WORDS = ['', 'muito leve', 'muito leve', 'leve', 'leve', 'moderado', 'moderado',
  'duro', 'muito duro', 'quase máximo', 'máximo'];
const RPE_HINT = '1–4 leve · 5–6 moderado · 7–8 duro · 9–10 máximo';

function setEditorRpe(v) {
  editor.rpe = v ? Number(v) : null;
  document.querySelectorAll('#f-rpe button').forEach((b) => {
    const on = Number(b.dataset.rpe) === editor.rpe;
    b.classList.toggle('is-active', on);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(on));
  });
  const h = $('#f-rpe-hint');
  if (h) h.textContent = editor.rpe ? editor.rpe + '/10 · ' + RPE_WORDS[editor.rpe] : RPE_HINT;
}

/* RPE no mesmo degrau do índice: 0 leve, 1 moderado, 2 duro, 3 máximo. */
function rpeLevel(r) {
  if (!r) return null;
  return r <= 4 ? 0 : r <= 6 ? 1 : r <= 8 ? 2 : 3;
}

/* Carga pelo esforço (Foster): RPE × minutos. Funciona sem relógio. */
function sessionSrpe(s) {
  return s && s.rpe && s.durationMin ? s.rpe * s.durationMin : null;
}

function rpeMismatchHtml(r) {
  if (!r.rpe || r.lv == null) return '';
  const lr = rpeLevel(r.rpe);
  if (Math.abs(lr - r.lv) < 2) return '';
  return '<span class="crow-flag">' + dIcon('bolt') + 'Relógio: ' + INT_LEVELS[r.lv].label.toLowerCase() +
    ' · tu: ' + r.rpe + '/10' + (lr > r.lv ? ' (cansaço?)' : ' (mais em forma?)') + '</span>';
}

function rpeLineHtml(cur, prev) {
  const avg = (list) => avgOfRows(list, (r) => r.rpe);
  const a = avg(cur), b = avg(prev);
  if (a == null) return '<div class="cmini rpe-line">Marca o esforço (1–10) no registo para o comparares com o relógio.</div>';
  const off = cur.filter((r) => rpeMismatchHtml(r)).length;
  return '<div class="cmini rpe-line">Esforço que marcaste: <b>' + kgTxt(a, 1) + '</b>/10' +
    (b != null ? ' · antes ' + kgTxt(b, 1) + ' ' + deltaChip(a - b, '', null, 1) : '') +
    (off ? ' · <b>' + off + '</b> ' + (off === 1 ? 'sessão em que o relógio discorda' : 'sessões em que o relógio discorda') : '') + '</div>';
}

function rpeAvgTile(cur, prev) {
  const avg = (list) => {
    const v = list.map((s) => s.rpe).filter(Boolean);
    return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
  };
  const a = avg(cur), b = avg(prev);
  return tile({
    icon: 'target',
    value: a != null ? kgTxt(a, 1) : '—', unit: '/10',
    label: 'Esforço médio (RPE)',
    sub: a == null ? 'Marca o esforço no registo de cada sessão.'
      : 'antes ' + (b != null ? kgTxt(b, 1) + ' ' + deltaChip(a - b, '', null, 1) : '—')
  });
}

/* ---------- Corrida ---------- */

function fmtClock(sec) {
  if (sec == null || !isFinite(sec)) return '—';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

function fmtPace(secPerKm) { return secPerKm ? fmtClock(secPerKm) + '/km' : '—'; }

/* Diferença em segundos, com sinal: menos tempo é melhor. */
function secChip(d) {
  if (d == null || !isFinite(d)) return '<span class="dchip is-none">—</span>';
  const r = Math.round(d);
  if (!r) return '<span class="dchip is-flat">igual</span>';
  return '<span class="dchip ' + (r < 0 ? 'is-good' : 'is-bad') + '">' + (r < 0 ? '−' : '+') + fmtClock(Math.abs(r)) + '</span>';
}

/* Pausas de uma corrida por séries, em segundos: '10 × 200 m, rest 45"' são
 * 450 s. Lê-se do esquema de cada movimento. */
function runRest(wods) {
  let rest = 0;
  wods.forEach((w) => (w.movements || []).forEach((m) => {
    const t = String(m.scheme || '').match(/(\d+) × \d+ m\b\D*(\d+)(["'])/);
    if (t) rest += Number(t[1]) * Number(t[2]) * (t[3] === "'" ? 60 : 1);
  }));
  return rest;
}

function runInfo(r) {
  let dist = 0, time = null;
  r.wods.forEach((w) => {
    (w.movements || []).forEach((m) => { const t = movementTotal(w, m); if (t) dist += t; });
    if (time == null && w.timeSec) time = w.timeSec;
  });
  const approx = time == null;
  if (approx && r.dur) time = r.dur * 60;   // sem tempo no WOD, a duração da sessão
  if (!dist || !time) return null;
  // Por séries: tira as pausas do tempo. Se o que sobra não é um ritmo possível
  // (menos de 2:30/km), é porque anotaste só o tempo a correr.
  let rest = runRest(r.wods);
  const series = rest > 0;
  if (rest && (time - rest) / (dist / 1000) < 150) rest = 0;
  time -= rest;
  return {
    r, dist, time, approx, series, rest,
    pace: time / (dist / 1000),
    // Riegel: T2 = T1 × (D2/D1)^1,06. Compara corridas de distâncias diferentes.
    eq5k: time * Math.pow(5000 / dist, 1.06),
    is5k: Math.abs(dist - 5000) <= 250
  };
}

function runCardHtml(runs) {
  const list = runs.map(runInfo).filter(Boolean).sort((a, b) => b.r.s.date.localeCompare(a.r.s.date));
  if (!list.length) return '';
  // O 5 km e o equivalente só saem de corridas seguidas: com pausas pelo meio
  // corre-se mais depressa do que se aguentava.
  const cont = list.filter((x) => !x.series);
  const real5k = cont.filter((x) => x.is5k);
  const best5k = real5k.length ? real5k.reduce((b, x) => (x.time < b.time ? x : b)) : null;
  const bestEq = cont.length ? cont.reduce((b, x) => (x.eq5k < b.eq5k ? x : b)) : null;
  const last = list[0], lastC = cont[0];
  const prev3 = cont.slice(1, 4);
  const prevEq = prev3.length ? prev3.reduce((a, x) => a + x.eq5k, 0) / prev3.length : null;

  const today = todayISO();
  const a0 = addDaysISO(today, -27), b0 = addDaysISO(today, -55), b1 = addDaysISO(today, -28);
  const cur = list.filter((x) => x.r.s.date >= a0), prev = list.filter((x) => x.r.s.date >= b0 && x.r.s.date <= b1);
  const km = (l) => l.reduce((a, x) => a + x.dist, 0) / 1000;
  const pace = (l) => (l.length ? l.reduce((a, x) => a + x.time, 0) / km(l) : null);
  const steady = (l) => l.filter((x) => !x.series);
  const pNow = pace(steady(cur)), pPrev = pace(steady(prev));
  const stat = (label, val, chip) => '<div class="cstat"><span>' + label + '</span><b>' + val + '</b>' + chip + '</div>';
  const summary = '<div class="cstats">' +
    stat('Corridas', cur.length, deltaChip(cur.length - prev.length, '', 'up', 0)) +
    stat('Distância', kgTxt(km(cur), 1) + '<small>km</small>', deltaChip(km(cur) - km(prev), '', 'up', 1)) +
    stat('Ritmo', pNow ? fmtClock(pNow) : '—', pNow && pPrev ? secChip(pNow - pPrev) : '<span class="dchip is-none">—</span>') +
    stat('FC média', avgOfRows(cur.map((x) => x.r), (r) => r.pct) != null ? Math.round(avgOfRows(cur.map((x) => x.r), (r) => r.pct)) + '<small>%</small>' : '—', '') +
    '</div>';

  condCache['kind-corrida'] = {
    pts: cont.slice(0, 20).reverse().map((x) => ({ x: x.r.s.date, y: x.pace })),
    format: (v) => fmtPace(v)
  };

  const rowsHtml = list.slice(0, 15).map((x) =>
    '<div class="crow"><div class="crow-main"><b>' + kgTxt(x.dist / 1000, 2) + ' km em ' + fmtClock(x.time) + (x.approx ? ' ≈' : '') + '</b>' +
    '<span>' + prettyDate(x.r.s.date).toLowerCase() + ' · ' + fmtPace(x.pace) + (x.series ? ' a correr' + (x.rest ? ', sem ' + Math.round(x.rest / 60) + ' min de pausas' : '') : '') +
    (x.r.pct ? ' · ' + Math.round(x.r.pct) + '% FCmáx' : '') + (x.r.rpe ? ' · RPE ' + x.r.rpe : '') + '</span></div>' +
    '<div class="crow-val">' + (x.series ? '<span class="dchip is-flat">séries</span>'
      : '<span class="crow-idx">' + fmtClock(x.eq5k) + '</span><span class="dchip is-flat">5 km eq.</span>') + '</div></div>'
  ).join('');

  return xcard({
    id: 'kind-corrida', cls: 'xc-kind', icon: 'trend',
    title: 'Corrida',
    meta: list.length + (list.length === 1 ? ' corrida' : ' corridas') + ' · ' + (best5k ? 'melhor 5 km' : bestEq ? 'melhor 5 km equivalente' : 'ritmo da última, por séries'),
    value: fmtClock(best5k ? best5k.time : bestEq ? bestEq.eq5k : last.pace), unit: best5k ? '5 km' : bestEq ? '5 km eq.' : '/km',
    chip: prevEq ? secChip(lastC.eq5k - prevEq) : '',
    summary: summary + '<div class="cmini">Última: <b>' + kgTxt(last.dist / 1000, 2) + ' km em ' + fmtClock(last.time) + '</b> · ' +
      fmtPace(last.pace) + (last.series ? ' a correr, por séries' : ' · 5 km eq. ' + fmtClock(last.eq5k) + (prevEq ? ' vs média das 3 anteriores ' + secChip(last.eq5k - prevEq) : '')) + '</div>',
    body: '<div class="xc-chart" data-chart-host></div><p class="xc-cap">Ritmo por km nas corridas seguidas (mais baixo = mais rápido)</p>' + rowsHtml +
      '<p class="hint">5 km equivalente: o tempo que farias em 5 km ao mesmo esforço (fórmula de Riegel). Serve para comparar ' +
      'uma corrida de 3 ou 8 km com o teu 5 km. ≈ = sem o tempo da corrida, usa a duração da sessão. ' +
      'Nas corridas por séries as pausas saem do tempo e não contam para o 5 km.</p>'
  });
}

/* ---------- Repetir o último Treino 1 / Treino 2 ---------- */

let qrLast = {};   // slot → { session, sets, wods }

function renderQuickRepeat(details) {
  const host = $('#quick-repeat');
  if (!host) return;
  qrLast = {};
  details.forEach((d) => {
    const slot = sessionSlot(d.session);
    if (!d.sets.length && !d.wods.length) return;   // só métricas: nada para repetir
    if (!qrLast[slot] || d.session.date > qrLast[slot].session.date) qrLast[slot] = d;
  });
  host.innerHTML = [1, 2].filter((k) => qrLast[k]).map((k) => {
    const d = qrLast[k];
    const what = (d.wods[0] && d.wods[0].name) ||
      (d.sets.length ? Array.from(new Set(d.sets.map((s) => exerciseName(s.exerciseId)))).slice(0, 2).join(' + ') : 'Treino');
    return '<button type="button" class="qr-btn" data-repeat-slot="' + k + '">' + dIcon('repeat') +
      '<span><b>Repetir T' + k + '</b><small>' + escapeHtml(what) + ' · ' + prettyDate(d.session.date).toLowerCase() + '</small></span></button>';
  }).join('');
  host.hidden = !host.innerHTML;
}

/* Abre um registo novo com o plano do último treino desse slot: os mesmos
 * exercícios, séries e cargas, e o WOD com a prescrição. Os resultados
 * (tempo, rondas), as métricas e o RPE ficam por preencher. */
async function repeatLast(slot) {
  const d = qrLast[slot];
  if (!d) return;
  await openEditor(null);
  setEditorSlot(slot);
  editor.groups = groupSets(d.sets).map((g) => Object.assign(g, {
    sets: g.sets.map((s) => Object.assign({}, s, { isMax: false }))   // um RM não se copia
  }));
  const w = d.wods[0];
  if (w) {
    $('#f-wod-name').value = w.name || '';
    $('#f-wod-format').value = w.format || 'forTime';
    setWodScaling(w.scaling || 'rx');
    $('#f-wod-cap').value = w.capMin != null ? w.capMin : '';
    $('#f-wod-rounds-planned').value = w.roundsPlanned != null ? w.roundsPlanned : '';
    $('#f-wod-desc').value = w.description || '';
    if (wodRoundsAuto(w.movements || [])) $('#f-wod-rounds-planned').value = '';
    wodMovements = (w.movements || []).map(wodMoveBlank).map((m) => ({
      exerciseId: m.exerciseId, qty: m.qty != null ? m.qty : null, weightKg: m.weightKg != null ? m.weightKg : null,
      everyRound: m.everyRound !== false, scheme: m.scheme || null, ...wodMoveExtras(m)
    }));
    renderWodMovements();
    refreshWodFields();
  }
  renderGroups();
  toast('Copiado do Treino ' + slot + ' de ' + prettyDate(d.session.date).toLowerCase() + '. Ajusta e guarda.');
}

/* ---------- Resumo da semana ---------- */

function weekDates(key) {
  const mon = weekMondayISO(key);
  return { mon, sun: addDaysISO(mon, 6) };
}

async function weekSummaryHtml(key) {
  const { mon, sun } = weekDates(key);
  const prevKey = weekKey(addDaysISO(mon, -7));
  const [sessions, allSets, allWods, body] = await Promise.all([
    DB.getSessions(), DB.getAllSets(), DB.getAllWods(), DB.getBodyMetrics()
  ]);
  await loadCompareProfile();
  const inWeek = (s) => s.date >= mon && s.date <= sun;
  const week = sessions.filter(inWeek);
  const lines = [];
  const line = (ic, title, value, sub, tone) => lines.push(
    '<div class="wsum-row' + (tone ? ' is-' + tone : '') + '">' + dIcon(ic) +
    '<div class="wsum-t"><span>' + title + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>' +
    '<b class="wsum-v">' + value + '</b></div>');

  // 1. Treinos contra o alvo.
  const c = { 1: 0, 2: 0 };
  week.forEach((s) => { c[sessionSlot(s)]++; });
  const ok = c[1] >= weeklyTarget && (!weeklyTarget2 || c[2] >= weeklyTarget2);
  line('calendar', 'Treinos', c[1] + c[2] + '/' + (weeklyTarget + weeklyTarget2),
    'Treino 1 ' + c[1] + '/' + weeklyTarget + ' · Treino 2 ' + c[2] + '/' + weeklyTarget2 + (ok ? ' · alvo cumprido' : ''), ok ? 'good' : '');

  // 2. Intensidade (índice) e esforço que marcaste.
  const rows = condRows(sessions, allWods, allSets);
  const idxW = avgOfRows(rows.filter((r) => inWeek(r.s)), (r) => r.idx);
  const idxP = avgOfRows(rows.filter((r) => weekKey(r.s.date) === prevKey), (r) => r.idx);
  const rpes = week.map((s) => s.rpe).filter(Boolean);
  line('pulse', 'Intensidade', idxW != null ? Math.round(idxW) + '<small>/100</small>' : '—',
    (idxP != null && idxW != null ? 'semana anterior ' + Math.round(idxP) + ' ' + deltaChip(idxW - idxP, '', null, 0) : 'sem semana anterior para comparar') +
    (rpes.length ? ' · esforço marcado ' + kgTxt(rpes.reduce((a, b) => a + b, 0) / rpes.length, 1) + '/10' : ''));

  // Coração: dias fortes e tempo acima de 80% da FC máxima.
  const hrW = hrRows(week);
  if (hrW.length) {
    const strong = new Set(hrW.filter((x) => x.e.lv >= 2).map((x) => x.s.date)).size;
    const zoned = hrW.filter((x) => x.e.byZones);
    line('heart', 'Dias fortes pela FC', String(strong),
      zoned.length ? Math.round(zoned.reduce((a, x) => a + x.e.hard, 0)) + ' min acima de 80% da FC máxima, em ' + zoned.length + (zoned.length === 1 ? ' treino' : ' treinos') + ' com zonas'
        : 'só pela FC média: envia os treinos pela Ponte para veres as zonas');
  }

  // 3. Peso: média da semana contra a anterior.
  const wk = weeklyWeightAverages(body);
  const wNow = wk.find((w) => w.key === key), wPrev = wk.find((w) => w.key === prevKey);
  const wst = await weightStats(body);
  line('scale', 'Peso médio', wNow ? kgTxt(wNow.avg, 1) + '<small>kg</small>' : '—',
    wNow && wPrev ? 'semana anterior ' + kgTxt(wPrev.avg, 1) + ' kg ' + deltaChip(wNow.avg - wPrev.avg, 'kg', wst ? wst.good : 'down') : 'pesa-te 3 vezes por semana para teres a média');

  // 4. Plano alimentar.
  let done = 0, marked = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDaysISO(mon, i);
    if (d > todayISO()) break;
    const st = dietStatus(d);
    if (st !== null) { marked++; if (st) done++; }
  }
  line('leaf', 'Plano alimentar', marked ? done + '/' + marked : '—', marked ? 'dias cumpridos dos marcados' : 'nenhum dia marcado', marked && done === marked ? 'good' : '');

  // 5. Destaque: um máximo novo, um 5 km melhor, ou o treino mais intenso.
  const dateBySession = {};
  sessions.forEach((s) => { dateBySession[s.id] = s.date; });
  const byEx = liftEntries(allSets, dateBySession);
  const highlight = weekLiftRecord(byEx, mon, sun) || weekRunRecord(rows, mon, sun);
  if (highlight) line('trend', 'Destaque', '', highlight, 'good');
  else {
    const top = rows.filter((r) => inWeek(r.s) && r.idx != null).sort((a, b) => b.idx - a.idx)[0];
    line('trend', 'Destaque', '', top ? 'Treino mais intenso: ' + escapeHtml(top.name) + ' (' + top.idx + '/100, ' + prettyDate(top.s.date).toLowerCase() + ')' : 'Sem destaques esta semana.');
  }

  // 6. Alerta: carga a subir depressa, perda de peso rápida ou sem descanso.
  const alerts = [];
  const ac = acuteChronic(sessions);
  if (ac && ac.tone === 'warn') alerts.push('Carga ' + ac.label + ' (rácio ' + kgTxt(ac.ratio, 2) + '). Planeia um dia mais leve.');
  if (wst && wst.fastLoss) alerts.push(wst.fastLoss);
  const days = new Set(sessions.map((s) => s.date));
  let streak = 0;
  for (let d = sun > todayISO() ? todayISO() : sun; days.has(d); d = addDaysISO(d, -1)) streak++;
  if (streak >= 7) alerts.push('Treinaste ' + streak + ' dias seguidos: um dia completo de descanso ajuda a recuperar.');
  line('moon', 'Alerta', '', alerts.length ? alerts.join(' ') : 'Nada a assinalar.', alerts.length ? 'warn' : '');

  return '<div class="wsum">' + lines.join('') + '</div>';
}

function weekLiftRecord(byEx, mon, sun) {
  const groups = LIFT_FAMILIES.map((f) => [f.name, familyIds(f)])
    .concat(SOLO_LIFTS.map((n) => [n, idsByNames([n])]));
  let best = null;
  groups.forEach(([name, ids]) => {
    const all = [].concat.apply([], ids.map((id) => byEx[id] || []));
    const inW = all.filter((e) => e.date && e.date >= mon && e.date <= sun);
    const before = all.filter((e) => !e.date || e.date < mon);
    if (!inW.length || !before.length) return;
    const top = bestOf(inW), old = bestOf(before);
    if (top.kg > old.kg && (!best || top.kg - old.kg > best.gain)) best = { name, top, gain: top.kg - old.kg };
  });
  if (!best) return null;
  const v = exerciseName(best.top.ex);
  return 'Novo máximo: ' + escapeHtml(best.name) + ' ' + kgTxt(best.top.kg, best.top.kg % 1 ? 1 : 0) + ' kg' +
    (v.toLowerCase() !== best.name.toLowerCase() ? ' (' + escapeHtml(v) + ')' : '') + ', +' + kgTxt(best.gain, 1, 0) + ' kg.';
}

function weekRunRecord(rows, mon, sun) {
  const runs = rows.filter((r) => r.kind === 'corrida').map(runInfo).filter((x) => x && !x.series);
  const inW = runs.filter((x) => x.r.s.date >= mon && x.r.s.date <= sun);
  const before = runs.filter((x) => x.r.s.date < mon);
  if (!inW.length || !before.length) return null;
  const top = inW.reduce((b, x) => (x.eq5k < b.eq5k ? x : b));
  const old = before.reduce((b, x) => (x.eq5k < b.eq5k ? x : b));
  if (top.eq5k >= old.eq5k) return null;
  return 'Corrida mais rápida: 5 km eq. ' + fmtClock(top.eq5k) + ' (' + fmtClock(old.eq5k - top.eq5k) + ' melhor).';
}

function weekTileHtml(sessions) {
  const key = weekKey(todayISO());
  const n = sessions.filter((s) => weekKey(s.date) === key).length;
  return '<div class="dtile is-wide dt-week" data-open-week="' + key + '" role="button" tabindex="0">' +
    '<div class="dt-head">' + dIcon('chart') + '<span class="dt-label">A tua semana</span>' +
    '<span class="dt-sub">' + n + (n === 1 ? ' treino' : ' treinos') + ' · abrir resumo</span></div></div>';
}

async function openWeekSummary(key) {
  const div = document.createElement('div');
  div.innerHTML = await weekSummaryHtml(key);
  openSheet({ title: 'A tua semana', kicker: weekLabel(key), nodes: [div] });
  $('#sheet-icon').innerHTML = dIcon('chart', 'is-big');
  await DB.setSetting('weekSummarySeen', key);
}

/* Domingo a partir das 18h mostra a semana que acaba; de segunda a sábado,
 * a semana anterior, se ainda não foi vista. Uma vez por semana. */
async function maybeWeekSummary() {
  const now = new Date();
  const sundayEvening = now.getDay() === 0 && now.getHours() >= 18;
  const key = sundayEvening ? weekKey(todayISO()) : weekKey(addDaysISO(todayISO(), -7));
  if (await DB.getSetting('weekSummarySeen', '') === key) return;
  const { mon, sun } = weekDates(key);
  const sessions = await DB.getSessions();
  if (!sessions.some((s) => s.date >= mon && s.date <= sun)) return;
  await openWeekSummary(key);
}

/* ---------- Objetivos com prazo ---------- */

function goalLiftOptions() {
  return LIFT_FAMILIES.map((f) => f.name).concat(SOLO_LIFTS);
}

function goalLiftStats(name, byEx) {
  const f = LIFT_FAMILIES.find((x) => x.name === name);
  return f ? liftStatsIds(familyIds(f), byEx) : liftStats([name], byEx);
}

/* Estado de um objetivo: onde estás, quanto falta, o ritmo preciso por
 * semana até ao prazo e o ritmo atual. */
function goalStatus(g, wst, byEx) {
  let now = null, rate = null, unit = 'kg';
  if (g.kind === 'weight') {
    if (wst) { now = wst.now.avg; rate = wst.rate; }
  } else {
    const st = goalLiftStats(g.lift, byEx);
    if (st) {
      now = st.best.kg;
      rate = st.before ? (st.best.kg - st.before.kg) / 13 : null;   // por semana, nos últimos 3 meses
    }
  }
  if (now == null) return null;
  const up = g.target > g.start;
  const reached = up ? now >= g.target : now <= g.target;
  const span = g.target - g.start;
  const frac = span ? Math.max(0, Math.min(1, (now - g.start) / span)) : 1;
  const days = Math.round((new Date(g.date + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 86400000);
  const weeks = Math.max(days / 7, 0.1);
  const need = (g.target - now) / weeks;
  const onTrack = reached || (rate != null && days > 0 && (up ? rate >= need * 0.9 : rate <= need * 0.9));
  return { now, rate, need, days, frac, reached, onTrack, unit, late: days < 0 && !reached };
}

function goalRowHtml(g, s) {
  const name = g.kind === 'weight' ? 'Peso' : escapeHtml(g.lift);
  const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + kgTxt(Math.abs(v), 2);
  const chip = s.reached ? '<span class="dchip is-good">atingido</span>'
    : s.late ? '<span class="dchip is-bad">prazo passou</span>'
    : s.onTrack ? '<span class="dchip is-good">a tempo</span>' : '<span class="dchip is-bad">atrasado</span>';
  return '<div class="goal-row">' +
    '<div class="goal-top"><b>' + name + '</b><span>' + kgTxt(s.now, 1) + ' → ' + kgTxt(g.target, 1) + ' kg</span>' + chip + '</div>' +
    '<div class="goal-bar"><i style="width:' + Math.round(s.frac * 100) + '%"></i></div>' +
    '<small>' + (s.reached ? 'Chegaste ao objetivo.'
      : (s.days >= 0 ? 'Faltam ' + s.days + ' dias · precisas de ' + sign(s.need) + ' kg/sem' : 'Prazo: ' + prettyDate(g.date).toLowerCase()) +
        ' · ritmo atual ' + (s.rate != null ? sign(s.rate) + ' kg/sem' : 'sem dados')) + '</small>' +
  '</div>';
}

async function goalsTileHtml(wst, byEx) {
  const goals = await DB.getSetting('goals', []);
  if (!goals || !goals.length) {
    return '<div class="dtile is-wide dt-goals" data-open-goals role="button" tabindex="0">' +
      '<div class="dt-head">' + dIcon('target') + '<span class="dt-label">Objetivos</span><span class="dt-sub">definir com prazo ›</span></div></div>';
  }
  const rows = goals.map((g) => { const s = goalStatus(g, wst, byEx); return s ? goalRowHtml(g, s) : ''; }).join('');
  return '<div class="dtile is-wide dt-goals" data-open-goals role="button" tabindex="0">' +
    '<div class="dt-head">' + dIcon('target') + '<span class="dt-label">Objetivos</span><span class="dt-sub">editar ›</span></div>' + rows + '</div>';
}

async function goalsContext() {
  const [sessions, allSets, body] = await Promise.all([DB.getSessions(), DB.getAllSets(), DB.getBodyMetrics()]);
  const dateBySession = {};
  sessions.forEach((s) => { dateBySession[s.id] = s.date; });
  setRelWeights(body);
  return { wst: await weightStats(body), byEx: liftEntries(allSets, dateBySession) };
}

async function goalsSheetBody() {
  const goals = await DB.getSetting('goals', []) || [];
  const ctx = await goalsContext();
  const div = document.createElement('div');
  div.className = 'goals-sheet';
  const list = goals.map((g) => {
    const s = goalStatus(g, ctx.wst, ctx.byEx);
    return '<div class="goal-item">' + (s ? goalRowHtml(g, s) : '<div class="goal-row"><b>' + escapeHtml(g.lift || 'Peso') + '</b><small>Sem dados ainda.</small></div>') +
      '<button type="button" class="link-btn" data-goal-del="' + escapeHtml(g.id) + '">Apagar</button></div>';
  }).join('');
  const in8 = addDaysISO(todayISO(), 56);
  div.innerHTML = (list || '<p class="hint">Ainda sem objetivos. Um objetivo com prazo diz-te o ritmo de que precisas por semana e se o ritmo atual chega.</p>') +
    '<p class="xc-cap">Novo objetivo</p>' +
    '<div class="goal-form">' +
      '<label class="field"><span class="label">O quê</span><select id="g-what">' +
        '<option value="weight">Peso corporal</option>' +
        goalLiftOptions().map((n) => '<option value="lift:' + escapeHtml(n) + '">' + escapeHtml(n) + '</option>').join('') +
      '</select></label>' +
      '<div class="row-2"><label class="field"><span class="label">Meta <em>kg</em></span><input type="number" id="g-target" inputmode="decimal" step="0.5" min="0"></label>' +
      '<label class="field"><span class="label">Até</span><input type="date" id="g-date" value="' + in8 + '"></label></div>' +
      '<button type="button" class="btn-primary" data-goal-add>Adicionar objetivo</button>' +
    '</div>' +
    '<p class="hint">O objetivo de peso passa também a ser o peso-alvo da previsão. Nos levantamentos, o Clean, o Snatch e o Jerk contam ' +
    'o peso mais alto de qualquer variação; o ritmo atual é o ganho dos últimos 3 meses.</p>';
  return div;
}

async function openGoals() {
  openSheet({ title: 'Objetivos', kicker: 'Com prazo', nodes: [await goalsSheetBody()] });
  $('#sheet-icon').innerHTML = dIcon('target', 'is-big');
}

async function refreshGoalsSheet() {
  const host = $('#sheet-body');
  if (!host || !sheetState) return;
  const fresh = await goalsSheetBody();
  const old = host.querySelector('.goals-sheet');
  if (old) {
    old.replaceWith(fresh);
    sheetState.moved.forEach((m) => { if (m.node === old) m.node = fresh; });
  }
  if (currentLens === 'resumo' && !$('#view-evolucao').hidden) renderEvolution();
}

async function addGoal() {
  const what = $('#g-what').value;
  const target = Number($('#g-target').value);
  const date = $('#g-date').value;
  if (!(target > 0)) return toast('Falta a meta em kg.');
  if (!date || date <= todayISO()) return toast('O prazo tem de ser no futuro.');
  const ctx = await goalsContext();
  const g = { id: DB.uid(), target, date, startDate: todayISO() };
  if (what === 'weight') {
    if (!ctx.wst) return toast('Regista primeiro uma pesagem.');
    Object.assign(g, { kind: 'weight', start: ctx.wst.now.avg });
    await DB.setSetting('goalWeight', target);   // a previsão usa o mesmo alvo
  } else {
    const lift = what.slice(5);
    const st = goalLiftStats(lift, ctx.byEx);
    Object.assign(g, { kind: 'lift', lift, start: st ? st.best.kg : 0 });
  }
  const goals = (await DB.getSetting('goals', [])) || [];
  goals.push(g);
  await DB.setSetting('goals', goals);
  await refreshGoalsSheet();
}

async function deleteGoal(id) {
  const goals = ((await DB.getSetting('goals', [])) || []).filter((g) => g.id !== id);
  await DB.setSetting('goals', goals);
  await refreshGoalsSheet();
}

/* ---------- Importar o CSV do Garmin Connect ---------- */

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const GARMIN_COLS = {
  type: ['activity type', 'tipo de atividade', 'tipo de actividade', 'tipo de atividade física'],
  date: ['date', 'data', 'start time', 'hora de início'],
  title: ['title', 'título', 'titulo', 'nome'],
  distance: ['distance', 'distância', 'distancia'],
  calories: ['calories', 'calorias'],
  time: ['time', 'tempo', 'duration', 'duração', 'elapsed time', 'tempo decorrido'],
  avgHr: ['avg hr', 'fc média', 'fc media', 'frequência cardíaca média', 'avg heart rate', 'média de fc']
};

/* Números do Garmin: "1,234" (EN), "1.234" (PT), "5.02" ou "5,02", "--". */
function garminNum(v) {
  if (v == null) return null;
  let s = String(v).trim().replace(/\s/g, '');
  if (!s || /^-+$/.test(s)) return null;
  if (s.indexOf('.') >= 0 && s.indexOf(',') >= 0) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.indexOf(',') >= 0) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');   // 1.234 kcal
  }
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

function garminSeconds(v) {
  const s = String(v || '').trim();
  if (!s || /^-+$/.test(s)) return null;
  const p = s.split(':').map((x) => parseFloat(x.replace(',', '.')));
  if (p.some((x) => !isFinite(x))) return null;
  return Math.round(p.reduce((a, x) => a * 60 + x, 0));
}

/* "2026-12-10 07:30:12" ou "10/12/2026 07:30" → { date, clock }. */
function garminWhen(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T]?(\d{1,2}:\d{2})?/);
  if (m) return { date: m[1] + '-' + m[2] + '-' + m[3], clock: m[4] || '' };
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})[ ,]*(\d{1,2}:\d{2})?/);
  if (m) return { date: m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'), clock: m[4] || '' };
  return null;
}

let garminPlan = null;

async function garminPreview(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return toast('O ficheiro não tem atividades.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = {};
  Object.keys(GARMIN_COLS).forEach((k) => { col[k] = head.findIndex((h) => GARMIN_COLS[k].indexOf(h) >= 0); });
  if (col.date < 0 || (col.time < 0 && col.calories < 0)) {
    return toast('Não reconheço este ficheiro. Usa o CSV de "Todas as atividades" do Garmin Connect.');
  }
  const get = (r, k) => (col[k] >= 0 ? r[col[k]] : '');
  const acts = rows.slice(1).map((r) => {
    const when = garminWhen(get(r, 'date'));
    if (!when) return null;
    const type = get(r, 'type').trim();
    const sec = garminSeconds(get(r, 'time'));
    let dist = garminNum(get(r, 'distance'));
    const isRun = /run|corrida|correr|treadmill|passadeira|trail/i.test(type);
    if (dist != null) dist = dist > 100 ? dist : dist * 1000;   // km → m (a natação já vem em m)
    return {
      when, type, title: get(r, 'title').trim(), isRun,
      skip: /walk|caminhada|andar|hiking|caminhar/i.test(type),
      durationMin: sec ? Math.max(1, Math.round(sec / 60)) : null, sec,
      calories: garminNum(get(r, 'calories')) != null ? Math.round(garminNum(get(r, 'calories'))) : null,
      avgHr: garminNum(get(r, 'avgHr')) != null ? Math.round(garminNum(get(r, 'avgHr'))) : null,
      dist: isRun && dist ? Math.round(dist) : null,
      ext: 'garmin:' + when.date + ' ' + when.clock + ' ' + type
    };
  }).filter(Boolean);

  const sessions = await DB.getSessions();
  const seen = new Set(sessions.map((s) => garminKey(s.externalId)).filter(Boolean));
  const plan = { fill: [], create: [], dup: 0, skipped: 0 };
  const byDate = {};
  acts.forEach((a) => {
    if (a.skip) { plan.skipped++; return; }
    if (seen.has(garminKey(a.ext))) { plan.dup++; return; }
    (byDate[a.when.date] = byDate[a.when.date] || []).push(a);
  });
  // Emparelha cada atividade com a sessão do mesmo dia mais parecida
  // (duração, calorias, corrida ou não). Uma sessão com métricas muito
  // diferentes não é a mesma: a atividade entra como sessão nova.
  const [allWods, allSets] = await Promise.all([DB.getAllWods(), DB.getAllSets()]);
  const runOnly = {}, hasSets = new Set(allSets.map((x) => x.sessionId));
  const wodsBy = {};
  allWods.forEach((w) => { (wodsBy[w.sessionId] = wodsBy[w.sessionId] || []).push(w); });
  sessions.forEach((s) => { runOnly[s.id] = !hasSets.has(s.id) && condKind(s, wodsBy[s.id] || []) === 'corrida'; });
  const score = (a, s) => {
    let sc = 0;
    if (s.durationMin && a.durationMin) {
      const d = Math.abs(s.durationMin - a.durationMin) / a.durationMin;
      if (d > 0.3) return Infinity;
      sc += d;
    }
    if (s.calories && a.calories) {
      const d = Math.abs(s.calories - a.calories) / a.calories;
      if (d > 0.35) return Infinity;
      sc += d;
    }
    if (a.isRun !== runOnly[s.id]) sc += (wodsBy[s.id] || hasSets.has(s.id)) ? 0.6 : 0.2;
    return sc;
  };
  Object.keys(byDate).forEach((date) => {
    const list = byDate[date].sort((a, b) => a.when.clock.localeCompare(b.when.clock));
    const free = sessions.filter((s) => s.date === date && !s.externalId);
    const pairs = [];
    list.forEach((a) => free.forEach((s) => { const sc = score(a, s); if (sc < Infinity) pairs.push({ a, s, sc }); }));
    pairs.sort((x, y) => x.sc - y.sc);
    const usedA = new Set(), usedS = new Set();
    pairs.forEach((p) => {
      if (usedA.has(p.a) || usedS.has(p.s)) return;
      usedA.add(p.a); usedS.add(p.s);
      plan.fill.push({ a: p.a, s: p.s });
    });
    const slotsTaken = new Set(sessions.filter((s) => s.date === date).map(sessionSlot));
    list.filter((a) => !usedA.has(a)).forEach((a) => {
      // Corrida é Treino 2 por omissão; o resto ocupa o primeiro livre.
      const slot = a.isRun ? (slotsTaken.has(2) && !slotsTaken.has(1) ? 1 : 2) : (slotsTaken.has(1) ? 2 : 1);
      slotsTaken.add(slot);
      plan.create.push({ a, slot });
    });
  });
  garminPlan = plan;

  const div = document.createElement('div');
  const total = plan.fill.length + plan.create.length;
  div.innerHTML = '<div class="wsum">' +
    '<div class="wsum-row">' + dIcon('repeat') + '<div class="wsum-t"><span>Completam sessões que já tens</span><small>só os campos vazios: duração, calorias, FC média</small></div><b class="wsum-v">' + plan.fill.length + '</b></div>' +
    '<div class="wsum-row">' + dIcon('calendar') + '<div class="wsum-t"><span>Sessões novas</span><small>as corridas entram com a distância e o tempo</small></div><b class="wsum-v">' + plan.create.length + '</b></div>' +
    '<div class="wsum-row">' + dIcon('layers') + '<div class="wsum-t"><span>Já importadas antes</span><small>ignoradas</small></div><b class="wsum-v">' + plan.dup + '</b></div>' +
    '<div class="wsum-row">' + dIcon('moon') + '<div class="wsum-t"><span>Caminhadas</span><small>ignoradas: não são treino</small></div><b class="wsum-v">' + plan.skipped + '</b></div>' +
    '</div>' +
    (total ? '<button type="button" class="btn-primary sheet-cta" data-garmin-apply>Importar ' + total + (total === 1 ? ' atividade' : ' atividades') + '</button>'
      : '<p class="hint">Nada de novo para importar.</p>') +
    '<p class="hint">Depois de importar, marca o esforço (RPE) e o WOD nas sessões novas, se quiseres.</p>';
  openSheet({ title: 'Importar do Garmin', kicker: acts.length + ' atividades no ficheiro', nodes: [div] });
  $('#sheet-icon').innerHTML = dIcon('pulse', 'is-big');
}

function runWodFor(sessionId, a) {
  const run = exercises.find((e) => e.name.toLowerCase() === 'run');
  if (!run || !a.dist) return [];
  return [{
    id: DB.uid(), sessionId, name: 'Corrida', format: 'forTime', timeSec: a.sec, capMin: null, finished: true,
    repsDone: null, rounds: null, extraReps: null, roundsPlanned: null, scaling: 'rx', description: a.title || '',
    movements: [{ exerciseId: run.id, qty: a.dist, weightKg: null, everyRound: false, scheme: null }]
  }];
}

async function garminApply() {
  const plan = garminPlan;
  if (!plan) return;
  garminPlan = null;
  const now = new Date().toISOString();
  for (const { a, s } of plan.fill) {
    const [sets, wods] = await Promise.all([DB.getSetsBySession(s.id), DB.getWodsBySession(s.id)]);
    const upd = Object.assign({}, s, {
      durationMin: s.durationMin != null ? s.durationMin : a.durationMin,
      calories: s.calories != null ? s.calories : a.calories,
      avgHr: s.avgHr != null ? s.avgHr : a.avgHr,
      externalId: a.ext, updatedAt: now
    });
    await DB.saveSession(upd, sets, wods.length || !a.isRun ? wods : runWodFor(s.id, a));
  }
  for (const { a, slot } of plan.create) {
    const s = {
      id: DB.uid(), date: a.when.date, durationMin: a.durationMin, calories: a.calories, avgHr: a.avgHr,
      notes: a.title || a.type, slot, rpe: null, source: 'garmin', externalId: a.ext, updatedAt: now
    };
    await DB.saveSession(s, [], a.isRun ? runWodFor(s.id, a) : []);
  }
  closeSheet();
  await renderSessionList();
  toast(plan.fill.length + ' completadas · ' + plan.create.length + ' novas.');
}

/* ---------- Armazenamento persistente ---------- */

/* Sem isto, o Android pode apagar os dados de um site pouco usado quando
 * falta espaço. O pedido é silencioso: o browser decide. */
async function askPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch (e) { /* browser sem suporte: fica como estava */ }
}

/* ---------- Eventos ---------- */

function bindProgressEvents() {
  const rpe = $('#f-rpe');
  if (rpe) {
    rpe.addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-rpe]');
      if (!b) return;
      const v = Number(b.dataset.rpe);
      setEditorRpe(editor.rpe === v ? null : v);   // tocar outra vez tira
      renderEditorHr();
    });
  }
  document.addEventListener('click', (ev) => {
    const qr = ev.target.closest('[data-repeat-slot]');
    if (qr) { repeatLast(Number(qr.dataset.repeatSlot)); return; }
    const wk = ev.target.closest('[data-open-week]');
    if (wk) { openWeekSummary(wk.dataset.openWeek); return; }
    if (ev.target.closest('[data-goal-add]')) { addGoal(); return; }
    const del = ev.target.closest('[data-goal-del]');
    if (del) { deleteGoal(del.dataset.goalDel); return; }
    if (ev.target.closest('[data-open-goals]')) { openGoals(); return; }
    if (ev.target.closest('[data-garmin-apply]')) { garminApply(); }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const t = ev.target.closest && ev.target.closest('[data-open-week], [data-open-goals]');
    if (!t || ev.target !== t) return;
    ev.preventDefault();
    t.click();
  });
  const btn = $('#btn-import-garmin'), file = $('#file-garmin');
  if (btn && file) {
    btn.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      garminPreview(await f.text());
    });
  }
}
