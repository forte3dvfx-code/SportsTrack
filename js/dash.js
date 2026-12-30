/* dash.js — painéis de comparação (v31).
 *
 * Cada lente da Evolução abre com mosaicos que respondem a "estou melhor
 * do que antes?": um número grande, a unidade pequena e a comparação por
 * baixo. Os gráficos e tabelas de detalhe continuam a seguir.
 *
 * Peso corporal: compara médias de 7 dias, nunca pesagens soltas — uma
 * pesagem mexe ±1 kg com água, sal e glicogénio, e comparar dois dias
 * soltos dizia mais sobre o jantar da véspera do que sobre a tendência.
 *
 * Levantamentos por família: o Clean junta Squat Clean, Power Clean, Hang,
 * Clean and Jerk… e o melhor é o peso REAL mais alto levantado em qualquer
 * variação (sem conversões), com a variação indicada. Idem Snatch e Jerk.
 *
 * Carregado depois de compare.js e antes de app.js. */

const LIFT_FAMILIES = [
  { key: 'clean', name: 'Clean', re: /clean/i, members: ['Squat Clean', 'Clean', 'Power Clean', 'Hang Power Clean',
    'Hang Clean', 'Hang Squat Clean', 'Clean and Jerk', 'Squat Clean and Jerk', 'Power Clean and Jerk'] },
  { key: 'snatch', name: 'Snatch', re: /snatch/i, members: ['Squat Snatch', 'Snatch', 'Power Snatch', 'Hang Power Snatch',
    'Hang Snatch', 'Hang Squat Snatch'] },
  { key: 'jerk', name: 'Jerk', re: /jerk/i, members: ['Split Jerk', 'Push Jerk', 'Jerk', 'Clean and Jerk',
    'Squat Clean and Jerk', 'Power Clean and Jerk'] }
];
const SOLO_LIFTS = ['Back Squat', 'Front Squat', 'Deadlift', 'Bench Press', 'Strict Press', 'Push Press', 'Overhead Squat'];

/* Variações que o catálogo inicial não tinha. */
const LIFT_VARIANT_EXERCISES = [
  ['Squat Clean', 'barbell', 'reps'],
  ['Hang Clean', 'barbell', 'reps'],
  ['Hang Squat Clean', 'barbell', 'reps'],
  ['Squat Snatch', 'barbell', 'reps'],
  ['Hang Power Snatch', 'barbell', 'reps'],
  ['Hang Snatch', 'barbell', 'reps']
];

const COMPARE_DAYS = 91;   // "há 3 meses"

async function ensureLiftVariants() {
  if (await DB.getSetting('liftVariantsSeeded', false)) return;
  await ensureExercises(LIFT_VARIANT_EXERCISES);
  await DB.setSetting('liftVariantsSeeded', true);
}

/* ---------- Pequenos utilitários de apresentação ---------- */

/* minDigits: casas mínimas (por omissão iguais às máximas; 0 tira o ",0"). */
function kgTxt(v, digits, minDigits) {
  if (v == null) return '—';
  const max = digits || 0;
  return v.toLocaleString('pt-PT', { minimumFractionDigits: minDigits == null ? max : minDigits, maximumFractionDigits: max });
}

/* Variação com sinal. good: 'down' | 'up' | null decide a cor.
 * trim: escreve 8 em vez de 8,0 (cargas em kg redondos). */
function deltaChip(d, unit, good, digits, trim) {
  if (d == null || !isFinite(d)) return '<span class="dchip is-none">—</span>';
  const dg = digits == null ? 1 : digits;
  const r = Number(d.toFixed(dg));
  if (r === 0) return '<span class="dchip is-flat">= ' + (unit ? '0 ' + unit : 'igual') + '</span>';
  const sign = r > 0 ? '+' : '−';
  const better = good === 'up' ? r > 0 : good === 'down' ? r < 0 : null;
  const cls = better == null ? 'is-flat' : better ? 'is-good' : 'is-bad';
  return '<span class="dchip ' + cls + '">' + sign + kgTxt(Math.abs(r), dg, trim ? 0 : null) + (unit ? ' ' + unit : '') + '</span>';
}

/* Ícones de linha (24×24, traço na cor do texto). Desenhados à mão: sem
 * bibliotecas nem pedidos à rede. */
