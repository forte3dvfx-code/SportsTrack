/* hreval.js — v37: avaliação do treino pela frequência cardíaca.
 *
 * Com os registos do relógio (hrBins, vindos da Ponte) conta-se o tempo em
 * cada zona; sem eles, só dá para olhar para a FC média, e isso é dito.
 * O que decide é o tempo acima de 80% e de 90% da FC máxima: num WOD com
 * pausas, a média esconde os picos. Os limites são regras simples desta app,
 * não um diagnóstico.
 *
 * hrEval(sessão, fcMax) é pura. Carregado depois do bridge.js. */

const HR_VERDICTS = [
  { label: 'Leve', what: 'recuperação', cls: 'lv-0' },
  { label: 'Moderado', what: 'base aeróbia', cls: 'lv-1' },
  { label: 'Forte', what: 'perto do limiar', cls: 'lv-2' },
  { label: 'Muito forte', what: 'alta intensidade', cls: 'lv-3' }
];

function hrEval(s, maxHr) {
  if (!s || !maxHr) return null;
  const z = hrZoneSeconds(s.hrBins, maxHr);
  const total = z ? z.reduce((a, b) => a + b, 0) : 0;
  // Se o relógio só apanhou uma parte pequena do treino, as zonas enganam.
  if (total >= 300 && (!s.durationMin || total >= s.durationMin * 60 * 0.5)) {
    const min = (i) => z.slice(i).reduce((a, b) => a + b, 0) / 60;
    const all = total / 60, mod = min(2), hard = min(3), max = min(4);
    const lv = max >= 8 || (max >= 4 && max / all >= 0.2) ? 3
      : hard >= 15 || (hard >= 5 && hard / all >= 0.35) ? 2
      : mod >= 15 || (mod >= 5 && mod / all >= 0.4) ? 1 : 0;
    return { lv, z, all, hard, max, byZones: true };
  }
  if (!s.avgHr) return null;
  const pct = s.avgHr / maxHr * 100;
  return { lv: pct >= 85 ? 3 : pct >= 77 ? 2 : pct >= 67 ? 1 : 0, pct, byZones: false };
}

if (typeof module !== 'undefined') module.exports = { hrEval };

const hrChip = (e) => '<span class="lvchip ' + HR_VERDICTS[e.lv].cls + '">' + HR_VERDICTS[e.lv].label + '</span>';
const hrMin = (m) => (m > 0 && m < 1 ? 'menos de 1' : String(Math.round(m)));

/* Uma barra com o tempo por zona. */
function hrStripHtml(e) {
  if (!e.byZones) return '';
  return '<div class="hr-strip" role="img" aria-label="Tempo por zona: ' + e.z.map((v, i) => 'zona ' + (i + 1) + ' ' + Math.round(v / 60) + ' min').join(', ') + '">' +
    e.z.map((v, i) => (v ? '<i class="z' + i + '" style="flex:' + v + '"></i>' : '')).join('') + '</div>';
}

function hrFactTxt(e) {
  if (!e.byZones) return 'FC média a ' + Math.round(e.pct) + '% da máxima. Sem os registos do relógio não dá para ver os picos.';
  if (e.hard < 0.5) return 'Quase não passaste dos 80% da FC máxima.';
  return hrMin(e.hard) + ' min acima de 80% da FC máxima (' + Math.round(e.hard / e.all * 100) + '% do treino)' +
    (e.max >= 0.5 ? ', ' + hrMin(e.max) + ' deles acima de 90%.' : '.');
}

/* O que há para dizer além do facto: comparação com o habitual, esforço que
 * marcaste, força e FC máxima desatualizada. */
