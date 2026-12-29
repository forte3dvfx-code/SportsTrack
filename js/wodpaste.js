/* wodpaste.js — v35: "Colar treino". Lê o texto do treino do dia (copiado da
 * app da box) e preenche o WOD: formato, rondas, limite, movimentos,
 * quantidades e cargas. Tudo no telemóvel, sem rede.
 *
 * parseWodText(texto, nomesDoCatálogo) é pura (não toca no DOM nem na BD).
 * O que não reconhece não é inventado: aparece numa lista para veres.
 *
 * Carregado depois do progress.js e antes do app.js. */

/* ---------- Leitura ---------- */

const WP_DB = '(?:db|dbs|dumbbells?|dumbells?|halteres?)';
const WP_KB = '(?:kb|kbs|kt|ktb|kettlebells?)';

/* [expressão, nome no catálogo]. Ganha sempre a correspondência mais longa.
 * m: / c: = máquinas, com a versão em metros e em calorias. */
const WP_ALIASES = [
  // Barra
  ['back squats?', 'Back Squat'], ['front squats?', 'Front Squat'], ['(?:overhead squats?|ohs)', 'Overhead Squat'],
  ['(?:deadlifts?|dead lifts?|dl)', 'Deadlift'], ['(?:sumo deadlift high pulls?|sdhp)', 'Sumo Deadlift High Pull'],
  ['(?:cleans? ?(?:&|and|e|n) ?jerks?|c ?& ?j)', 'Clean and Jerk'],
  ['hang power cleans?', 'Hang Power Clean'], ['hang squat cleans?', 'Hang Squat Clean'], ['hang cleans?', 'Hang Clean'],
  ['power cleans?', 'Power Clean'], ['squat cleans?', 'Squat Clean'], ['cleans?', 'Clean'],
  ['hang power snatch(?:es)?', 'Hang Power Snatch'], ['hang snatch(?:es)?', 'Hang Snatch'],
  ['power snatch(?:es)?', 'Power Snatch'], ['squat snatch(?:es)?', 'Squat Snatch'], ['snatch(?:es)?', 'Snatch'],
  ['push press(?:es)?', 'Push Press'], ['push jerks?', 'Push Jerk'], ['split jerks?', 'Split Jerk'],
  ['(?:shoulder to overhead|s2oh|stoh|sto)', 'Shoulder to Overhead', 'barbell'],
  ['(?:strict press(?:es)?|shoulder press(?:es)?)', 'Strict Press'], ['bench press(?:es)?', 'Bench Press'],
  ['thrusters?', 'Thruster'], ['clusters?', 'Cluster', 'barbell'], ['bent over rows?', 'Bent Over Row'],
  // Halteres e kettlebell
  ['(?:alt(?:ernating|\\.)? )?' + WP_DB + ' (?:alt(?:ernating|\\.)? )?(?:power )?snatch(?:es)?', 'Dumbbell Snatch'],
  ['(?:alt(?:ernating|\\.)? )?' + WP_DB + ' hang (?:power )?snatch(?:es)?', 'Dumbbell Hang Snatch', 'dumbbell'],
  [WP_DB + ' thrusters?', 'Dumbbell Thruster'], [WP_DB + ' bench(?: press(?:es)?)?', 'Dumbbell Bench Press'],
  [WP_DB + ' (?:hang )?(?:power )?cleans? ?(?:&|and|e) ?jerks?', 'Dumbbell Hang Clean and Jerk'],
  ['(?:back rack |front rack )?' + WP_DB + ' (?:alt(?:ernating|\\.)? )?reverse lunges?', 'Dumbbell Reverse Lunge'],
  ['devils? press(?:es)?', 'Devil Press'],
  ['(?:' + WP_KB + ' ?swings?|american swings?|russian swings?)', 'Kettlebell Swing'],
  ['(?:' + WP_KB + ' )?goblet squats?', 'Goblet Squat'],
  ["farmer'?s? (?:carry|carries|walks?)", 'Farmers Carry'],
  // Ginástica
  ['strict (?:pull ?ups?)', 'Strict Pull Up', 'gymnastics'], ['(?:kipping |butterfly )?pull ?ups?', 'Pull-up'],
  ['(?:chest to bars?|chest 2 bar|c2b|ctb)(?: pull ?ups?)?', 'Chest to Bar'],
  ['(?:bar muscle ?ups?|bmu|ring ?/ ?bar muscle ?ups?|bar ?/ ?ring muscle ?ups?)', 'Bar Muscle-up'],
  ['(?:ring muscle ?ups?|rmu)', 'Ring Muscle-up'], ['muscle ?ups?', 'Muscle-up'],
  ['(?:toes? to(?: bar)?|toes 2 bar|t2b|ttb)', 'Toes to Bar'],
  ['(?:hand ?stand push ?ups?|hspu)', 'Handstand Push-up'], ['(?:hand ?stand walks?|hsw)', 'Handstand Walk'],
  ['ring dips?', 'Ring Dip'], ['hand ?release push ?ups?', 'Hand-Release Push-up', 'other'],
  ['pike push ?ups?', 'Pike Push-up', 'other'], ['push ?ups?', 'Push-up'],
  ['hol+ow rocks?', 'Hollow Rock'], ['(?:inverted )?chinese planks?', 'Chinese Plank'],
  ['side planks?', 'Side Plank', 'gymnastics', 's'], ['planks?', 'Plank', 'other'],
  ['rope climbs?', 'Rope Climb'], ['wall walks?', 'Wall Walk', 'other'],
  ['v ?ups?', 'V-up', 'other'], ['ghd(?: sit ?ups?)?', 'GHD Sit-up'], ['(?:ab ?mat )?sit ?ups?', 'Sit-up'],
  // Saltos, bolas, lunges
  ['box jumps? overs?', 'Box Jump Over'], ['box jumps?', 'Box Jump'],
  ['box step ?(?:ups?|overs?)(?: overs?)?', 'Box Step Over', 'other'],
  ['burpees? (?:over (?:the )?)?box(?: jumps?)?(?: overs?)?', 'Burpee Box Jump Over'], ['burpees? broad jumps?', 'Burpee Broad Jump'],
  ['(?:burpees? (?:over|facing) (?:the )?bar(?:bell)?|(?:bar|lateral bar) facing burpees?|burpees? over (?:the )?barbell)', 'Burpee Over Bar'],
  ['burpees? over (?:the )?' + WP_DB, 'Burpee Over Dumbbell'], ['burpees? to (?:a )?plates?', 'Burpee to Plate'],
  ['burpees? pull ?ups?', 'Burpee Pull-up', 'other'], ['burpees?', 'Burpee'],
  ['(?:wall ?balls?(?: shots?)?|w ?balls?|wb|wbs)', 'Wall Ball'],
  ['slam(?: \\d+ ?kg)? ?balls? cleans?', 'Slam Ball Clean'],
  ['slam ?balls? over (?:the )?shoulders?', 'Slam Ball Over Shoulder'],
  ['slam ?balls? (?:carry|carries)', 'Slam Ball Carry'], ['slam ?balls?', 'Slam Ball', 'other'],
  ['(?:wa?l?a?l?king|wk|walk) ?lo?unges?', 'Walking Lunge'], ['sandbag lunges?', 'Sandbag Lunge', 'other'],
  ['(?:alt(?:ernating|\\.)? )?reverse lunges?', 'Reverse Lunge', 'other'],
  ['jumping lunges?', 'Jumping Lunge', 'other'], ['(?:alt(?:ernating|\\.)? )?lunges?', 'Lunge', 'other'],
  ['(?:jump(?:ing)?|jump) squats?', 'Jumping Squat', 'other'], ['air squats?', 'Air Squat', 'other'],
  ['(?:double ?unders?|dus?)', 'DoubleUnder'], ['jumping jacks?', 'Jumping Jack', 'other'],
  ['mountain climbers?', 'Mountain Climber', 'other'], ['sprawls?', 'Sprawl', 'other'],
  ['back extensions?', 'Back Extension'],
  ['pal+of+ (?:banded )?(?:press(?:es)?|rotations?)', 'Pallof Press'],
  // Trenó, corrida e máquinas
  ['sled push(?:es)?', 'Sled Push'], ['sled pulls?', 'Sled Pull', 'other'],
  ['sprints? uphill', 'Sprint Uphill'], ['(?:run|running|corrida)', 'Run'],
  ['(?:row erg|rowing|rower|row|remo)', 'm:Row Meters|c:Row Cals'],
  ['(?:ski ?erg|ski)', 'm:Ski Meters|c:Ski Cals'],
  ['(?:echo ?/ ?assault bikes?|assault ?/ ?echo bikes?|echo ?bikes?|assault ?bikes?|air ?bikes?)', 'm:Echo Bike Meters|c:Echo Bike Cals'],
  ['(?:bike ?erg|erg ?bike|c2 bike)', 'm:Erg Cals|c:Erg Cals'], ['(?:any erg|ergs?)', 'm:Erg Cals|c:Erg Cals']
];