const DASH_ICONS = {
  flame: '<path d="M12 3c.8 3.2 5 5.3 5 10.2a5 5 0 0 1-10 0c0-2.2 1.1-3.7 2.2-4.7.2 1.5.9 2.5 1.9 3 .1-3.2.1-5.9.9-8.5z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.8 10.5a3.2 3.2 0 0 1 6.4 0M12 10.5l1.6-1.6"/>',
  dumbbell: '<path d="M2.5 10v4M5.5 7.5v9M18.5 7.5v9M21.5 10v4M5.5 12h13"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M9 3.5v4M15 3.5v4"/>',
  leaf: '<path d="M5 19C5 11 10 6 19 5c-.8 9-6 14-14 14zM5 19l7.5-7.5"/>',
  bolt: '<path d="M13 3 5.5 13.5h5.5L10 21l8-10.5h-5.5L13 3z"/>',
  pulse: '<path d="M3 12h3.5l2-5 4 10 2.2-5H21"/>',
  repeat: '<path d="M17 3.5 20 6.5l-3 3M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3M20 12.5v1a4 4 0 0 1-4 4H4"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="0.6"/>',
  chart: '<path d="M4 20h16M7 16.5v-5M12 16.5V6.5M17 16.5v-8"/>',
  trend: '<path d="M3.5 17 9 11.5l3.5 3.5L20.5 7M15 7h5.5v5.5"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  ruler: '<path d="M4 15.5 15.5 4l4.5 4.5L8.5 20 4 15.5zM8 11.5l2 2M11 8.5l2 2M14 5.5l2 2"/>',
  layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8 12 3.5zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>'
};

function dIcon(name, cls) {
  if (!DASH_ICONS[name]) return '';
  return '<span class="dico' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><svg viewBox="0 0 24 24">' + DASH_ICONS[name] + '</svg></span>';
}

function tile(o) {
  return '<div class="dtile' + (o.wide ? ' is-wide' : '') + (o.cls ? ' ' + o.cls : '') + '"' +
    (o.lens ? ' data-goto-lens="' + o.lens + '" role="button" tabindex="0"' : '') + '>' +
    (o.icon ? '<div class="dt-ico">' + dIcon(o.icon) + (o.badge || '') + '</div>' : '') +
    (o.top || '') +
    (o.value != null ? '<div class="dt-big">' + o.value + (o.unit ? '<small>' + o.unit + '</small>' : '') + '</div>' : '') +
    '<div class="dt-label">' + o.label + '</div>' +
    (o.sub ? '<div class="dt-sub">' + o.sub + '</div>' : '') +
    (o.foot || '') +
    '</div>';
}

function miniRing(frac, center) {
  const r = 19, c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, frac || 0));
  return '<svg class="dring" viewBox="0 0 46 46" aria-hidden="true">' +
    '<circle cx="23" cy="23" r="' + r + '" class="dring-bg"/>' +
    '<circle cx="23" cy="23" r="' + r + '" class="dring-fg" stroke-dasharray="' + (f * c).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 23 23)"/>' +
    '<text x="23" y="27.5" text-anchor="middle">' + center + '</text></svg>';
}

/* ---------- Peso corporal: médias de 7 dias ---------- */

function weightSeries(body) {
  return body.filter((b) => b.weightKg != null).slice().sort((a, b) => a.date.localeCompare(b.date));
}

/* Média das pesagens nos 7 dias que acabam em endISO (inclusive). */
function weightAvgAt(ws, endISO) {
  const from = addDaysISO(endISO, -6);
  const inWin = ws.filter((w) => w.date >= from && w.date <= endISO);
  if (!inWin.length) return null;
  return { avg: inWin.reduce((a, w) => a + w.weightKg, 0) / inWin.length, n: inWin.length };
}

async function weightStats(body) {
  const ws = weightSeries(body);
  if (!ws.length) return null;
  const ref = ws[ws.length - 1].date;   // a última pesagem marca o "agora"
  const now = weightAvgAt(ws, ref);
  const back = (days) => weightAvgAt(ws, addDaysISO(ref, -days));
  const first = weightAvgAt(ws, addDaysISO(ws[0].date, 6));
  const goal = await DB.getSetting('goalWeight', null);
  const goalN = goal != null && goal !== '' ? Number(goal) : null;
  const w4 = back(28);
  return {
    ref, now, last: ws[ws.length - 1],
    w1: back(7), w4, w12: back(84), first,
    goal: goalN,
    // Sem objectivo, assume-se perda (o modo do plano é perda por omissão).
    good: goalN != null && goalN > now.avg ? 'up' : 'down',
    rate: w4 ? (now.avg - w4.avg) / 4 : null,
    count: ws.length,
    fastLoss: fastLossOf(body, goalN, now.avg)
  };
}