function hrInsights(s, e, sessions, hasSets) {
  const out = [];
  if (e.byZones) {
    const slot = sessionSlot(s);
    const prev = sessions.filter((x) => x.id !== s.id && x.date <= s.date && sessionSlot(x) === slot)
      .sort((a, b) => b.date.localeCompare(a.date)).map((x) => hrEval(x, hrProfile.maxHr)).filter((x) => x && x.byZones).slice(0, 5);
    if (prev.length >= 2) {
      const d = Math.round(e.hard - prev.reduce((a, x) => a + x.hard, 0) / prev.length);
      out.push(Math.abs(d) < 3 ? 'Tempo forte dentro do teu habitual no Treino ' + slot + '.'
        : Math.abs(d) + ' min ' + (d > 0 ? 'a mais' : 'a menos') + ' acima de 80% do que a média dos teus últimos ' + prev.length + ' no Treino ' + slot + '.');
    }
  }
  const lr = rpeLevel(s.rpe);
  if (lr != null && lr - e.lv >= 2) {
    out.push('Marcaste ' + s.rpe + '/10, mas o coração não subiu tanto: ' + (hasSets ? 'normal com muita força, ou sinal de cansaço.' : 'pode ser cansaço ou esforço muscular local.'));
  } else if (lr != null && e.lv - lr >= 2) {
    out.push('Marcaste só ' + s.rpe + '/10 com o coração alto: ou estás em boa forma, ou a FC máxima nas Definições está baixa.');
  } else if (hasSets && e.lv <= 1) {
    out.push('Inclui força: a FC conta pouco desse trabalho.');
  }
  if (s.maxHr && s.maxHr > hrProfile.maxHr) {
    out.push('Chegaste a ' + Number(s.maxHr) + ' bpm, acima da FC máxima que a app usa (' + hrProfile.maxHr + '). Atualiza-a nas Definições, senão as zonas saem altas demais.');
  } else if (hrProfile.estimated) {
    out.push('A FC máxima é estimada pela idade. Com a tua, as zonas ficam certas.');
  }
  return out;
}

function hrVerdictHtml(s, sessions, hasSets) {
  const e = hrEval(s, hrProfile.maxHr);
  if (!e) return '';
  return '<div class="hr-eval"><div class="hr-top"><b>Pela FC: ' + HR_VERDICTS[e.lv].what + '</b>' + hrChip(e) + '</div>' +
    '<p>' + hrFactTxt(e) + '</p>' + hrInsights(s, e, sessions, hasSets).map((t) => '<p>' + escapeHtml(t) + '</p>').join('') + '</div>';
}

/* ---------- Resumo ---------- */

/* Sessões avaliadas, da mais recente para a mais antiga. */
function hrRows(sessions) {
  return sessions.map((s) => ({ s, e: hrEval(s, hrProfile.maxHr) })).filter((x) => x.e)
    .sort((a, b) => b.s.date.localeCompare(a.s.date) || sessionSlot(b.s) - sessionSlot(a.s));
}

/* Leitura dos últimos 7 dias e o que fazer a seguir. */
function hrWeekAdvice(rows) {
  const from = addDaysISO(todayISO(), -6);
  const week = rows.filter((x) => x.s.date >= from && x.s.date <= todayISO());
  if (!week.length) return null;
  const strongDays = new Set(week.filter((x) => x.e.lv >= 2).map((x) => x.s.date));
  let d = strongDays.has(todayISO()) ? todayISO() : addDaysISO(todayISO(), -1), run = 0;
  while (strongDays.has(d)) { run++; d = addDaysISO(d, -1); }
  const hard = week.reduce((a, x) => a + (x.e.byZones ? x.e.hard : 0), 0);
  const n = strongDays.size;
  const base = n + (n === 1 ? ' dia forte' : ' dias fortes') + ' em 7' + (week.some((x) => x.e.byZones) ? ' · ' + Math.round(hard) + ' min acima de 80%' : '');
  if (run >= 3) return { base, warn: true, txt: run + ' dias fortes seguidos: faz o próximo leve para recuperar.' };
  if (n >= 5) return { base, warn: true, txt: 'Muitos dias fortes esta semana: junta um ou dois leves.' };
  if (!n && week.length >= 3) return { base, warn: false, txt: 'Semana leve para o coração: há margem para um treino forte.' };
  return { base, warn: false, txt: 'Dias fortes e leves equilibrados.' };
}