const WP_HOLDS = /^(plank|side plank|chinese plank)$/i;
const WP_NUMWORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twelve: 12, fifteen: 15, twenty: 20 };

function wpKey(name) {
  return String(name).toLowerCase().replace(/dumbell/g, 'dumbbell').replace(/[^a-z0-9]/g, '');
}

/* Minúsculas, sem acentos nem hífenes entre palavras. As trocas mantêm o
 * essencial legível para as expressões de cima. */
function wpNormalize(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ')
    // Letras gregas iguais às latinas, que aparecem nos textos da box.
    .replace(/[ΤτΟοΙΑαΕΡρ]/g, (c) => ({ 'Τ': 'T', 'τ': 't', 'Ο': 'O', 'ο': 'o', 'Ι': 'I', 'Α': 'A', 'α': 'a', 'Ε': 'E', 'Ρ': 'P', 'ρ': 'p' }[c]))
    .replace(/[’‘´`]/g, "'").replace(/[“”″]/g, '"').replace(/[–—−]/g, '-').replace(/×/g, 'x')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/([a-z])-(?=[a-z])/g, '$1 ')
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b(?! ?arm)/g, (w) => String(WP_NUMWORDS[w]))
    .replace(/(\d)\s*mm\s*\/\s*\d+\s*ff(\s*\/\s*\d+\s*mf)?/g, '$1')
    .replace(/\be(\d)mom\s*(?:x|for|:)?\s*(\d+)/g, 'every $1 minutes for $2 minutes')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
}

const wpNum = (s) => Number(String(s).replace(',', '.'));
/* "2.30 minutos" é 2 min 30 s. */
function wpMinutes(s) {
  const m = String(s).match(/^(\d+)[.:](\d{2})$/);
  return m ? Number(m[1]) + Number(m[2]) / 60 : wpNum(s);
}

/* "21-15-9", "12/9/6", "10-9-8-...-1" → { sum, txt } */
function wpScheme(raw) {
  const dots = /\.{2,}|…/.test(raw);
  let n = (raw.match(/\d+/g) || []).map(Number);
  if (n.length < 3) return null;
  if (dots) {
    const end = n[n.length - 1], step = n[1] - n[0];
    const out = [];
    if (!step || (end - n[0]) / step < 0 || (end - n[0]) / step > 100) return null;
    for (let v = n[0]; step > 0 ? v <= end : v >= end; v += step) out.push(v);
    n = out;
  }
  return { sum: n.reduce((a, b) => a + b, 0), txt: n.join('-') };
}

function wpFormat(t) {
  let m;
  const out = { format: 'forTime', capMin: null, rounds: null, interval: false, guessed: false };
  if ((m = t.match(/(?:time ?)?cap(?: de| of)?\s*[=:]?\s*(\d+)/)) || (m = t.match(/(\d+)\s*(?:min(?:ute|uto)?s?|')\s*(?:time )?cap/))) out.capMin = Number(m[1]);
  if (/\bamrap\b|as many (?:rounds|reps)/.test(t)) {
    out.format = 'amrap';
    m = t.match(/amrap\s*(?:de|in|of|:)?\s*(\d+)/) || t.match(/(\d+)\s*(?:min(?:ute|uto)?s?|')?\s*amrap/) ||
      t.match(/as many (?:rounds|reps)[^\n]*?in (\d+)/);
    if (m) out.capMin = Number(m[1]);
  } else if (/against an? \d+|every \d+(?:[.:]\d+)? ?min[^\n]* for \d+|\d+ ?(?:sec\w*|s|") of max|max cals?\b[^]*rest \d/.test(t)) {
    out.format = 'other'; out.interval = true;
  } else if (/\bemom\b|every minute/.test(t)) {
    out.format = 'emom';
    m = t.match(/emom\s*(?:de|for|:|x)?\s*(\d+)/) || t.match(/(\d+)\s*(?:min(?:ute|uto)?s?|')?\s*emom/) || t.match(/every minute[^\n]*?for (\d+)/);
    if (m) out.capMin = Number(m[1]);
  } else if (!/for time|para tempo|rft|cap\b/.test(t)) out.guessed = true;
  m = t.match(/(\d+) ?(?:rounds?|rondas?|rft)\b/) || t.match(/(\d+) (?:total )?(?:sets?|series)\b/);
  if (m && out.format !== 'amrap') out.rounds = Number(m[1]);
  return out;
}

function parseWodText(text, catalog) {
  const original = String(text || '').trim();
  const notes = [], unknown = [];
  const lines = wpNormalize(original).split('\n');

  // Só interessa a parte de condicionamento: depois do último título dela.
  const isTitle = (l) => /^[^\d]*\b(definition|conditioning|metcon|wod|intervals)\W*$/.test(l) &&
    !/^\*/.test(l) && l.split(' ').length <= 7;
  let start = 0;
  lines.forEach((l, i) => { if (isTitle(l)) start = i + 1; });
  if (start >= lines.length) start = 0;
  if (lines.slice(0, Math.max(0, start - 1)).some((l) => /\d/.test(l))) {
    notes.push('O texto tem uma parte antes do WOD (força ou core). Ficou só na descrição.');
  }
  // As linhas com * são recomendações do treinador; "1." ou "A)" são estações.
  const station = /^(?:\d+[.)]|[a-f][).:]|min(?:uto|ute)?s? ?\d+ ?[:.)-])\s+(?=\S)/;
  const kept = lines.slice(start).filter((l) => !/^\*/.test(l));
  const body = kept.map((l) => l.replace(station, ""));
  const enumerated = kept.filter((l) => station.test(l)).length;
  const full = body.join('\n');
  const f = wpFormat(full);

  const aliases = WP_ALIASES.map((a) => ({ re: new RegExp('(?<![a-z])(?:' + a[0] + ')(?![a-z])', 'g'), name: a[1], cat: a[2], unit: a[3] }));
  // Os movimentos do catálogo do utilizador também contam, pelo nome.
  (catalog || []).forEach((n) => {
    const src = wpNormalize(n).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, ' ?');
    if (src.length > 3) aliases.push({ re: new RegExp('(?<![a-z])' + src + '(?:e?s)?(?![a-z])', 'g'), name: n });
  });

  const moves = [];
  // "Followed by" e "for 4 minutes every minute" separam partes com contas próprias.
  const segs = full.split(/followed by:?|seguido de:?|(?=for \d+ min\w*,? every minute)/);
  let multi = 0;
  segs.forEach((s) => { if (/[a-z]/.test(s) && wpScan(s, aliases).length) multi++; });

  segs.forEach((seg) => {
    let times = null;
    let m = seg.match(/every (\d+(?:[.:]\d+)?) ?min[^\n]*? for (\d+)/);
    if (m) times = Math.round(Number(m[2]) / wpMinutes(m[1]));
    if ((m = seg.match(/for (\d+) min\w*,? every minute/))) times = Number(m[1]);
    wpReadSegment(seg, aliases, unknown).forEach((mv) => {
      if (times > 1) {
        if (mv.qty != null) { mv.scheme = (mv.scheme || mv.qty) + ' × ' + times; mv.qty *= times; mv.everyRound = false; }
        else if (mv.scheme) { if (multi > 1) mv.everyRound = false; }
        else { mv.qty = times; mv.everyRound = false; }   // "sprint a cada 2:30"
      }
      moves.push(mv);
    });
  });

  let rounds = f.rounds;
  if (f.format === 'emom' && f.capMin && !rounds) {
    if (enumerated > 1 && f.capMin % enumerated === 0) rounds = f.capMin / enumerated;
    else if (moves.length === 1) rounds = f.capMin;
  }
  // "3 rounds" seguido de 3 blocos diferentes: é uma passagem por cada bloco.
  const blocks = full.split(/\n{2,}/).filter((b) => wpScan(b, aliases).length > 1);
  if (rounds > 1 && blocks.length === rounds && new Set(blocks).size > 1) {
    notes.push('São ' + rounds + ' blocos diferentes: contei cada um uma vez.');
    rounds = null;
  }
  if (f.guessed) notes.push('O texto não diz o formato. Pus "For time".');
  if (f.interval) notes.push('Treino por intervalos: confirma o formato e o que conta como resultado.');
  if (f.format === 'emom' && !rounds) notes.push('Confirma quantas vezes repetes cada movimento no EMOM.');

  return {
    name: /hyrox/.test(lines.join('\n')) ? 'Hyrox' : '',
    format: f.format, capMin: f.capMin, roundsPlanned: rounds,
    movements: moves, unknown: Array.from(new Set(unknown)), notes, description: original
  };
}

/* Onde estão os movimentos no texto, sem sobreposições (ganha o mais longo). */
function wpScan(t, aliases) {
  const all = [];
  aliases.forEach((a) => {
    a.re.lastIndex = 0;
    let m;
    while ((m = a.re.exec(t))) all.push({ a: m.index, b: m.index + m[0].length, al: a, txt: m[0] });
  });
  all.sort((x, y) => (y.b - y.a) - (x.b - x.a));
  const out = [];
  all.forEach((x) => { if (!out.some((o) => x.a < o.b && o.a < x.b)) out.push(x); });
  return out.sort((x, y) => x.a - y.a);
}

function wpReadSegment(seg, aliases, unknown) {
  const blank = (s) => ' '.repeat(s.length);
  // Descansos, relógios e rondas não são quantidades de movimentos.
  const t = seg
    .replace(/\brest\b[^\n.]*?(?:seconds?|secs?|minutes?|mins?|\ds|')(?: between \w+)?/g, blank)
    .replace(/\brest the remainder[^\n]*/g, blank)
    .replace(/against an? \d+[^\n:]*?clock/g, blank)
    .replace(/as many [^\n:]*?(?:of ?:|of\b|possible)/g, blank)
    .replace(/for max cals?\b|for max reps\b/g, blank)
    .replace(/(?:time ?)?cap(?: de| of)?\s*[=:]?\s*\d+(?: ?min\w*)?/g, blank)
    .replace(/(?:at the )?\d*(?:\w+ieth)? ?minute mark/g, blank)
    .replace(/\d+ ?(?:total )?(?:rounds?|rondas?|rft|sets?|series)\b(?: (?:of|for time|de))?/g, blank)
    .replace(/every \d+(?:[.:]\d+)? ?min\w*(?: for \d+ ?min\w*)?/g, blank)
    .replace(/(?:for|in|amrap|emom) \d+ ?(?:min\w*|')/g, blank).replace(/\b(?:amrap|emom)\b ?\d*/g, blank);

  const hits = wpScan(t, aliases);
  // "20 cal" sem máquina é um erg à escolha.
  const calRe = /(\d+)(?:\s*\/\s*\d+)?\s*(?:cals?|calories?|calorias?)(?![a-z])|\bmax cal(?:s|ories)?(?![a-z])/g;
  let c;
  while ((c = calRe.exec(t))) {
    const end = c.index + c[0].length;
    const inside = hits.some((h) => c.index < h.b && h.a < end);
    const next = hits.find((h) => h.a >= end);
    const prev = hits.filter((h) => h.b <= c.index).pop();
    const machine = (h) => h && /^m:/.test(h.al.name);
    const joined = machine(next) && !/[\d,;]/.test(t.slice(end, next.a)) && t.slice(end, next.a).length < 12;
    const before = machine(prev) && /^[ :(-]*$/.test(t.slice(prev.b, c.index)) && !wpHasQty(t, prev, hits);
    if (!inside && !joined && !before) hits.push({ a: end, b: end, al: { name: 'm:Erg Cals|c:Erg Cals' }, txt: '' });
  }
  hits.sort((x, y) => x.a - y.a);

  const out = [];
  let from = 0, scheme = null;
  hits.forEach((h, i) => {
    const pre = t.slice(from, h.a);
    const stop = i + 1 < hits.length ? hits[i + 1].a : t.length;
    let post = t.slice(h.b, stop), used = 0;
    const machine = /^m:/.test(h.al.name);
    const cardio = machine || h.al.name === 'Run';
    from = h.b;

    // "500 m Row or 500 m Ski": fica a primeira opção.
    if (out.length && /^\s*(?:or|ou)\b/.test(pre)) return;
    if (/^\s*weights?\b/.test(post)) return;

    // Quantidade: o último número antes do movimento.
    let qty = null, unit = null, sch = null, every = true;
    const max = /\bmax(?:imum)?\b[^\n\d]*$/.test(pre);
    const q = pre.match(/((?:\d+\s*[-/]\s*){2,}(?:\d+|(?:\.{2,}|…)\s*[-/]?\s*\d+)|\d+(?:[.,]\d+)?)(?:\s*[-/]\s*(\d+))?\s*(calories|calorias|calorie|cals?|meters?|metros?|mts?|m|km|k|miles?|reps?|x)?(?![a-z\d])([^\d]*)$/);
    const holdTime = WP_HOLDS.test(h.al.name) && pre.match(/(\d+)\s*(min\w*|sec\w*|s|"|'')[^\d]*$/);
    if (holdTime) {
      qty = Number(holdTime[1]) * (/^min/.test(holdTime[2]) ? 60 : 1); sch = qty + '"';
    } else if (q && !max) {
      const tail = q[4] || '';
      const s = wpScheme(q[1]);
      const isTime = /^\s*(?:min|sec|s\b|"|')/.test(tail);
      const isKg = /^\s*kgs?\b/.test(tail);
      // Entre o número e o movimento só cabem palavras curtas da mesma linha.
      const near = !/\n/.test(tail) || !tail.trim();
      const words = tail.trim().split(/\s+/).filter(Boolean).length;
      if (s) { scheme = s; qty = s.sum; sch = s.txt; every = false; }
      else if (!isTime && !isKg && near && words <= 4 && (!/\n/.test(tail) || q[3])) {
        qty = wpNum(q[1]); unit = q[3] || null; scheme = null;
        if (unit === 'km' || (unit === 'k' && cardio)) { qty *= 1000; unit = 'm'; }
        if (/^mile/.test(unit || '')) { qty = Math.round(qty * 1609); unit = 'm'; }
      }
      // Número com palavras que não conheço pelo meio: mostra-as.
      const skipped = pre.slice(0, q.index).match(/\d+(?:\/\d+)?\s*[a-z][a-z ]{3,}/g);
      if (skipped) skipped.filter((x) => !/min|sec/.test(x)).forEach((x) => unknown.push(x.trim()));
    }
    if (qty == null && !max && scheme) { qty = scheme.sum; sch = scheme.txt; every = false; }
    // Máquina antes do número: "Row 500 m", "Bike: 15 cal".
    if (qty == null && cardio) {
      const after = post.match(/^[ :(-]*(\d+(?:[.,]\d+)?)(?:\s*\/\s*\d+)?\s*(cal\w*|km|k|m\w*)(?![a-z])/);
      if (after && !(hits[i + 1] && /^m:/.test(hits[i + 1].al.name) && hits[i + 1].txt && !/\n/.test(post))) {
        qty = wpNum(after[1]); unit = after[2]; used = after[0].length;
        if (/^k/.test(unit)) { qty *= 1000; unit = 'm'; }
      }
    }
    if (qty == null && max) sch = 'máx';

    // "5 … left + right arm", "10 … each side": conta os dois lados.
    if (qty != null && !sch && /^[^\d\n]*(?:left ?(?:\+|&|\/|and) ?right|(?:each|per|cada) (?:arm|side|leg|braco|perna|lado))/.test(post)) {
      sch = qty + '+' + qty; qty *= 2;
    }

    // Carga: logo a seguir ao movimento (o primeiro valor é o dos homens).
    let kg = null;
    const inName = h.txt.match(/(\d+) ?kg/);
    if (inName) kg = Number(inName[1]);
    if (kg == null && !cardio) {
      const w = post.match(/^(\s*[:,(@-]*\s*(?:a |at |with |w\/ ?|com |de )?[(@]?\s*(?:2 ?x ?)?)(\d+(?:[.,]\d+)?)(\s*(?:kgs?|k|lbs?|#)?\s*\/\s*\d+(?:[.,]\d+)?)?(?!\s*\/|\d|\s*-\s*\d)\s*(kgs?|k|lbs?|#)?(?![a-z])\)?/);
      if (w) {
        const u = w[4] || ((w[3] || '').match(/kgs?|k|lbs?|#/) || [])[0];
        const nl = /\n/.test(w[1]);
        const rest = post.slice(w[0].length);
        const nextIsWord = /^ *[a-z]/.test(rest) || (rest.trim() === '' && !/\n/.test(rest) && i + 1 < hits.length);
        if ((u && !(nl && u === 'k')) || (w[3] && !nl && !nextIsWord)) {
          kg = wpNum(w[2]);
          if (/lb|#/.test(u || '')) kg = Math.round(kg * 0.4536 * 2) / 2;
          used = w[0].length;
        }
      }
    }
    if (kg == null && !cardio) {   // "10 24kg kb swings"
      const w = pre.match(/(\d+(?:[.,]\d+)?)(?:\/\d+(?:[.,]\d+)?)?\s*kgs?\s*$/);
      if (w) {
        kg = wpNum(w[1]);
        const r = pre.slice(0, w.index).match(/(\d+)\s*(?:x\s*)?$/);
        if (r) qty = Number(r[1]);
      }
    }
    from = h.b + used;

    let name = h.al.name;
    if (machine) {
      const isCal = /^cal/.test(unit || '') || /\bcal\w*[^\d]*$/.test(pre) || (unit == null && (qty == null || qty < 100));
      name = name.split('|')[isCal ? 1 : 0].slice(2);
    }
    if (/buy ?in|cash ?out/.test(pre)) every = false;
    out.push({ name, category: h.al.cat || 'other', unit: h.al.unit || 'reps', qty, weightKg: kg, everyRound: every, scheme: sch });
  });

  // Linhas com número e texto onde não encontrei nenhum movimento.
  let pos = 0;
  t.split('\n').forEach((l) => {
    const a = pos, b = pos + l.length;
    pos = b + 1;
    if (/\d+\s*(?:x\s*)?[a-z]{3,}/.test(l) && !/^\s*set \d|\betc\b/.test(l) && !/min|sec|kg|cal|score/.test(l) &&
        !hits.some((h) => h.a >= a && h.a <= b)) unknown.push(l.trim());
  });
  return out;
}

function wpHasQty(t, h, hits) {
  const prev = hits.filter((x) => x.b <= h.a).pop();
  return /\d/.test(t.slice(prev ? prev.b : 0, h.a).split('\n').pop());
}

/* ---------- Painel "Colar treino" ---------- */

const WP_FORMAT_LABEL = { forTime: 'For time', amrap: 'AMRAP', emom: 'EMOM', other: 'Intervalos' };

function wpExerciseFor(name) {
  const k = wpKey(name);
  return exercises.find((e) => wpKey(e.name) === k) || null;
}

function wpPreviewHtml(p) {
  if (!p.movements.length) {
    return '<p class="hint">Não encontrei movimentos neste texto. Podes usá-lo na mesma: fica na descrição.</p>';
  }
  const head = [WP_FORMAT_LABEL[p.format], p.roundsPlanned ? p.roundsPlanned + ' rondas' : null,
    p.capMin ? (p.format === 'forTime' || p.format === 'other' ? 'limite ' : '') + p.capMin + ' min' : null].filter(Boolean).join(' · ');
  return '<p class="xc-cap">' + escapeHtml(head) + '</p><div class="wp-list">' + p.movements.map((m) => {
    const ex = wpExerciseFor(m.name);
    const unit = ex ? exerciseUnit(ex.id) : m.unit;
    const qty = m.qty == null ? (m.scheme || '—') : (m.scheme && m.scheme !== m.qty + '"' ? m.scheme + ' = ' : '') + m.qty + (UNITS[unit] ? ' ' + UNITS[unit] : '');
    return '<div class="wp-row"><b>' + escapeHtml(ex ? ex.name : m.name) + (ex ? '' : ' <em>novo</em>') + '</b><span>' +
      escapeHtml(qty + (m.weightKg != null ? ' · ' + kgTxt(m.weightKg, 1, 0) + ' kg' : '')) + '</span></div>';
  }).join('') + '</div>' +
  (p.unknown.length ? '<div class="dt-alert">' + dIcon('bolt') + '<span>Não reconheci: ' + p.unknown.map((u) => '“' + escapeHtml(u) + '”').join(', ') + '. Acrescenta à mão.</span></div>' : '') +
  p.notes.map((n) => '<p class="hint">' + escapeHtml(n) + '</p>').join('');
}

function openPasteSheet(text) {
  const div = document.createElement('div');
  div.className = 'wp-sheet';
  div.innerHTML =
    '<textarea id="wp-text" rows="6" aria-label="Texto do treino" placeholder="Cola aqui o treino do dia, tal como aparece na app da box."></textarea>' +
    '<button type="button" class="btn-secondary" data-wp-clip>Colar o que copiei</button>' +
    '<div id="wp-preview" aria-live="polite"></div>' +
    '<button type="button" class="btn-primary sheet-cta" data-wp-use>Usar no registo</button>' +
    ($('#view-editor').hidden ? '<button type="button" class="btn-secondary" data-wp-later>Guardar para depois do treino</button>' : '');
  openSheet({ title: 'Colar treino', kicker: 'Treino do dia', icon: 'layers', nodes: [div] });
  const ta = $('#wp-text');
  ta.value = text || '';
  ta.addEventListener('input', refreshPastePreview);
  refreshPastePreview();
}

function refreshPastePreview() {
  const text = $('#wp-text').value.trim();
  $('#wp-preview').innerHTML = text ? wpPreviewHtml(parseWodText(text, exercises.map((e) => e.name))) : '';
  document.querySelectorAll('[data-wp-use], [data-wp-later]').forEach((b) => { b.disabled = !text; });
}

/* A área de transferência só é lida neste toque, nunca sozinha. */
async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) return toast('Não há texto copiado.');
    $('#wp-text').value = text;
    refreshPastePreview();
  } catch (e) {
    $('#wp-text').focus();
    toast('O browser não deixou. Toca sem largar na caixa e escolhe Colar.');
  }
}

async function usePastedWod() {
  const text = $('#wp-text').value.trim();
  if (!text) return;
  const p = parseWodText(text, exercises.map((e) => e.name));
  const inEditor = !$('#view-editor').hidden;
  if (inEditor && ($('#f-wod-desc').value.trim() || wodMovements.length) &&
      !confirm('Substituir o WOD desta sessão pelo texto colado?')) return;
  closeSheet(true);
  if (!inEditor) {
    await openEditor(null);
    setEditorSlot(1);   // o treino da box é o Treino 1
  }
  await ensureExercises(p.movements.filter((m) => !wpExerciseFor(m.name)).map((m) => [m.name, m.category, m.unit]));
  if (!inEditor || p.name) $('#f-wod-name').value = p.name;
  $('#f-wod-format').value = p.format;
  $('#f-wod-cap').value = p.capMin != null ? p.capMin : '';
  $('#f-wod-rounds-planned').value = p.roundsPlanned != null ? p.roundsPlanned : '';
  $('#f-wod-desc').value = p.description;
  wodMovements = p.movements.map((m) => ({
    exerciseId: wpExerciseFor(m.name).id, qty: m.qty, weightKg: m.weightKg, everyRound: m.everyRound, scheme: m.scheme
  }));
  renderWodMovements();
  refreshWodFields();
  editor.fromDraft = p.description;   // ao gravar, este treino deixa de estar guardado para hoje
  toast(p.movements.length + (p.movements.length === 1 ? ' movimento preenchido' : ' movimentos preenchidos') + '. Confirma e guarda.');
}

/* ---------- Guardar para depois do treino ---------- */

async function savePastedDraft() {
  await DB.setSetting('wodDraft', { text: $('#wp-text').value.trim(), date: todayISO() });
  closeSheet();
  await renderPasteButton();
  toast('Guardado. Abre-o no separador Treino quando acabares.');
}

async function clearPastedDraft() {
  if (!editor || !editor.fromDraft) return;
  const d = await DB.getSetting('wodDraft', null);
  if (d && d.text === editor.fromDraft) await DB.setSetting('wodDraft', null);
}

async function renderPasteButton() {
  const host = $('#quick-paste');
  if (!host) return;
  const d = await DB.getSetting('wodDraft', null);
  const today = d && d.date === todayISO();
  host.innerHTML = '<button type="button" class="qr-btn" data-wp-open' + (today ? '="draft"' : '') + '>' + dIcon('layers') +
    '<span><b>' + (today ? 'Treino de hoje guardado' : 'Colar treino') + '</b><small>' +
    (today ? 'toca para o registar' : 'preenche o WOD a partir do texto da box') + '</small></span></button>';
}

/* Texto partilhado de outra app (menu Partilhar do Android). O service worker
 * guarda-o na cache do telemóvel; aqui lê-se uma vez e apaga-se. */
async function takeSharedText() {
  if (!/[?&]colar=1/.test(location.search)) return false;
  history.replaceState(null, '', location.pathname);
  try {
    const hit = await caches.match('./shared-text');
    if (!hit) return false;
    const text = await hit.text();
    for (const k of await caches.keys()) await (await caches.open(k)).delete('./shared-text');
    if (!text.trim()) return false;
    openPasteSheet(text);
    return true;
  } catch (e) { return false; }
}

function bindPasteEvents() {
  document.addEventListener('click', async (ev) => {
    const open = ev.target.closest('[data-wp-open]');
    if (open) {
      const d = open.dataset.wpOpen === 'draft' ? await DB.getSetting('wodDraft', null) : null;
      openPasteSheet(d && d.date === todayISO() ? d.text : '');
    } else if (ev.target.closest('[data-wp-clip]')) pasteFromClipboard();
    else if (ev.target.closest('[data-wp-use]')) usePastedWod();
    else if (ev.target.closest('[data-wp-later]')) savePastedDraft();
  });
}

if (typeof module !== 'undefined') module.exports = { parseWodText };