/* Perda rápida demais: duas semanas seguidas a descer mais de 1% do peso por
 * semana (médias semanais). Acima disso perde-se músculo e força com mais
 * facilidade. Só conta quando o objectivo é perder peso. */
function fastLossOf(body, goal, nowAvg) {
  if (goal != null && goal > nowAvg) return null;
  const w = weeklyWeightAverages(body).filter((x) => x.n >= 2);
  if (w.length < 3) return null;
  const [a, b, c] = w.slice(-3);
  const d1 = (a.avg - b.avg) / a.avg * 100, d2 = (b.avg - c.avg) / b.avg * 100;
  if (d1 > 1 && d2 > 1) {
    return 'A descer depressa: ' + kgTxt(d1, 1) + '% e ' + kgTxt(d2, 1) + '% nas últimas duas semanas. ' +
      'Acima de 1% por semana arriscas perder força; vê a força por kg na Força.';
  }
  return null;
}

/* "2026-S49" → "Semana de 30 nov" (a segunda-feira dessa semana). */
function weekMondayISO(key) {
  const y = Number(key.slice(0, 4));
  const w = Number(key.slice(6));
  const jan4 = new Date(y, 0, 4);
  return isoOf(new Date(y, 0, 4 - ((jan4.getDay() + 6) % 7) + (w - 1) * 7));
}

function weekLabel(key) {
  const [, m, d] = weekMondayISO(key).split('-');
  return 'Semana de ' + Number(d) + ' ' + MONTHS_PT[Number(m) - 1].toLowerCase();
}

/* Médias por semana (segunda a domingo), por ordem de data. */
function weeklyWeightAverages(body) {
  const by = {};
  weightSeries(body).forEach((w) => {
    const k = weekKey(w.date);
    if (!by[k]) by[k] = { key: k, sum: 0, n: 0 };
    by[k].sum += w.weightKg;
    by[k].n++;
  });
  return Object.keys(by).sort().map((k) => ({ key: k, avg: by[k].sum / by[k].n, n: by[k].n }));
}

function weightTileHtml(st) {
  if (!st) {
    return tile({ wide: true, icon: 'scale', label: 'Peso', sub: 'Ainda sem pesagens. Regista o peso no separador Corpo.', lens: 'corpo' });
  }
  const comp = [['1 sem', st.w1], ['4 sem', st.w4], ['12 sem', st.w12]].map(([l, w]) =>
    '<div class="wc"><span>' + l + '</span>' + deltaChip(w ? st.now.avg - w.avg : null, 'kg', st.good) + '</div>'
  ).join('');
  const goalTxt = st.goal != null
    ? (Math.abs(st.goal - st.now.avg) < 0.05 ? 'No objectivo' : 'Faltam ' + kgTxt(Math.abs(st.goal - st.now.avg), 1) + ' kg para ' + kgTxt(st.goal, 1))
    : 'Sem objectivo definido';
  const rate = st.rate != null ? ' · ' + (st.rate > 0 ? '+' : st.rate < 0 ? '−' : '') + kgTxt(Math.abs(st.rate), 2) + ' kg/sem' : '';
  return tile({
    wide: true, cls: 'dt-weight', lens: 'corpo', icon: 'scale',
    value: kgTxt(st.now.avg, 1), unit: 'kg',
    label: 'Peso · média de 7 dias',
    sub: 'Última pesagem ' + kgTxt(st.last.weightKg, 1) + ' kg, ' + prettyDate(st.last.date).toLowerCase() + rate,
    foot: '<div class="wcomp">' + comp + '</div><div class="dt-sub dt-goal">' + escapeHtml(goalTxt) +
      (st.first && st.count > 7 ? ' · desde o início ' + deltaChip(st.now.avg - st.first.avg, 'kg', st.good) : '') + '</div>' +
      (st.fastLoss ? '<div class="dt-alert">' + dIcon('bolt') + '<span>' + st.fastLoss + '</span></div>' : '')
  });
}

/* ---------- Levantamentos: melhor peso real por família ---------- */