async function hrTileHtml(sessions) {
  await loadHrProfile();
  const withHr = sessions.some((s) => s.avgHr || s.hrBins);
  if (!hrProfile.maxHr) {
    return withHr ? tile({ wide: true, icon: 'heart', label: 'Treino pela FC', sub: 'Preenche a FC máxima em Definições para a app avaliar cada treino.' }) : '';
  }
  const rows = hrRows(sessions.filter((s) => s.date >= addDaysISO(todayISO(), -28)));
  if (!rows.length) return '';
  const { s, e } = rows[0];
  const w = hrWeekAdvice(rows);
  return '<div class="dtile is-wide dt-hr" data-open-hr role="button" tabindex="0">' +
    '<div class="dt-head">' + dIcon('heart') + '<span class="dt-label">Último treino pela FC</span><span class="dt-sub">T' + sessionSlot(s) + ' · ' + prettyDate(s.date).toLowerCase() + '</span></div>' +
    '<div class="hr-top"><b>' + HR_VERDICTS[e.lv].label + '<small> · ' + HR_VERDICTS[e.lv].what + '</small></b></div>' + hrStripHtml(e) +
    '<div class="dt-sub">' + hrFactTxt(e) + '</div>' +
    (w ? (w.warn ? '<div class="dt-alert">' + dIcon('bolt') + '<span>' + w.base + '. ' + w.txt + '</span></div>'
      : '<div class="dt-sub hr-week"><b>' + w.base + '.</b> ' + w.txt + '</div>') : '') + '</div>';
}

async function openHrSheet() {
  await loadHrProfile();
  const [sessions, sets] = await Promise.all([DB.getSessions(), DB.getAllSets()]);
  const rows = hrRows(sessions).slice(0, 12);
  if (!rows.length) return;
  const hasSets = new Set(sets.map((x) => x.sessionId));
  const div = document.createElement('div');
  const first = rows[0];
  div.innerHTML = hrVerdictHtml(first.s, sessions, hasSets.has(first.s.id)) + hrZonesHtml(first.e.byZones ? first.s.hrBins : null, hrProfile.maxHr) +
    (rows.length > 1 ? '<p class="xc-cap">Treinos anteriores</p>' + rows.slice(1).map(({ s, e }) =>
      '<div class="crow hr-row"><div class="crow-main"><b>' + prettyDate(s.date) + ' · T' + sessionSlot(s) + '</b><span>' +
      (e.byZones ? hrMin(e.hard) + ' min acima de 80%' + (e.max >= 0.5 ? ', ' + hrMin(e.max) + ' acima de 90%' : '') : 'só FC média, ' + Math.round(e.pct) + '%') + '</span>' +
      hrStripHtml(e) + '</div><div class="crow-val">' + hrChip(e) + '</div></div>').join('') : '') +
    '<p class="hint">Muito forte: 8 min ou mais acima de 90% da FC máxima. Forte: 15 min ou mais acima de 80%. Moderado: 15 min ou mais acima de 70%. ' +
    'Em treinos curtos conta a percentagem do tempo. São regras desta app para comparares treinos, não um diagnóstico.</p>';
  openSheet({ title: 'Treinos pela FC', kicker: 'FC máxima ' + hrProfile.maxHr + ' bpm' + (hrProfile.estimated ? ' (estimada)' : ''), icon: 'heart', nodes: [div] });
}

function bindHrEvents() {
  document.addEventListener('click', (ev) => { if (ev.target.closest('[data-open-hr]')) openHrSheet(); });
  document.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[data-open-hr]')) { ev.preventDefault(); openHrSheet(); }
  });
  // No registo, a avaliação acompanha o que escreves.
  ['#f-avghr', '#f-duration'].forEach((q) => $(q).addEventListener('change', renderEditorHr));
}
