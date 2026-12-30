/* bridge.js — v36: recebe um exercício da app "Ponte Garmin" (Android), que o
 * lê do Health Connect e abre este site com os valores a seguir ao "#".
 * O browser nunca envia essa parte do endereço ao servidor. Aqui lê-se uma
 * vez, limpa-se do endereço e mostra-se: só grava quando guardas a sessão.
 *
 * parseBridgeHash(hash) é pura (testável em node). O link pode vir de
 * qualquer lado, por isso todos os valores são validados.
 *
 * Carregado depois do wodpaste.js e antes do app.js. */

function parseBridgeHash(hash) {
  const m = String(hash || '').match(/^#garmin=(.+)$/);
  if (!m || m[1].length > 6000) return null;
  let o;
  try { o = JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  if (!/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(o.d) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(o.h)) return null;
  const num = (v, min, max) => (typeof v === 'number' && isFinite(v) && v >= min && v <= max ? Math.round(v) : null);
  const sec = num(o.s, 60, 86400);
  if (!sec) return null;
  const bins = {};
  let any = false;
  if (o.b && typeof o.b === 'object') {
    Object.keys(o.b).slice(0, 60).forEach((k) => {
      const bpm = num(Number(k), 30, 240), s = num(o.b[k], 1, 86400);
      if (bpm != null && s != null) { bins[bpm] = s; any = true; }
    });
  }
  const txt = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return {
    date: o.d, clock: o.h, sec, type: txt(o.t, 40) || 'Exercício', title: txt(o.n, 80), isRun: o.r === 1,
    calories: num(o.k, 1, 10000), calKind: o.kt === 'active' ? 'active' : 'total', calApprox: o.ka === 1,
    avgHr: num(o.hr, 30, 240), maxHr: num(o.hx, 30, 240), hrBins: any ? bins : null, dist: num(o.m, 1, 300000)
  };
}

/* Segundos por zona (% da FC máxima): <60, 60–70, 70–80, 80–90, 90+.
 * As classes têm 5 bpm; conta o meio de cada uma. */
function hrZoneSeconds(bins, maxHr) {
  if (!bins || !maxHr) return null;
  const z = [0, 0, 0, 0, 0];
  Object.keys(bins).forEach((k) => {
    const p = (Number(k) + 2.5) / maxHr * 100;
    z[p < 60 ? 0 : p < 70 ? 1 : p < 80 ? 2 : p < 90 ? 3 : 4] += bins[k];
  });
  return z;
}

function hrZonesHtml(bins, maxHr) {
  const z = hrZoneSeconds(bins, maxHr);
  if (!z) return '';
  const total = z.reduce((a, b) => a + b, 0) || 1;
  const names = ['Muito leve', 'Leve', 'Moderada', 'Forte', 'Máxima'];
  const ranges = ['< 60%', '60–70%', '70–80%', '80–90%', '90%+'];
  return '<div class="hz">' + z.map((s, i) => '<div class="hz-row"><span>' + names[i] + ' <small>' + ranges[i] + '</small></span>' +
    '<i><u class="z' + i + '" style="width:' + (s / total * 100).toFixed(1) + '%"></u></i><b>' +
    (s > 0 && s < 60 ? '< 1' : Math.round(s / 60)) + ' min</b></div>').join('') + '</div>';
}

if (typeof module !== 'undefined') module.exports = { parseBridgeHash, hrZoneSeconds };

/* ---------- Painel ---------- */

let bridgeAct = null;

/* Data e hora de início são a identidade da atividade, venha ela do CSV do
 * Garmin ou da ponte: assim não entra duas vezes. */
const garminKey = (ext) => String(ext || '').slice(0, 23);   // "garmin:AAAA-MM-DD HH:MM"

/* A previsão de peso conta com calorias totais (desconta ela o repouso).
 * Se só vieram as de atividade, soma-se aqui o mesmo repouso. */
async function bridgeCalories(a) {
  if (a.calories == null || a.calKind === 'total') return a.calories;
  const [h, by, sex, body] = await Promise.all([DB.getSetting('heightCm', 0), DB.getSetting('birthYear', 0),
    DB.getSetting('sex', ''), DB.getBodyMetrics()]);
  const w = body.filter((x) => x.weightKg != null).sort((x, y) => x.date.localeCompare(y.date)).pop();
  if (!w || !Number(h) || !Number(by) || !sex) return a.calories;
  const bmr = mifflinStJeor(w.weightKg, Number(h), new Date().getFullYear() - Number(by), sex);
  return Math.round(a.calories + bmr * 1.2 / 1440 * a.sec / 60);
}

async function takeBridgeActivity() {
  if (!/^#garmin=/.test(location.hash)) return false;
  const a = parseBridgeHash(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  if (!a) { toast('Não consegui ler o exercício da Ponte.'); return false; }
  a.ext = 'garmin:' + a.date + ' ' + a.clock + ' ' + a.type;
  a.calories = await bridgeCalories(a);
  bridgeAct = a;
  await loadHrProfile();   // no arranque ainda não foi lida
  const all = await DB.getSessions();
  const dup = all.find((s) => garminKey(s.externalId) === garminKey(a.ext));
  const free = dup ? [] : all.filter((s) => s.date === a.date && !s.externalId).sort((x, y) => sessionSlot(x) - sessionSlot(y));
  const row = (icon, label, value) => (value ? '<div class="wsum-row">' + dIcon(icon) + '<div class="wsum-t"><span>' + label + '</span></div><b class="wsum-v">' + escapeHtml(value) + '</b></div>' : '');
  const div = document.createElement('div');
  div.className = 'bridge-sheet';
  div.innerHTML = '<div class="wsum">' + row('clock', 'Duração', Math.round(a.sec / 60) + ' min') +
    row('flame', 'Calorias', a.calories != null ? (a.calApprox ? '≈ ' : '') + a.calories + ' kcal' : '') +
    row('heart', 'FC média', a.avgHr ? a.avgHr + ' bpm' : '') + row('pulse', 'FC máxima', a.maxHr ? a.maxHr + ' bpm' : '') +
    row('ruler', 'Distância', a.dist ? (a.dist / 1000).toFixed(2).replace('.', ',') + ' km' : '') + '</div>' +
    hrVerdictHtml({ date: a.date, durationMin: Math.round(a.sec / 60), avgHr: a.avgHr, maxHr: a.maxHr, hrBins: a.hrBins, slot: a.isRun ? 2 : 1 }, all, false) +
    hrZonesHtml(a.hrBins, hrProfile.maxHr) +
    (a.hrBins && !hrProfile.maxHr ? '<p class="hint">Preenche a FC máxima em Definições para veres o tempo por zona.</p>' : '') +
    (a.calApprox ? '<p class="hint">Calorias aproximadas: o Garmin gravou-as em blocos maiores do que o treino. Confirma no relógio.</p>' : '') +
    (dup ? '<p class="hint">Este exercício já está numa sessão tua.</p><button type="button" class="btn-primary sheet-cta" data-bridge="' + escapeHtml(dup.id) + '">Abrir essa sessão</button>'
      : free.map((s) => '<button type="button" class="btn-primary sheet-cta" data-bridge="' + escapeHtml(s.id) + '">Completar o Treino ' + sessionSlot(s) + ' desse dia</button>').join('') +
        '<button type="button" class="' + (free.length ? 'btn-secondary' : 'btn-primary sheet-cta') + '" data-bridge="">Criar sessão nova</button>');
  openSheet({ title: a.title || a.type, kicker: 'Garmin · ' + shortDate(a.date) + ' às ' + a.clock, icon: 'pulse', nodes: [div] });
  return true;
}

async function useBridgeActivity(id) {
  const a = bridgeAct;
  if (!a) return;
  if (!$('#view-editor').hidden && !confirm('Tens uma sessão aberta. Sair dela sem guardar?')) return;
  bridgeAct = null;
  closeSheet(true);
  await openEditor(id || null);
  if (garminKey(editor.externalId) === garminKey(a.ext)) return;   // já lá estava
  const put = (sel, v) => { if (v != null && $(sel).value === '') $(sel).value = v; };
  if (!id) {
    $('#f-date').value = a.date;
    const slots = new Set((await DB.getSessions()).filter((s) => s.date === a.date).map(sessionSlot));
    setEditorSlot(a.isRun ? (slots.has(2) && !slots.has(1) ? 1 : 2) : (slots.has(1) ? 2 : 1));
    fillPresetSelect(a.date);
    editor.source = 'garmin';
    if (a.isRun && a.dist) fillBridgeRun(a);
  }
  put('#f-duration', Math.max(1, Math.round(a.sec / 60)));
  put('#f-calories', a.calories);
  put('#f-avghr', a.avgHr);
  editor.externalId = a.ext;
  editor.maxHr = a.maxHr;
  editor.hrBins = a.hrBins;
  renderEditorHr();
  toast('Preenchido com os dados do Garmin. Confirma e guarda.');
}

function fillBridgeRun(a) {
  const run = exercises.find((e) => e.name.toLowerCase() === 'run');
  if (!run) return;
  $('#f-wod-name').value = 'Corrida';
  $('#f-wod-min').value = Math.floor(a.sec / 60);
  $('#f-wod-sec').value = a.sec % 60;
  wodMovements = [{ exerciseId: run.id, qty: a.dist, weightKg: null, everyRound: false, scheme: null }];
  renderWodMovements();
  refreshWodFields();
}

/* FC máxima e zonas, por baixo das métricas da sessão. */
async function renderEditorHr() {
  const host = $('#f-hr-extra');
  const ed = editor;
  const avgHr = numOrNull($('#f-avghr').value);
  if (!ed || (!ed.maxHr && !ed.hrBins && !avgHr)) { host.innerHTML = ''; return; }
  await loadHrProfile();
  const sessions = await DB.getSessions();
  if (editor !== ed) return;
  const now = { id: ed.id, date: $('#f-date').value || todayISO(), slot: ed.slot, rpe: ed.rpe || null, durationMin: numOrNull($('#f-duration').value),
    avgHr: numOrNull($('#f-avghr').value), maxHr: ed.maxHr, hrBins: ed.hrBins };
  host.innerHTML = hrVerdictHtml(now, sessions, ed.groups.length > 0) +
    (ed.maxHr ? '<p class="hint">FC máxima neste treino: ' + Number(ed.maxHr) + ' bpm</p>' : '') + hrZonesHtml(ed.hrBins, hrProfile.maxHr);
}

function bindBridgeEvents() {
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-bridge]');
    if (b) useBridgeActivity(b.dataset.bridge);
  });
  // A app já aberta recebe o exercício sem recarregar.
  window.addEventListener('hashchange', takeBridgeActivity);
}