function liftEntries(allSets, dateBySession) {
  const byEx = {};
  allSets.forEach((s) => {
    const d = dateBySession[s.sessionId];
    if (!d || s.warmup || !(s.weightKg > 0) || !(s.reps > 0)) return;
    (byEx[s.exerciseId] = byEx[s.exerciseId] || []).push({ kg: s.weightKg, reps: s.reps, date: d, ex: s.exerciseId });
  });
  // Os RM registados também contam (sem data = "de sempre", conta como antigo).
  Object.keys(prMap).forEach((id) => {
    const p = prMap[id];
    if (p && p.kg > 0) (byEx[id] = byEx[id] || []).push({ kg: p.kg, reps: 1, date: p.date || null, ex: id, rm: true });
  });
  return byEx;
}

function bestOf(list) {
  let b = null;
  list.forEach((e) => {
    if (!b || e.kg > b.kg || (e.kg === b.kg && (e.date || '') > (b.date || ''))) b = e;
  });
  return b;
}

function idsByNames(names) {
  const out = [];
  names.forEach((n) => {
    exercises.filter((e) => e.name.toLowerCase() === n.toLowerCase()).forEach((e) => out.push(e.id));
  });
  return out;
}

/* Família de um movimento: os nomes da lista, mais qualquer movimento de
 * barra novo cujo nome tenha "clean", "snatch" ou "jerk". Os de halteres ou
 * kettlebell (Dumbbell Snatch…) ficam de fora: outra escala de peso. */
function inFamily(f, e) {
  if (!e) return false;
  const n = e.name.toLowerCase();
  if (f.members.some((m) => m.toLowerCase() === n)) return true;
  return e.category === 'barbell' && f.re.test(n) && !/dumbbell|kettlebell|\bdb\b|\bkb\b/i.test(n);
}

function familyIds(f) {
  return exercises.filter((e) => inFamily(f, e)).map((e) => e.id);
}

/* A primeira família a que o movimento pertence (o Clean and Jerk fica no Clean). */
function liftFamilyOf(exId) {
  const e = exercisesById[exId];
  return LIFT_FAMILIES.find((f) => inFamily(f, e)) || null;
}

/* ---------- Força relativa: kg levantados por kg de corpo ---------- */

/* Pesagens usadas para dividir; definidas por quem desenha (Resumo, Força, Corpo). */
let relWeights = [];

function setRelWeights(body) { relWeights = weightSeries(body || []); }

/* Peso corporal num dia: média de 7 dias; sem pesagens nesses dias, a mais
 * próxima antes; sem nenhuma antes, a primeira de todas. */
function bodyweightAt(dateISO) {
  const ws = relWeights;
  if (!ws.length) return null;
  if (!dateISO) return weightAvgAt(ws, addDaysISO(ws[0].date, 6)).avg;   // RM sem data: o início
  const a = weightAvgAt(ws, dateISO);
  if (a) return a.avg;
  const before = ws.filter((w) => w.date <= dateISO);
  return (before.length ? before[before.length - 1] : ws[0]).weightKg;
}

function relOf(e) {
  const bw = e ? bodyweightAt(e.date) : null;
  return bw ? e.kg / bw : null;
}

function liftStats(names, byEx) {
  return liftStatsIds(idsByNames(names), byEx);
}

function liftStatsIds(ids, byEx) {
  const all = [];
  const perVar = [];
  ids.forEach((id) => {
    const list = byEx[id] || [];
    if (!list.length) return;
    all.push.apply(all, list);
    perVar.push({ id, name: exerciseName(id), best: bestOf(list),
      last: list.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date))[0] || null });
  });
  if (!all.length) return null;
  const cutoff = addDaysISO(todayISO(), -COMPARE_DAYS);
  const best = bestOf(all);
  const before = bestOf(all.filter((e) => !e.date || e.date <= cutoff));
  const recent = bestOf(all.filter((e) => e.date && e.date > cutoff));
  perVar.sort((a, b) => b.best.kg - a.best.kg);
  // Por kg de corpo: a perder peso, manter a carga já é ficar mais forte.
  const rel = relOf(best), relBefore = relOf(before);
  return { best, before, recent, perVar, rel, relBefore };
}

function relTxt(st) {
  if (st.rel == null) return '';
  const pct = st.relBefore ? (st.rel / st.relBefore - 1) * 100 : null;
  return '<span class="lrow-rel">' + kgTxt(st.rel, 2) + '× o peso' +
    (pct != null ? ' · ' + deltaChip(pct, '%', 'up', 0) + ' por kg' : '') + '</span>';
}

/* Média da variação da força por kg de corpo (famílias e levantamentos com
 * valor de há 3 meses), para o Corpo e o resumo da semana. */
function relStrengthSummary(allSets, dateBySession) {
  const byEx = liftEntries(allSets, dateBySession);
  const list = [];
  LIFT_FAMILIES.forEach((f) => { const st = liftStatsIds(familyIds(f), byEx); if (st) list.push([f.name, st]); });
  SOLO_LIFTS.forEach((n) => { const st = liftStats([n], byEx); if (st) list.push([n, st]); });
  const changes = list.filter(([, st]) => st.rel != null && st.relBefore).map(([n, st]) => ({ name: n, pct: (st.rel / st.relBefore - 1) * 100 }));
  if (!changes.length) return null;
  return { avg: changes.reduce((a, c) => a + c.pct, 0) / changes.length, changes };
}

function liftBestTxt(e) {
  return kgTxt(e.kg, e.kg % 1 ? 1 : 0) + ' kg' + (e.reps > 1 ? ' × ' + e.reps : '');
}

function liftDeltaTxt(st) {
  if (!st.before) return '<span class="dchip is-flat">novo</span>';
  return deltaChip(st.best.kg - st.before.kg, 'kg', 'up', 1, true);
}

/* Uma linha larga por levantamento, como "Volume lifted" nas referências. */
function liftRowHtml(name, st, detail) {
  const varTxt = st.best.ex && exerciseName(st.best.ex).toLowerCase() !== name.toLowerCase()
    ? exerciseName(st.best.ex) + ' · ' : '';
  const when = st.best.date ? prettyDate(st.best.date).toLowerCase() : 'RM de sempre';
  let html = '<div class="lrow">' +
    '<div class="lrow-main"><b>' + escapeHtml(name) + '</b><span>' + escapeHtml(varTxt + when) + '</span>' + relTxt(st) + '</div>' +
    '<div class="lrow-val"><span class="lrow-kg">' + liftBestTxt(st.best) + '</span>' + liftDeltaTxt(st) + '</div>' +
    '</div>';
  if (detail && st.perVar.length > 1) {
    html += '<div class="lvars">' + st.perVar.map((v) =>
      '<div class="lvar"><span>' + escapeHtml(v.name) + '</span><span>' + liftBestTxt(v.best) +
      (v.best.date ? ' <em>' + prettyDate(v.best.date).toLowerCase() + '</em>' : ' <em>RM</em>') + '</span></div>'
    ).join('') + '</div>';
  }
  return html;
}

function liftsPanelHtml(allSets, dateBySession, detail) {
  const byEx = liftEntries(allSets, dateBySession);
  const rows = [];
  LIFT_FAMILIES.forEach((f) => {
    const st = liftStatsIds(familyIds(f), byEx);
    if (st) rows.push(liftRowHtml(f.name, st, detail));
  });
  SOLO_LIFTS.forEach((n) => {
    const st = liftStats([n], byEx);
    if (st) rows.push(liftRowHtml(n, st, false));
  });
  return rows;
}

/* ---------- Calendário de pontos (últimos 3 meses) ---------- */

function dotCalendarHtml(sessions) {
  const days = {};
  sessions.forEach((s) => { days[s.date] = (days[s.date] || 0) + 1; });
  const today = todayISO();
  const t = new Date(today + 'T00:00:00');
  const months = [];
  for (let k = 2; k >= 0; k--) months.push(new Date(t.getFullYear(), t.getMonth() - k, 1));
  const label = (d) => d.toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '');
  return '<div class="dcal">' + months.map((m) => {
    const lead = (m.getDay() + 6) % 7;   // segunda = 0
    const n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<i class="is-blank"></i>';
    let count = 0;
    for (let d = 1; d <= n; d++) {
      const iso = isoOf(new Date(m.getFullYear(), m.getMonth(), d));
      const c = days[iso] || 0;
      if (c) count++;
      const cls = iso === today ? 'is-today' + (c ? ' is-on' : '') + (c >= 2 ? ' is-two' : '') :iso > today ? 'is-future' : c >= 2 ? 'is-on is-two' : c ? 'is-on' : '';
      cells += '<i class="' + cls + '" title="' + iso + (c ? ' · ' + c + (c === 1 ? ' treino' : ' treinos') : '') + '"></i>';
    }
    return '<div class="dcal-m"><div class="dcal-h"><span>' + label(m) + '</span><b>' + count + '</b></div><div class="dcal-g">' + cells + '</div></div>';
  }).join('') + '</div>';
}

/* ---------- Lente Resumo ---------- */

async function renderDashResumo(sessions, allSets, body) {
  const host = $('#dash-resumo');
  if (!host) return;
  const thisWeek = weekKey(todayISO());
  const keyOf = {};   // weekKey uma vez por data, não 5 vezes por sessão
  sessions.forEach((s) => { if (!keyOf[s.date]) keyOf[s.date] = weekKey(s.date); });
  const week = sessions.filter((s) => keyOf[s.date] === thisWeek);
  const c = weekSlotCounts(week, '0000-00-00', '9999-99-99');
  const target = weeklyTarget + weeklyTarget2;
  const n = c[1] + c[2];

  // Média das 4 semanas anteriores (sem contar a actual).
  const prevKeys = [1, 2, 3, 4].map((i) => weekKey(addDaysISO(todayISO(), -7 * i)));
  const sumF = (arr, f) => arr.reduce((a, s) => a + (s[f] || 0), 0);
  const prevWeeks = prevKeys.map((k) => sessions.filter((s) => keyOf[s.date] === k));
  const avgPrev = (f) => prevWeeks.reduce((a, w) => a + sumF(w, f), 0) / 4;
  const mins = sumF(week, 'durationMin');
  const kcal = sumF(week, 'calories');

  // Plano alimentar desta semana.
  const monday = addDaysISO(todayISO(), -((new Date().getDay() + 6) % 7));
  let dietDone = 0, dietMarked = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDaysISO(monday, i);
    if (d > todayISO()) break;
    const st = dietStatus(d);
    if (st !== null) { dietMarked++; if (st) dietDone++; }
  }
  const hrs = week.filter((s) => s.avgHr).map((s) => s.avgHr);
  const hr = hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null;

  const wst = await weightStats(body);
  setRelWeights(body);
  const dateBySession = {};
  sessions.forEach((s) => { dateBySession[s.id] = s.date; });
  const lifts = liftsPanelHtml(allSets, dateBySession, false);
  const goalsHtml = await goalsTileHtml(wst, liftEntries(allSets, dateBySession));

  const hrHtml = await hrTileHtml(sessions);

  host.innerHTML =
    '<div class="dgrid">' +
      weekTileHtml(sessions) + hrHtml +
      tile({ cls: 'dt-ring', lens: 'sessoes',
        top: miniRing(target ? n / target : 0, n + '/' + target),
        label: 'Esta semana',
        sub: 'T1 ' + c[1] + '/' + weeklyTarget + ' · T2 ' + c[2] + '/' + weeklyTarget2 }) +
      tile({ cls: 'dt-ring', lens: 'corpo',
        top: miniRing(dietMarked ? dietDone / dietMarked : 0, dietMarked ? dietDone + '/' + dietMarked : '—'),
        label: 'Plano alimentar',
        sub: dietMarked ? 'dias cumpridos esta semana' : 'nenhum dia marcado' }) +
      weightTileHtml(wst) +
      goalsHtml +
      tile({ wide: true, cls: 'dt-cal', lens: 'sessoes', icon: 'calendar', top: dotCalendarHtml(sessions),
        label: 'Dias de treino', sub: 'Ponto cheio = treinaste; com anel = dois treinos; a cor marca hoje.' }) +
      tile({ icon: 'clock', value: mins ? String(mins) : '0', unit: 'min', label: 'Minutos esta semana',
        sub: 'média ' + Math.round(avgPrev('durationMin')) + ' nas 4 anteriores ' +
          deltaChip(mins - avgPrev('durationMin'), '', 'up', 0) }) +
      tile({ icon: 'flame', value: kcal ? kcal.toLocaleString('pt-PT') : '0', unit: 'kcal', label: 'Calorias esta semana',
        sub: (hr ? 'FC média ' + hr + ' bpm · ' : '') + 'média ' + Math.round(avgPrev('calories')).toLocaleString('pt-PT') + ' nas 4 anteriores' }) +
      (lifts.length
        ? '<div class="dtile is-wide dt-lifts" data-goto-lens="forca" role="button" tabindex="0">' +
            '<div class="dt-head">' + dIcon('dumbbell') + '<span class="dt-label">Levantamentos · melhor peso real</span><span class="dt-sub">vs há 3 meses</span></div>' +
            lifts.slice(0, 5).join('') + '</div>'
        : '') +
    '</div>';
}

/* ---------- Lente Força ---------- */

async function renderDashForca(allSets, dateBySession) {
  const host = $('#dash-forca');
  if (!host) return;
  setRelWeights(await DB.getBodyMetrics());
  const rows = liftsPanelHtml(allSets, dateBySession, true);
  host.innerHTML = rows.length
    ? '<div class="dtile is-wide dt-lifts"><div class="dt-head">' + dIcon('dumbbell') + '<span class="dt-label">Os teus levantamentos</span>' +
        '<span class="dt-sub">melhor peso real · vs há 3 meses</span></div>' + rows.join('') +
        '<p class="hint">O Clean junta todas as variações (squat, power, hang, clean and jerk) e mostra o ' +
        'peso mais alto que levantaste em qualquer uma, com a variação. O mesmo para o Snatch e o Jerk. ' +
        'Conta séries de trabalho e os RM registados; a variação compara com o melhor até há 3 meses.</p></div>'
    : '<div class="dtile is-wide"><div class="dt-label">Os teus levantamentos</div><div class="dt-sub">Ainda sem séries com carga.</div></div>';
}

/* ---------- Lente Corpo ---------- */

async function renderDashCorpo(body) {
  const host = $('#dash-corpo');
  if (!host) return;
  const st = await weightStats(body);
  const weeks = weeklyWeightAverages(body).slice(-8).reverse();
  let list = '';
  if (weeks.length) {
    list = '<div class="dtile is-wide"><div class="dt-head">' + dIcon('trend') + '<span class="dt-label">Semana a semana</span>' +
      '<span class="dt-sub">média das pesagens</span></div>' +
      weeks.map((w, i) => {
        const prev = weeks[i + 1];
        return '<div class="lrow"><div class="lrow-main"><b>' + weekLabel(w.key) + '</b>' +
          '<span>' + w.n + (w.n === 1 ? ' pesagem' : ' pesagens') + '</span></div>' +
          '<div class="lrow-val"><span class="lrow-kg">' + kgTxt(w.avg, 1) + ' kg</span>' +
          (prev ? deltaChip(w.avg - prev.avg, 'kg', st ? st.good : 'down') : '<span class="dchip is-none">—</span>') + '</div></div>';
      }).join('') +
      '<p class="hint">Com uma só pesagem na semana, essa semana vale menos: pesa-te 3 ou mais vezes, ' +
      'à mesma hora, para a média ser fiável.</p></div>';
  }
  host.innerHTML = '<div class="dgrid">' + weightTileHtml(st) + (await relStrengthTileHtml(body, st)) + '</div>' + list;
}

/* Força por kg de corpo contra o peso perdido: a prova de que a perda de
 * peso não está a custar força. */
async function relStrengthTileHtml(body, wst) {
  const [sessions, allSets] = await Promise.all([DB.getSessions(), DB.getAllSets()]);
  const dateBySession = {};
  sessions.forEach((s) => { dateBySession[s.id] = s.date; });
  setRelWeights(body);
  const sum = relStrengthSummary(allSets, dateBySession);
  if (!sum) return '';
  const back = wst ? wst.w12 || wst.first : null;
  const lost = wst && back ? wst.now.avg - back.avg : null;
  const falling = sum.avg < -3;
  return tile({
    wide: true, icon: 'dumbbell', lens: 'forca', cls: falling ? 'is-warn' : '',
    value: (sum.avg > 0 ? '+' : sum.avg < 0 ? '−' : '') + kgTxt(Math.abs(sum.avg), 0), unit: '% por kg',
    label: 'Força relativa · há 3 meses',
    sub: (lost != null ? 'Peso ' + (lost < 0 ? '−' : '+') + kgTxt(Math.abs(lost), 1) + ' kg em 12 semanas · ' : '') +
      'média de ' + sum.changes.length + (sum.changes.length === 1 ? ' levantamento' : ' levantamentos') + ': ' +
      sum.changes.map((c) => escapeHtml(c.name) + ' ' + (c.pct >= 0 ? '+' : '−') + kgTxt(Math.abs(c.pct), 0) + '%').join(', ') +
      (falling ? '. A força por kg está a cair: abranda a perda de peso ou sobe a proteína.' : '.')
  });
}

/* ---------- Lente Sessões: últimas 4 semanas contra as 4 anteriores ---------- */

function renderDashSessoes(sessions) {
  const host = $('#dash-sessoes');
  if (!host) return;
  const today = todayISO();
  const a0 = addDaysISO(today, -27), b0 = addDaysISO(today, -55), b1 = addDaysISO(today, -28);
  const cur = sessions.filter((s) => s.date >= a0 && s.date <= today);
  const prev = sessions.filter((s) => s.date >= b0 && s.date <= b1);
  const sum = (arr, f) => arr.reduce((a, s) => a + (typeof f === 'function' ? (f(s) || 0) : (s[f] || 0)), 0);
  const t = (arr) => sum(arr, sessionTrimp);
  const mk = (label, a, b, unit, digits, ic) => tile({
    icon: ic,
    value: Math.round(a).toLocaleString('pt-PT'), unit, label,
    sub: 'antes ' + Math.round(b).toLocaleString('pt-PT') + ' ' + deltaChip(a - b, '', 'up', digits || 0)
  });
  host.innerHTML = '<p class="dash-caption">Últimas 4 semanas, comparadas com as 4 anteriores</p><div class="dgrid">' +
    mk('Treinos', cur.length, prev.length, '', 0, 'calendar') +
    mk('Minutos', sum(cur, 'durationMin'), sum(prev, 'durationMin'), 'min', 0, 'clock') +
    mk('Calorias', sum(cur, 'calories'), sum(prev, 'calories'), 'kcal', 0, 'flame') +
    mk('Carga (TRIMP)', t(cur), t(prev), 'pts', 0, 'pulse') +
    mk('Carga pelo esforço', sum(cur, sessionSrpe), sum(prev, sessionSrpe), 'pts', 0, 'bolt') +
    rpeAvgTile(cur, prev) +
    '</div>';
}

/* ---------- Tema: Grafite (escuro) ou Papel (claro) ---------- */

const THEMES = { grafite: '#0A0A0B', papel: '#ECE7DF' };

function applyTheme(name) {
  const t = THEMES[name] ? name : 'grafite';
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEMES[t]);
  try { localStorage.setItem('st-theme', t); } catch (e) { /* sem armazenamento: fica só nesta sessão */ }
  document.querySelectorAll('#p-theme .seg').forEach((b) => b.classList.toggle('is-active', b.dataset.theme === t));
}

/* Cor de destaque: as cores estão no CSS (data-accent), aqui só se escolhe. */
const ACCENTS = ['salvia', 'laranja', 'azul', 'lima', 'violeta'];

function applyAccent(name) {
  const a = ACCENTS.indexOf(name) >= 0 ? name : 'salvia';
  document.documentElement.dataset.accent = a;
  try { localStorage.setItem('st-accent', a); } catch (e) { /* sem armazenamento: fica só nesta sessão */ }
  document.querySelectorAll('#p-accent .acc').forEach((b) => {
    const on = b.dataset.accent === a;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-checked', String(on));
  });
}

async function loadTheme() {
  const [theme, accent] = await Promise.all([DB.getSetting('theme', 'grafite'), DB.getSetting('accent', 'salvia')]);
  applyTheme(theme);
  applyAccent(accent);
}

function bindDashEvents() {
  // Os mosaicos levam à lente com o detalhe.
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('.dtile[data-goto-lens]');
    if (!t) return;
    currentLens = t.dataset.gotoLens;
    renderEvolution();
    window.scrollTo(0, 0);
  });
  // role="button": também abre com Enter ou Espaço.
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const t = ev.target.closest && ev.target.closest('.dtile[data-goto-lens]');
    if (!t) return;
    ev.preventDefault();
    t.click();
  });
  document.querySelectorAll('#p-theme .seg').forEach((b) => {
    b.addEventListener('click', async () => {
      applyTheme(b.dataset.theme);
      await DB.setSetting('theme', b.dataset.theme);
    });
  });
  document.querySelectorAll('#p-accent .acc').forEach((b) => {
    b.addEventListener('click', async () => {
      applyAccent(b.dataset.accent);
      await DB.setSetting('accent', b.dataset.accent);
      // Os gráficos já desenhados usam var(--load): mudam sozinhos.
    });
  });
}
