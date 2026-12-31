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
  ['(?<!(?:kb|db|kettlebell|dumbbell) ?)jerks?', 'Jerk', 'barbell'],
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
  ["(?:" + WP_DB + " )?farmer'?s? (?:carry )?walking lunges?", 'Dumbbell Walking Lunge', 'dumbbell', 'm'],
  ['reverse lunges? (?:with )?' + WP_DB, 'Dumbbell Reverse Lunge'],
  // Ginástica
  ['strict (?:pull ?ups?)', 'Strict Pull Up', 'gymnastics'], ['(?:kipping |butterfly )?pull ?ups?', 'Pull-up'],
  ['(?:chest to bars?|chest 2 bar|c2b|ctb)(?: pull ?ups?)?', 'Chest to Bar'],
  ['(?:bar muscle ?ups?|bmu|bar mus?|ring ?/ ?bar muscle ?ups?|bar ?/ ?ring muscle ?ups?)', 'Bar Muscle-up'],
  ['(?:ring muscle ?ups?|rmu|ring mus?)', 'Ring Muscle-up'], ['(?:muscle ?ups?|mus?)', 'Muscle-up'],
  ['(?:toes? to(?: bar)?|toes 2 bar|t2b|ttb)', 'Toes to Bar'],
  ['(?:hand ?stand push ?ups?|hspu)', 'Handstand Push-up'], ['(?:hand ?stand walks?|hsw)', 'Handstand Walk'],
  ['strict ring dips?', 'Strict Ring Dip', 'gymnastics'], ['ring dips?', 'Ring Dip'],
  ['strict (?:hand ?stand push ?ups?|hspu)', 'Strict Handstand Push-up', 'gymnastics'], ['hand ?release push ?ups?', 'Hand-Release Push-up', 'other'],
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
  ['(?:bike ?erg|erg ?bike|c2 bike|bikes?)', 'm:Erg Meters|c:Erg Cals'], ['(?:any erg|ergs?)', 'm:Erg Meters|c:Erg Cals']
];

const WP_BAR_COUNT = WP_ALIASES.findIndex((a) => a[1] === 'Dumbbell Snatch');   // os de barra vêm primeiro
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
    .replace(/slam\. ?ball/g, 'slam ball').replace(/\b4 time\b/g, 'for time')
    .replace(/([a-z])-(?=[a-z])/g, '$1 ').replace(/\bmx\b/g, 'max').replace(/\brepts?\b/g, 'reps')
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b(?! ?arm)/g, (w) => String(WP_NUMWORDS[w]))
    .replace(/(\d)\s*mm\s*\/\s*\d+\s*ff(\s*\/\s*\d+\s*mf)?/g, '$1')
    .replace(/\be(\d)mom\s*(?:x|for|:)?\s*(\d+)/g, 'every $1 minutes for $2 minutes')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
}

/* Letras trocadas, a mais ou a menos ("handsatnd"). Só palavras de treino com
 * 5 letras ou mais, e nunca uma que já exista no teu catálogo. */
const WP_WORDS = ('squat squats deadlift deadlifts clean cleans snatch snatches press presses thruster thrusters cluster clusters burpee burpees ' +
  'handstand muscle double unders lunge lunges walking reverse farmer farmers carry kettlebell kettlebells dumbbell dumbbells swing swings ' +
  'climb climbs chest strict jumps overhead shoulder bench front power goblet plank planks sprint running rowing calories calorie meters metres ' +
  'rounds round minutes minute seconds second between barbell broad release extension extensions').split(' ');
function wpTypo(a, b) {   // 1 = uma letra trocada de sítio, a mais, a menos ou (em palavras longas) errada
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  if (a.length === b.length) return (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)) || (a.length > 6 && x.slice(1) === y.slice(1));
  return x.length > y.length ? x.slice(1) === y : x === y.slice(1);
}
function wpFixTypos(t, catalog) {
  const known = new Set(WP_WORDS.concat((catalog || []).join(' ').toLowerCase().split(/[^a-z]+/)));
  return t.replace(/[a-z]{5,}/g, (w) => (known.has(w) ? w : WP_WORDS.find((k) => wpTypo(w, k)) || w));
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

/* Time cap, sempre na mesma linha: "time cap 20", "TC: 20'", "20 min cap",
 * "limite 12 min". Só com o número antes quando traz minutos. */
const WP_CAP_WORD = '(?:time ?cap|\\bcap\\b|\\bt\\.? ?c\\b\\.?|\\blimite\\b|\\bcut ?off\\b)';
const WP_CAP_AFTER = WP_CAP_WORD + ' *(?:de|of|at|is|em)? *[=:(-]* *(\\d+)(?!\\d| ?(?:rounds?|rondas?|reps?|x|cals?|m|km|kg)\\b)(?::00)?(?: ?(?:min\\w*|\'))?';
const WP_CAP_BEFORE = '(\\d+)(?::00| ?min\\w*| ?\')+ *' + WP_CAP_WORD;
const WP_AMRAP = '(?:\\bamrap\\b|as many (?:rounds|reps)|\\bmax(?:imum|imo)?(?: de| of)? (?:rounds|rondas)\\b)';

function wpFormat(t) {
  let m;
  const out = { format: 'forTime', capMin: null, rounds: null, interval: false, guessed: false };
  if ((m = t.match(new RegExp(WP_CAP_AFTER))) || (m = t.match(new RegExp(WP_CAP_BEFORE)))) out.capMin = Number(m[1]);
  out.timeCap = out.capMin;
  const hasCap = new RegExp(WP_CAP_WORD).test(t);
  if (new RegExp(WP_AMRAP).test(t)) {
    out.format = 'amrap';
    m = t.match(/amrap *(?:de|in|of|em)? *[:(-]* *(\d+)(?!\d| ?(?:cals?|reps?|x|m|km|kg)\b)/) || t.match(/amrap\s+(\d+) ?(?:min|')/) || t.match(/(\d+) *(?:min(?:ute|uto)?s?|')? *amrap/) ||
      t.match(new RegExp(WP_AMRAP + '[^\\n]*? (?:in|em) (\\d+)')) || t.match(new RegExp('(\\d+) ?(?:min\\w*|\')[^\\n\\d]*' + WP_AMRAP));
    if (m) out.capMin = Number(m[1]);
    // "Against a 4 minute clock … repeat for a second and third set"
    if (!m && (m = t.match(/against an? (\d+) ?min/))) out.capMin = Number(m[1]);
    const ord = { second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 };
    const many = (t.match(/\b(?:second|2nd|third|3rd|fourth|4th|fifth|5th)\b(?=[^\n]*\b(?:sets?|rounds?|time)\b)/g) || []).map((x) => ord[x]);
    if (many.length && out.capMin) { out.sets = Math.max(...many); out.each = out.capMin; out.capMin *= out.sets; out.goOn = /where you (?:left|finish|stop)|onde (?:parou|paraste|parast)/.test(t); }
  } else if (/against an? \d+|every \d+(?:[.:]\d+)? ?min[^\n]* for \d+|\d+ ?(?:sec\w*|s|") of max|max cals?\b[^]*rest \d/.test(t)) {
    out.format = 'other'; out.interval = true;
  } else if (/\bemom\b|every minute/.test(t)) {
    out.format = 'emom';
    m = t.match(/emom *(?:de|for|x)? *[:(-]* *(\d+)(?!\d| ?(?:cals?|reps?|x|m|km|kg|rounds?|rondas?|sets?|series)\b)/) || t.match(/emom\s+(\d+) ?(?:min|')/) || t.match(/(\d+) *(?:min(?:ute|uto)?s?|')? *emom/) || t.match(/every minute[^\n]*?for (\d+)/);
    if (m) out.capMin = Number(m[1]);
  } else if (!hasCap && !/for time|para tempo|rft/.test(t)) out.guessed = true;
  m = t.match(/(\d+) ?(?:rounds?|rondas?|rft)\b/) || t.match(/(\d+) (?:total )?(?:sets?|series)\b/);
  if (m && out.format !== 'amrap') out.rounds = Number(m[1]);
  return out;
}

/* Expressões prontas a usar. Os espaços são opcionais: "backsquat" = "back squat". */
function wpAliases(catalog) {
  const list = WP_ALIASES.map((a) => ({
    re: new RegExp('(?<![a-z])(?:' + a[0].replace(/ (?!\?)/g, ' ?') + ')(?![a-z])', 'g'), name: a[1], cat: a[2], unit: a[3]
  }));
  // Os movimentos do catálogo do utilizador também contam, pelo nome.
  (catalog || []).forEach((n) => {
    const src = wpNormalize(n).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, ' ?');
    if (src.length > 3) list.push({ re: new RegExp('(?<![a-z])' + src + '(?:e?s)?(?![a-z])', 'g'), name: n });
  });
  return list;
}

/* ---------- Força antes do WOD ---------- */

/* "1.1.1" são 3 repetições na mesma série, com uma pausa curta entre elas. */
const WP_CLUSTER = /(?<![\d.,])\d{1,2}(?:\.\d{1,2}){2,}(?![\d.]| ?(?:kgs?|%|k?m)\b)|(?<=(?:^|[\s\d])x ?)(\d)\.\1(?![\d.]| ?(?:kgs?|%|k?m\b|min))|(?<![\d.,])(\d)\.\2(?= ?@? ?\d{2,3}(?:[.,]\d)?(?: ?- ?\d{2,3})? ?(?:kgs?\b|%))/g;
const wpDots = (t) => t.split('.').reduce((a, b) => a + Number(b), 0);
function wpClusters(l) {
  let txt = null;
  const line = l.replace(WP_CLUSTER, (c) => {
    if (wpDots(c) > 20) return c;   // uma data, não repetições
    txt = txt || c;
    return String(wpDots(c));
  });
  return { line, txt };
}

const wpIsBar = (al) => { const i = WP_ALIASES.findIndex((a) => a[1] === al.name); return i >= 0 && i < WP_BAR_COUNT; };
const wpBase1 = (name) => String(name).replace(/ (cals|meters)$/i, '');   // "Erg Cals" mostra-se "Erg"

/* Complexo: "1.1.1 + 1 jerk" depois de "clean" são 3 cleans e 1 jerk na mesma
 * série. lead = movimento (ou lista deles) do título acima, para quando a linha
 * só traz os números. Devolve { parts: [{ al, n, txt }], line }: a linha fica
 * com as repetições do primeiro no lugar do complexo, para se lerem as séries. */
function wpComplex(l, hits, lead) {
  if (!l.includes('+')) return null;
  let s = l;
  hits.slice().reverse().forEach((h) => { s = s.slice(0, h.a) + '<' + hits.indexOf(h) + '>' + s.slice(h.b); });
  const N = '(?<![\\d.,<])\\d{1,2}(?:\\.\\d{1,2})*(?![\\d.,>]| *(?:kgs?|%|cals?|k?m|min\\w*|sec\\w*|x)(?![a-z]))';
  const T = '(?:' + N + '(?: *reps?)?(?: *(?:of|de))?(?: *<\\d+>)?|<\\d+>)';
  const chains = Array.from(s.matchAll(new RegExp(T + '(?: *\\+ *' + T + ')+', 'g'))).map((m) => ({
    a: m.index, b: m.index + m[0].length,
    parts: m[0].split('+').map((x) => {
      const h = x.match(/<(\d+)>/), n = x.replace(/<\d+>/, '').match(/[\d.]+/);
      return { al: h ? hits[Number(h[1])].al : null, txt: n ? n[0] : null, n: n ? wpDots(n[0]) : null };
    })
  }));
  const nums = chains.find((c) => c.parts.some((p) => p.n != null));
  const names = chains.find((c) => c.parts.every((p) => p.al && p.n == null));
  if (!nums) {
    if (!names) return null;
    // "5 x clean + jerk": um de cada. Sem número, é o título do que vem abaixo.
    const pre = s.slice(0, names.a);
    if (!/\d\s*(?:x|sets?(?: of)?|series(?: de)?)\s*\(?\s*$/.test(pre) || !names.parts.every((p) => wpIsBar(p.al))) return { names: names.parts.map((p) => p.al) };
    return { parts: names.parts.map((p) => ({ al: p.al, n: 1, txt: '1' })), line: (pre + '1' + s.slice(names.b)).replace(/<\d+>/g, ' ') };
  }
  let parts = nums.parts;
  const before = s.slice(0, nums.a).match(/<(\d+)>(?!.*<\d+>)/);
  let head = names ? names.parts.map((p) => p.al) : before ? [hits[Number(before[1])].al] : lead || [];
  // "Clean & jerk 1.1.1 + 1": 3 cleans e 1 jerk.
  if (head.length === 1 && head[0] && head[0].name === 'Clean and Jerk' && parts.length === 2 && !parts.some((p) => p.al)) {
    head = [{ name: 'Clean' }, { name: 'Jerk', cat: 'barbell' }];
  }
  if (!parts.some((p) => p.al) && head.length === parts.length) parts = parts.map((p, i) => Object.assign({}, p, { al: head[i] }));
  else if (!parts[0].al) parts[0].al = head[0] || null;
  if (!parts[0].al || (parts[0].n == null && !parts.every((p) => p.al))) return null;
  const bar = parts.every((p) => !p.al || wpIsBar(p.al));
  const out = [];
  parts.forEach((p) => {
    const last = out[out.length - 1];
    const n = p.n != null ? p.n : bar ? 1 : (out[0] && out[0].n) || 1;
    if (last && (!p.al || p.al.name === last.al.name)) { last.n += n; last.txt += '+' + (p.txt || n); }
    else out.push({ al: p.al, n, txt: p.txt || String(n) });
  });
  return { parts: out, bar, dots: nums.parts.some((p) => /\./.test(p.txt || '')),
    line: (s.slice(0, nums.a) + ' ' + out[0].n + ' ' + s.slice(nums.b)).replace(/<\d+>|[()]/g, ' '),
    prefix: s.slice(0, nums.a), suffix: s.slice(nums.b) };
}

/* No WOD: "clean 1.1.1+1 jerk 60kg" passa a "3 clean 60kg + 1 jerk 60kg". */
function wpUnfold(l, aliases) {
  const hits = wpScan(l, aliases);
  const c = wpComplex(l, hits, null);
  if (c && c.dots) {
    const load = c.suffix.match(/^[\s@()a-z]{0,6}?(\d+(?:[.,]\d+)?(?:\/\d+(?:[.,]\d+)?)? ?(?:kgs?|%))/);
    const word = (al) => al.name.toLowerCase();
    const back = (t) => t.replace(/<(\d+)>/g, (x, i) => hits[Number(i)].txt);
    // O nome que vinha antes dos números já vai dentro do complexo.
    const pre = back(c.prefix.replace(/<\d+>[\s:,-]*$/, '')), post = back(load ? c.suffix.slice(load[0].length) : c.suffix);
    return pre + c.parts.map((p) => p.n + ' ' + word(p.al) + (load ? ' ' + load[1] : '')).join(' + ') + post;
  }
  const k = wpClusters(l);
  if (!k.txt) return l;
  // "clean 1.1.1": o número passa para antes do nome.
  const n = wpDots(k.txt), at = l.indexOf(k.txt), h = hits.filter((x) => x.b <= at).pop();
  return h && !/\d/.test(l.slice(0, h.a)) ? l.slice(0, h.a) + n + ' ' + l.slice(h.a, at) + l.slice(at + k.txt.length) : k.line;
}

/* ---------- Corrida entre rondas ---------- */

/* "200 m entre rondas" e "200 m a seguir a cada ronda" são corrida, mesmo sem
 * a palavra. Escreve "run" no texto e devolve onde estão essas quantidades. */
function wpBetween(full, aliases) {
  const REL = /\b(?:(in ?between|between|entre)(?: (?:the|as|cada|each|every|all|todas))* (?:rounds?|rondas?)|(?:after|before|depois|apos|a seguir|antes|no fim|no final|(?:at )?(?:the )?(?:end|start) of|start(?= (?:every|each))|comeca(?:r)?(?= cada))(?:\/(?:antes|depois|after|before))?(?: (?:a|de|da|the))*(?: (?:each|every|cada))? (?:round|ronda))\b/g;
  const METRES = /(\d+(?:[.,]\d+)?) ?(?:mts?|metros?|meters?|km|m)(?![a-z])/g;
  const UNITS_AFTER = /^ ?(?:mts?|metros?|meters?|km|m)(?![a-z])/;
  const CHUNK = /[;\n]|,(?!\d)|\+/g;
  const cuts = [0];
  let c;
  while ((c = CHUNK.exec(full))) cuts.push(c.index + 1);
  cuts.push(full.length + 1);
  const chunkAt = (i) => { let k = 0; while (cuts[k + 1] <= i) k++; return k; };
  const text = (k) => full.slice(cuts[k], cuts[k + 1] - 1);
  const inserts = new Set(), marks = [];
  const target = (k, from, to, last) => {   // número entre from e to (posições no texto)
    const nums = Array.from(full.slice(from, to).matchAll(/(?<![\d.,])\d+(?:[.,]\d+)?/g)).map((m) => ({ a: from + m.index, b: from + m.index + m[0].length }));
    const n = last ? nums[nums.length - 1] : nums[0];
    if (!n) return null;
    const u = full.slice(n.b).match(UNITS_AFTER);
    const hit = wpScan(full.slice(n.a, to), aliases).length > 0;
    if (!hit && !u) return null;
    return { pos: n.a, add: hit ? null : n.b + u[0].length };
  };
  let m;
  while ((m = REL.exec(full))) {
    const k = chunkAt(m.index), end = m.index + m[0].length;
    if (/\b(?:rest|descanso|pausa)\b/.test(text(k))) continue;
    const t = target(k, cuts[k], m.index, true) || target(k, end, cuts[k + 1] - 1, false) ||
      (k + 2 < cuts.length && !text(k).match(/\d/) ? target(k + 1, cuts[k + 1], cuts[k + 2] - 1, false) : null);
    if (!t) continue;
    if (t.add != null) inserts.add(t.add);
    marks.push({ pos: t.pos, between: !!m[1] });
  }
  // "200 m" sozinho numa linha ou entre vírgulas também é corrida, a não ser
  // que a linha fale de outra coisa que se mede em metros.
  let guessed = false;
  const lines = full.split('\n');
  let start = 0;
  lines.forEach((l, i) => {
    const far = (x) => wpScan(x || '', aliases).some((h) => /^m:|Run|Sprint|Sled|Carry|Lunge|Walk/.test(h.al.name));
    const near = (x) => far(x) && !/\d/.test(x);
    if (!far(l) && !near(lines[i - 1]) && !near(lines[i + 1])) {
      let k;
      METRES.lastIndex = 0;
      while ((k = METRES.exec(l))) {
        const a = start + k.index, ck = chunkAt(a);
        const left = text(ck).replace(METRES, ' ').replace(/\d+ ?(?:x|rounds?|rondas?|sets?|series)\b/g, ' ').replace(/[^a-z]+/g, ' ').trim();
        METRES.lastIndex = k.index + k[0].length;
        if (inserts.has(a + k[0].length)) continue;
        if (!left || /^(?:(?:a|em|in|per|por|each|every|cada|rounds?|rondas?|of|de|for time|then|depois) ?)+$/.test(left)) { inserts.add(a + k[0].length); guessed = true; }
      }
    }
    start += l.length + 1;
  });
  let out = full;
  Array.from(inserts).sort((a, b) => b - a).forEach((p) => {
    out = out.slice(0, p) + ' run' + out.slice(p);
    marks.forEach((x) => { if (x.pos >= p) x.pos += 4; });
  });
  return { text: out, marks, guessed };
}

/* Entre 5 rondas corre-se 4 vezes; a seguir (ou antes) de cada uma, 5. */
function wpApplyBetween(marks, moves, f, rounds, goal, notes) {
  marks.forEach((x) => {
    const mv = moves.filter((o) => o.a != null && o.a >= x.pos).sort((a, b) => a.a - b.a)[0];
    if (!mv || mv.qty == null || mv.scheme || f.format === 'emom') return;
    const reps = moves.map((o) => (/^\d+(?:-\d+){2,}$/.test(o.scheme || '') ? o.scheme.split('-').length : 0));
    const R = rounds || Math.max(0, ...reps);
    const what = mv.qty + (/Cals$/.test(mv.name) ? ' cal' : /Run|Meters$/.test(mv.name) ? ' m' : '') + ' ' + wpBase1(mv.name);
    if (f.format === 'amrap' || goal || !(R > 1)) {
      mv.everyRound = true;
      notes.push(what + (x.between ? ' entre rondas' : ' em cada ronda') + ': contei uma vez por ronda.');
      return;
    }
    const n = x.between ? R - 1 : R;
    if (!x.between && rounds) mv.everyRound = true;
    else { mv.scheme = mv.qty + ' × ' + n + (x.between ? ' entre rondas' : ''); mv.qty *= n; mv.everyRound = false; }
    notes.push(what + (x.between ? ' entre rondas: em ' + R + ' rondas são ' + n + ' vezes.' : ' em cada ronda: ' + n + ' vezes.'));
  });
}

/* Uma linha de séries: "3 x 5 reps 75%", "5x5 @ 80kg", "5-5-3-3-1 @ 70-75-80-85-90%",
 * "3 reps 85%", "build to 3RM". Devolve as séries, ou null se não for. */
/* "75% a 85%", "75 to 85%", "75%-85%" → "75-85%" */
const wpPctRange = (t) => t.replace(/(?<![\d.,])(\d{2,3}(?:[.,]5)?) ?%? ?(?:-|a|ate|to|until|e|and) ?(\d{2,3}(?:[.,]5)?) ?%/g, '$1-$2%');

/* Todas as percentagens de um intervalo: 75–85 dá 75, 80 e 85. Se o texto já
 * traz três ou mais, são essas. */
function wpPctSteps(list) {
  if (list.length > 2) return list.slice();
  const lo = Math.min(...list), hi = Math.max(...list), step = hi - lo > 30 ? 10 : 5;
  const out = [];
  for (let v = lo; v < hi; v += step) out.push(v);
  return out.concat(hi);
}

function wpSetLine(line, hits, force) {
  let s = line;
  hits.forEach((h) => { s = s.slice(0, h.a) + ' '.repeat(h.b - h.a) + s.slice(h.b); });
  s = s.replace(/^\s*(?:[a-f][).:]|\d+[.)](?!\d))\s+/, '')
    .replace(/\brest\b.*|\bdescanso\b.*|every \d+(?:[.:]\d+)? ?min\w*(?: for \d+ ?min\w*)?/g, ' ');
  s = wpPctRange(s);
  const nums = (t) => t.split(/\s*%?\s*[-/,]\s*(?=\d{2})/).map((x) => wpNum(x));
  let pcts = null, kgs = null, m;
  if ((m = s.match(/(\d{2,3}(?:[.,]5)?(?:\s*%?\s*[-/,]\s*\d{2,3}(?:[.,]5)?)*)\s*%/))) {
    let before = '';
    pcts = nums(m[1]);
    while (pcts.length > 1 && pcts[0] < 30) before += pcts.shift() + ' ';   // "3x10-75%"
    if (pcts.some((p) => !(p >= 20 && p <= 130))) return null;
    s = s.slice(0, m.index) + before + ' ' + s.slice(m.index + m[0].length)
      .replace(/(?:of |do |de |of your |da )?\(?\b1? ?(?:rm|pr)\b\)?/g, ' ');
  } else if ((m = s.match(/(\d+(?:[.,]\d+)?(?:\s*[-/]\s*\d+(?:[.,]\d+)?)*)\s*kgs?\b/))) {
    // "60/40 kg" é homens/mulheres; "60-70-80 kg" são as séries.
    kgs = /\//.test(m[1]) ? [wpNum(m[1].split('/')[0])] : m[1].split('-').map(wpNum);
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
  }
  const notReps = '(?!\\d|\\s*(?:m|mts?|meters?|metros?|km|k|cals?|calories|min\\w*|sec\\w*|s)\\b|\\s*["\'])';
  let reps = null, single = false;
  if ((m = s.match(new RegExp('(\\d+)\\s*(?:x|sets?(?: of| x| de)?|series(?: de| x)?)\\s*(\\d+(?:\\s*[-+]\\s*\\d+)*)' + notReps)))) {
    const n = Number(m[1]);
    const list = m[2].split('-').map((x) => x.split('+').reduce((a, b) => a + Number(b), 0));   // "2+1" é um complexo
    if (n < 1 || n > 20) return null;
    reps = Array.from({ length: n }, (_, i) => (list.length === n ? list[i] : list[0]));
  } else if ((m = s.match(new RegExp('\\d+(?:\\s*-\\s*\\d+){2,}' + notReps)))) {
    reps = m[0].split('-').map(Number);
  } else if ((m = s.match(/\b(\d{1,2}) ?rm\b/))) {
    reps = [Number(m[1])]; single = true;
  } else if ((pcts || kgs || force) && (m = s.match(new RegExp('(\\d+)' + notReps)))) {
    reps = [Number(m[1])]; single = true;
  }
  if (!reps || reps.some((r) => r < 1 || r > 50)) return null;
  // Intervalo para todas as séries (quando não há uma % para cada uma).
  const range = pcts && pcts.length > 1 && pcts.length !== reps.length ? wpPctSteps(pcts) : null;
  const at = (list, i) => (!list ? null : list.length === reps.length ? list[i] : list[0]);
  return {
    single, pct: !!pcts,
    sets: reps.map((r, i) => Object.assign({ reps: r, pct: range ? Math.min(...pcts) : at(pcts, i), kg: at(kgs, i) }, range ? { pcts: range } : {}))
  };
}

/* Procura a força nas linhas. loose = parte com título próprio, antes do WOD.
 * Fora dela só conta com % ou, havendo um formato a seguir, com barra. */
function wpReadStrength(lines, aliases, loose) {
  const isFormat = (l) => !/%/.test(l) &&
    /\b(?:amrap|emom|for time|para tempo|rft|metcon|time ?cap|buy ?in|as many|max(?:imo)?(?: de)? (?:rounds|rondas))\b|\d+ (?:rounds?|rondas?)\b|every minute|\b(?:ate|until)\b.*\d/.test(l);
  let end = lines.length;
  let hasFormat = false;
  if (!loose) {
    const i = lines.findIndex(isFormat);
    if (i >= 0) { end = i; hasFormat = true; }
  }
  const info = lines.slice(0, end).map((line) => {
    // "3 x 10 80kg + 10 pull ups": a carga passa para o fim, para o "+" ficar entre repetições.
    // "80+%", "85 +%" e "95%+" são "essa percentagem ou mais"; "Set 2:" é só o número da série.
    const plus = /\d ?(?:\+ ?%|% ?\+(?! ?\d))/.test(line);
    const l = line.replace(/(\d) ?(?:\+ ?%|% ?\+(?! ?\d))/g, '$1%').replace(/^\s*(?:set|serie) ?\d+ ?[:.)-] ?/, '').replace(/(\d) *@? *\b(\d{2,3}(?:[.,]5)? ?(?:kgs?\b|%)) *\+ *([^%\n]*)$/, (x, a, load, rest) => (/kg/.test(rest) ? x : a + ' + ' + rest + ' ' + load));
    const hits = /^\*/.test(l) ? [] : wpScan(l, aliases);
    const set = /^\*/.test(l) ? null : wpSetLine(l, hits);
    return { l, hits, set, plus };
  });
  const lift = (h) => (h && !/^m:/.test(h.al.name) && h.al.name !== 'Run' && !WP_HOLDS.test(h.al.name) ? h.al : null);
  const isBar = wpIsBar;

  const out = [], missed = [];
  let current = null, currentAll = [], last = -1;
  const heading = info.some((x) => /\b(?:strength|forca)\b/.test(x.l));
  // "Every 2 min for 10" por cima de "3 reps @ 75%": são 5 séries.
  let times = 1, warm = false;
  info.forEach((x, i) => {
    const ev = x.l.match(/every (\d+(?:[.:]\d+)?) ?min\w*,? (?:for |(x) ?)?(\d+)(?: ?(sets?|rounds?|series))?/);
    // "Every 90 seconds, for 6 minutes (4 sets of):"
    const es = !ev && x.l.match(/every (\d+) ?(?:sec\w*|s\b|")[^\n]*?(?:for|x) ?(\d+)(?: ?(min\w*|sets?|rounds?|series))?(?:\D*(\d+) ?(?:sets?|rounds?|series))?/);
    if (es) times = es[4] ? Number(es[4]) : /^min/.test(es[3] || '') ? Math.max(1, Math.round((Number(es[2]) * 60) / Number(es[1]))) : Number(es[2]);
    const only = x.l.match(/^\W*(\d{1,2}) ?(?:x|sets?|series)(?: (?:of|de))?\W*$/);
    if (only) times = Number(only[1]);   // "5 sets:" por cima do complexo
    // "1.1.1" e "1.1.1 + 1 jerk"
    x.cx = x.hits.length || currentAll.length ? wpComplex(x.l, x.hits, currentAll.length ? currentAll : null) : null;
    if (x.cx && x.cx.parts) x.set = wpSetLine(x.cx.line, [], true) || x.set;
    else {
      const k = wpClusters(x.l);
      if (k.txt && !/^\*/.test(x.l)) {
        const again = wpSetLine(k.line, wpScan(k.line, aliases), true);
        if (again) { x.set = again; x.txt = k.txt; }
      }
    }
    if (ev) times = ev[4] || ev[2] ? Number(ev[3]) : Math.max(1, Math.round(Number(ev[3]) / wpMinutes(ev[1])));
    if (/warm ?up|aquecimento|mobilidade|mobility/.test(x.l)) warm = true;
    else if (/\b(?:strength|forca)\b/.test(x.l)) warm = false;
    if (!x.set) {
      if (x.hits.length) {
        current = /\d/.test(x.l) ? null : lift(x.hits[0]);
        currentAll = !current ? [] : x.cx && x.cx.names ? x.cx.names : [current];
      }
      if (loose && x.hits.length && /\d/.test(x.l) && !/^\*/.test(x.l)) missed.push(x.l.trim());
      return;
    }
    const cx = x.cx && x.cx.parts ? x.cx : null;
    let al = cx ? cx.parts[0].al : lift(x.hits[0]) || (x.hits.length ? null : current), used = i;
    if (!al && !x.hits.length) {   // o movimento pode vir na linha de baixo
      let n = i + 1;
      while (n < info.length && !info[n].l.trim()) n++;
      if (n < info.length && !info[n].set && !/\d/.test(info[n].l)) { al = lift(info[n].hits[0]); if (al) used = n; }
    }
    // No aquecimento, "3 x 10 air squats" não é trabalho de força.
    if (warm && !x.set.pct && !(al && isBar(al))) return;
    if (x.set.single && times > 1 && times <= 20) x.set.sets = Array.from({ length: times }, () => x.set.sets[0]);
    if (x.set.single) times = 1;
    const ok = al && (loose || heading || ((cx || x.txt) && isBar(al)) ||
      (x.set.pct ? !x.set.single || hasFormat || out.some((o) => o.name === al.name) : hasFormat && isBar(al)));
    if (!ok) {
      if (loose) missed.push(x.l.trim());
      return;
    }
    if (!cx || lift(x.hits[0]) === al) { if (current !== al) { current = al; currentAll = [al]; } }
    last = Math.max(last, used);
    // Num complexo, cada movimento fica com as suas repetições e a mesma carga.
    const parts = cx ? cx.parts : [{ al, txt: x.txt }];
    const whole = parts.map((p, j) => p.txt + (j ? ' ' + p.al.name : '')).join(' + ');
    parts.forEach((p, j) => {
      let g = out.find((o) => o.name === p.al.name);
      if (!g) out.push(g = { name: p.al.name, category: p.al.cat || 'other', unit: 'reps', sets: [] });
      x.set.sets.forEach((y, k) => {
        const set = Object.assign({}, y);
        if (cx) set.reps = p.n;
        if (x.plus && set.pct) set.plus = true;
        if (parts.length > 1) {
          set.scheme = j ? (cx.bar ? 'no complexo com ' : 'em superset com ') + al.name : whole;
          if (cx.bar) { set.cx = i + '-' + k; if (j) set.lead = al.name; }
          else if (j) { set.pct = set.kg = null; delete set.pcts; delete set.plus; }   // superset: a carga é só do primeiro
        } else if (/\./.test(p.txt || '')) set.scheme = p.txt;
        g.sets.push(set);
      });
    });
  });
  return { groups: out, last, missed };
}

/* "até fazer 150 wall balls": o total que faz parar. Devolve o texto sem essa parte. */
function wpReadGoal(full, aliases) {
  const re = /(?:\bate\b|\buntil\b|\btill\b|\bto (?:complete|reach|accumulate)\b|\baccumulat\w*|\bacumul\w*|\btotal (?:of|de)\b)[^\d\n]{0,32}(\d+[^\n:;,(]*)/g;
  let m;
  while ((m = re.exec(full))) {
    const mv = wpReadSegment(m[1], aliases, [])[0];
    if (mv && mv.qty > 0 && !mv.scheme) {
      const lim = m[0].match(/\b(?:or|ou|max|cap)\b\D{0,8}(\d+) ?min/);
      return { mv, capMin: lim ? Number(lim[1]) : null, rest: full.slice(0, m.index) + ' '.repeat(m[0].length) + full.slice(m.index + m[0].length) };
    }
  }
  return null;
}

/* "1 / 1.2 / 1.2.3 …": rondas cumulativas, cada uma acrescenta o exercício
 * seguinte. Devolve as linhas sem esse desenho, ou null se não for o caso. */
function wpLadder(lines) {
  const step = (l) => /^\d+(?:\.\d+)*\.?$/.test(l) && l.replace(/\.$/, '').split('.').every((n, i) => Number(n) === i + 1);
  if (!lines.includes('1.2') || !lines.includes('1.2.3')) return null;
  return lines.filter((l) => !step(l) && !/^[.… ]{2,}$/.test(l));
}

/* Partes seguidas ("EMOM … followed by 2 rounds of …"): cada movimento conta as
 * suas rondas; se as partes forem iguais, juntam-se numa só lista. */
function wpJoinParts(moves, per) {
  const out = [];
  moves.forEach((mv) => {
    const n = mv.everyRound ? per[mv.seg] : 1;
    const same = mv.qty != null && !mv.scheme && out.find((o) => o.name === mv.name && o.q === mv.qty && o.weightKg === mv.weightKg && !o.scheme);
    if (same) same.n += n;
    else out.push(Object.assign(mv, { q: mv.qty, n }));
  });
  const N = out.length && out[0].n;
  const equal = N > 1 && out.every((o) => o.n === N && o.q != null);
  out.forEach((o) => {
    if (!equal && o.q != null && o.n > 1) { o.scheme = (o.scheme || o.q) + ' × ' + o.n; o.qty = o.q * o.n; }
    if (!equal) o.everyRound = false;
    delete o.q; delete o.n;
  });
  moves.splice(0, moves.length, ...out);
  return equal ? N : null;
}

function parseWodText(text, catalog) {
  const original = String(text || '').trim();
  const notes = [], unknown = [];
  let lines = wpFixTypos(wpNormalize(original), catalog).split('\n');
  const ladder = wpLadder(lines);
  if (ladder) lines = ladder;
  // Um nome entre aspas numa linha só dele é o nome do WOD.
  const quoted = original.split('\n').map((l) => l.trim().match(/^["“”]([^"“”]{3,60})["“”]$/)).find(Boolean);
  if (quoted) { const q = wpNormalize(quoted[1]); lines = lines.map((l) => (l.replace(/"/g, '').trim() === q ? '' : l)); }

  // Só interessa a parte de condicionamento: depois do último título dela.
  const isTitle = (l) => /^[^\d]*\b(definition|conditioning|metcon|wod|intervals)\W*$/.test(l) &&
    !/^\*/.test(l) && l.split(' ').length <= 7;
  const aliases = wpAliases(catalog);
  let start = 0;
  lines.forEach((l, i) => { if (isTitle(l)) start = i + 1; });
  if (start >= lines.length) start = 0;
  // A força: tudo o que vem antes do título e, sem título, o topo do texto.
  const strength = [];
  const addStrength = (r) => r.groups.forEach((g) => {
    const same = strength.find((x) => x.name === g.name);
    if (same) same.sets = same.sets.concat(g.sets); else strength.push(g);
  });
  if (start > 0) {
    const pre = wpReadStrength(lines.slice(0, start - 1), aliases, true);
    addStrength(pre);
    if (pre.missed.length) {
      notes.push('Antes do WOD há mais isto, que ficou só na descrição: ' + pre.missed.slice(0, 3).map((x) => '“' + x + '”').join(', ') + '.');
    }
  }
  const top = wpReadStrength(lines.slice(start), aliases, false);
  addStrength(top);
  start += top.last + 1;
  // As linhas com * são recomendações do treinador; "1." ou "A)" são estações.
  const station = /^(?:(?:\d+[.)]|[a-f][).:])\s+|min(?:uto|ute)?s? ?\d+ ?(?:[:.)-](?! ?\d+ ?[:.)]) ?| (?=\d|rest|descanso|max|[a-z]{4}))|(?:odd|even|impar(?:es)?|par(?:es)?|min\w* (?:impar(?:es)?|par(?:es)?))(?: min\w*)? ?[:.)-] ?)(?=\S)/;
  // Exceção: "* 200 m run after every round" é uma regra do treino.
  let kept = lines.slice(start).map((l) => (/^\*.*\d.*\b(?:rounds?|rondas?)\b|^\*.*\b(?:rounds?|rondas?)\b.*\d/.test(l) && wpScan(l, aliases).length ? l.replace(/^\*+ ?/, '') : l))
    .filter((l) => !/^\*/.test(l));
  // "min 1 - X, min 2 - X": minutos iguais são uma só estação.
  const each = kept.filter((l) => station.test(l)).map((l) => l.replace(station, '').trim());
  if (each.length > 1 && new Set(each).size === 1) {
    let seen = false;
    kept = kept.filter((l) => !station.test(l) || (!seen && (seen = true)));
  }
  const body = kept.map((l) => wpUnfold(wpPctRange(l.replace(station, '')), aliases));
  const goal = wpReadGoal(body.join('\n'), aliases);
  // Num EMOM sem minutos escritos, cada linha é um minuto: 4 linhas em 20
  // minutos são 5 rondas de 4. Com "+" na mesma linha é tudo no mesmo minuto.
  let enumerated = kept.filter((l) => station.test(l)).length, inferred = false;
  let isStation = (l) => station.test(l);
  if (!goal && !enumerated && /\bemom\b|every minute/.test(body.join('\n'))) {
    const own = (l) => /^\s*(?:rest|descanso)\b/.test(l) || wpScan(l, aliases).length > 0;
    const n = body.filter(own).length;
    if (n > 1) { enumerated = n; isStation = own; inferred = true; }
  }
  let st = -1;
  const stationOf = body.map((l, i) => (isStation(inferred ? l : kept[i]) ? ++st : st));
  const btw = wpBetween(goal ? goal.rest : body.join('\n'), aliases);
  const full = btw.text;
  const f = wpFormat(full);

  const moves = [];
  // "Followed by" e "for 4 minutes every minute" separam partes com contas próprias.
  const segs = full.split(/followed by:?|seguido de:?|(?=for \d+ min\w*,? every minute)/);
  let multi = 0;
  segs.forEach((s) => { if (/[a-z]/.test(s) && wpScan(s, aliases).length) multi++; });

  const alts = [];
  let timed = false;
  segs.forEach((seg, si) => {
    let times = null;
    let m = seg.match(/every (\d+(?:[.:]\d+)?) ?min[^\n]*? for (\d+)/);
    if (m) times = Math.round(Number(m[2]) / wpMinutes(m[1]));
    if ((m = seg.match(/for (\d+) min\w*,? every minute/))) times = Number(m[1]);
    wpReadSegment(seg, aliases, unknown, alts).forEach((mv) => {
      mv.seg = si;
      if (times > 1) {
        timed = true;
        if (mv.qty != null) { mv.scheme = (mv.scheme || mv.qty) + ' × ' + times; mv.qty *= times; mv.everyRound = false; }
        else if (mv.scheme) { if (multi > 1) mv.everyRound = false; if (mv.max) mv.of = times; }
        else { mv.qty = times; mv.everyRound = false; }   // "sprint a cada 2:30"
      }
      moves.push(mv);
    });
  });

  let rounds = f.rounds;
  // Partes com contas próprias, uma a seguir à outra.
  const parts = !timed && multi > 1 && f.format !== 'amrap' ? segs.map((x) => wpFormat(x)) : [];
  const joined = parts.some((x) => x.format === 'emom' || x.rounds) && !parts.some((x) => x.format === 'amrap' || x.interval);
  if (joined) {
    const per = parts.map((x) => (x.format === 'emom' ? x.rounds || (enumerated > 1 && x.capMin ? Math.floor(x.capMin / enumerated) : x.capMin) : x.rounds) || 1);
    const names = parts.map((x, i) => (x.format === 'emom' ? 'EMOM' + (x.capMin ? ' de ' + x.capMin + ' min' : '') + ' (' + per[i] + ' rondas)' : per[i] + (per[i] === 1 ? ' ronda' : ' rondas')));
    rounds = wpJoinParts(moves, per);
    f.format = 'forTime'; f.capMin = f.timeCap; f.guessed = false;
    notes.push('São partes seguidas: ' + names.join(' e depois ') + '. ' + (rounds ? 'Juntei tudo em ' + rounds + ' rondas; o' : 'Somei as rondas de cada uma; o') + ' tempo é o total.');
  }
  if (ladder && moves.length > 1) {
    moves.forEach((mv, i) => {
      const n = moves.length - i;
      if (mv.qty == null) return;
      Object.assign(mv, { scheme: mv.qty + ' × ' + n, qty: mv.qty * n, everyRound: false });
    });
    rounds = null;
    notes.push('Rondas cumulativas: cada ronda acrescenta um exercício. São ' + moves.length + ' rondas, o primeiro faz-se ' + moves.length + ' vezes e o último uma.');
  }
  if (goal && goal.capMin) { f.capMin = goal.capMin; notes.push('Acaba às ' + goal.mv.qty + ' ou aos ' + goal.capMin + ' minutos.'); }
  alts.forEach((a) => notes.push('O texto dá a escolher: ' + a.slice(0, -1).join(', ') + ' ou ' + a[a.length - 1] + '. Pus a primeira: podes trocar no registo.'));
  if (f.format === 'emom' && !goal) {
    const k = Math.max(1, enumerated);
    if (inferred && rounds && f.capMin === rounds) inferred = false;   // "20 rondas em 20 minutos": tudo no mesmo minuto
    if (rounds && !f.capMin) f.capMin = rounds * k;
    else if (f.capMin && !rounds) {
      if (f.capMin % k === 0) rounds = f.capMin / k;
      else notes.push(f.capMin + ' minutos não dão um número certo de rondas de ' + k + ' minutos. Escreve as rondas no registo.');
    }
    if (rounds && inferred && !f.rounds) notes.push('Contei um exercício por minuto. Se fazes todos no mesmo minuto, muda as rondas para ' + f.capMin + ' no registo.');
  }
  if (goal) rounds = wpApplyGoal(goal.mv, moves, f.format === 'emom' && segs.length === 1 ? enumerated : 0,
    (pos) => stationOf[full.slice(0, pos).split('\n').length - 1]);
  // "3 rounds" seguido de 3 blocos diferentes: é uma passagem por cada bloco.
  const blocks = full.split(/\n{2,}/).filter((b) => wpScan(b, aliases).length > 1);
  if (!joined && rounds > 1 && blocks.length === rounds && new Set(blocks).size > 1) {
    notes.push('São ' + rounds + ' blocos diferentes: contei cada um uma vez.');
    rounds = null;
  }
  if (segs.length === 1) wpApplyBetween(btw.marks, moves, f, rounds, goal, notes);
  if (btw.guessed) notes.push('Os metros sem mais nada escrito contei como corrida.');
  // Máximos em cada ronda: a app pede o número de cada uma.
  if (!goal && f.format !== 'amrap') {
    moves.forEach((mv) => {
      const n = mv.of || rounds;
      if (!mv.max || mv.qty != null) return;
      if (n > 1) Object.assign(mv, { perRound: [], of: n, everyRound: false });
      else if (f.format === 'emom') Object.assign(mv, { perRound: [], everyRound: false });
    });
  }
  // Em que minuto do EMOM cai cada movimento, para o mostrar assim.
  moves.forEach((mv) => { delete mv.seg; });
  const stations = f.format === 'emom' && enumerated > 1 && segs.length === 1 ? enumerated : 0;
  if (stations) moves.forEach((mv) => { mv.mins = mv.at || (mv.a == null ? [] : [Math.max(0, stationOf[full.slice(0, mv.a).split('\n').length - 1])]); });
  const total = moves.find((mv) => mv.goal);
  if (total) {
    notes.push('Vou pedir ' + wpBase1(total.name) + ' ' + (total.cycle ? 'minuto a minuto' + (total.at.length > 1 ? ', tudo na mesma soma,' : '') : 'ronda a ronda') + ' e parar quando chegares a ' + total.goal + '.');
  }
  const guess = Array.from(new Set(moves.filter((mv) => mv.unitGuess).map((mv) => wpBase1(mv.name))));
  if (guess.length) notes.push('O texto não diz se são calorias ou metros. Pus ' + guess.join(', ') + ': podes trocar no registo.');
  // "21-15-9" sem mais nada é, por convenção, para tempo.
  if (f.guessed && moves.length && !ladder && !moves.some((mv) => /^\d+(?:-\d+){2,}$/.test(mv.scheme || ''))) notes.push('O texto não diz o formato. Pus "For time".');
  if (f.sets) {
    notes.push('São ' + f.sets + ' × ' + f.each + ' min com pausa, ' + f.capMin + ' min de trabalho. ' + (f.goOn ? 'Continuas de onde paraste, por isso escreve o total de rondas.' : 'No resultado, soma as rondas de todos.'));
  } else if (f.format === 'amrap' && /\d ?(?:x|rounds?|rondas?|sets?)\b[^\n]*\bamrap|amrap[^\n]*\d ?(?:x|rounds|rondas|sets)\b|\brest\b/.test(full)) {
    notes.push('Parece ter mais do que um AMRAP ou pausas: no resultado, soma as rondas de todos.');
  }
  if (f.interval && !goal) notes.push('Treino por intervalos: confirma o formato e o que conta como resultado.');
  if (f.format === 'emom' && !rounds && !goal && !f.capMin) notes.push('Confirma quantas vezes repetes cada movimento no EMOM.');

  return {
    stations,
    name: /hyrox/.test(lines.join('\n')) ? 'Hyrox' : quoted ? quoted[1].trim() : '',
    format: f.format, capMin: f.capMin, roundsPlanned: rounds,
    strength, movements: moves.map((mv) => { const c = Object.assign({}, mv); delete c.a; delete c.max; return c; }), unknown: Array.from(new Set(unknown)), notes, description: original
  };
}

/* Junta o objetivo ao movimento que se faz ao máximo. Com vários minutos
 * diferentes (k estações), guarda em que minuto cai cada movimento, para se
 * saber quantas vezes foi feito quando o objetivo é atingido. Devolve as rondas. */
function wpApplyGoal(g, moves, k, stationAt) {
  const same = moves.filter((m) => m.name === g.name);
  const fixed = same.find((m) => m.qty != null);
  if (fixed) return Math.ceil(g.qty / fixed.qty);   // "10 por minuto até 150"
  const at = (m) => Math.max(0, stationAt(m.a));
  const main = same[0] || Object.assign({}, g, { a: null });
  const cyc = k > 1;
  Object.assign(main, {
    qty: null, goal: g.qty, perRound: [], everyRound: false, scheme: 'máx',
    weightKg: main.weightKg != null ? main.weightKg : g.weightKg
  });
  if (cyc) {
    main.cycle = k;
    main.at = same.length ? Array.from(new Set(same.map(at))).sort((a, b) => a - b) : Array.from({ length: k }, (_, i) => i);
    moves.forEach((m) => { if (m.name !== g.name && m.qty != null && m.everyRound) { m.each = m.qty; m.at = [at(m)]; } });
  }
  // Fica no fim: soma o que se faz em todos os minutos.
  same.forEach((m) => moves.splice(moves.indexOf(m), 1));
  moves.push(main);
  return null;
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

function wpReadSegment(seg, aliases, unknown, alts) {
  const blank = (s) => ' '.repeat(s.length);
  // Descansos, relógios e rondas não são quantidades de movimentos.
  const t = seg
    .replace(/\brest\b[^\n.]*?(?:seconds?|secs?|minutes?|mins?|\ds|')(?: between \w+)?/g, blank)
    .replace(/\brest the remainder[^\n]*/g, blank)
    .replace(/against an? \d+[^\n:]*?clock/g, blank)
    .replace(new RegExp('(?<=\\d ?(?:m|reps?)? )[12] ?x? ?(?=' + WP_DB + '\\b)', 'g'), blank)   // "60 m 2 DB …": são os halteres
    .replace(new RegExp('(?<=[a-z] )[12] ?x? ?(?=' + WP_DB + '\\b *(?:\\n|$))', 'g'), '')
    .replace(/as many [^\n:]*?(?:of ?:|of\b|possible)/g, blank)
    .replace(/for max cals?\b|for max reps\b/g, blank)
    .replace(new RegExp(WP_CAP_AFTER, 'g'), blank).replace(new RegExp(WP_CAP_BEFORE, 'g'), blank)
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
    // "10 bar muscle ups / 7 ring muscle ups" e "ski/row/bike" também.
    const prevMv = out[out.length - 1];
    const kin = (n) => (/ (?:Cals|Meters)$/.test(n) ? 'máquina' : (n.match(/(?:Muscle|Pull|Push)-?\s?up|Dip$/i) || [''])[0].toLowerCase().replace(/\W/g, ''));
    const thisName = machine ? h.al.name.split('|')[/Meters$/.test(prevMv ? prevMv.name : '') ? 0 : 1].slice(2) : h.al.name;
    if (prevMv && (/^[^\S\n]*(?:or|ou)\b[^\n]*$/.test(pre) || (/^[^\S\n]*\/[^\n]*$/.test(pre) && kin(thisName) && kin(thisName) === kin(prevMv.name)))) {
      const n = (pre.match(/\d+/) || [''])[0];
      const last = alts && alts[alts.length - 1];
      const label = (n ? n + ' ' : '') + wpBase1(thisName);
      if (last && last.of === prevMv) last.push(label);
      else if (alts) { const a = [(prevMv.qty != null && n ? prevMv.qty + ' ' : '') + wpBase1(prevMv.name), label]; a.of = prevMv; alts.push(a); }
      return;
    }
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
      const isKg = /^\s*(?:kgs?\b|%)/.test(tail);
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
    // "100/80 kg or 50% 1RM": fica a carga, e a % aparece ao lado.
    const orPct = kg != null && post.slice(used).match(/^[^\S\n]*(?:or|ou)[^\S\n]*(\d{2,3}) ?%(?: ?(?:of |do |de )?(?:1 ?)?(?:rm|pr)\b)?/);
    if (orPct) used += orPct[0].length;
    // "@ 60%" do máximo: a app converte em kg com o teu RM.
    let pct = null, pcts = null;
    const pr = !cardio && kg == null && post.match(/^[^\d\n]{0,12}(\d{2,3}(?:[.,]5)?)-(\d{2,3}(?:[.,]5)?)%(?:\s*(?:of |do |de )?(?:1 ?)?(?:rm|pr)\b)?/);
    const pc = !pr && !cardio && kg == null && post.match(/^[^\d\n]{0,12}(\d{2,3}(?:[.,]5)?)\s*%(?:\s*(?:of |do |de )?(?:1 ?)?(?:rm|pr)\b)?/);
    if (pr) { pcts = wpPctSteps([wpNum(pr[1]), wpNum(pr[2])]); pct = pcts[0]; used = pr[0].length; }
    else if (pc) { pct = wpNum(pc[1]); used = pc[0].length; }
    else if (!cardio && kg == null) {
      const pb = pre.match(/(\d+)?\s*(?:reps?|x)?\s*@?\s*(\d{2,3})\s*%[^\d\n]*$/);
      if (pb) { pct = Number(pb[2]); if (pb[1]) { qty = Number(pb[1]); sch = null; } }
    }
    from = h.b + used;

    let name = h.al.name, unitGuess = false;
    if (machine) {
      unitGuess = !unit && !/\bcal/.test(pre) && !/^\s*cal/.test(post);
      const isCal = /^cal/.test(unit || '') || /\bcal\w*[^\d]*$/.test(pre) || (unit == null && (qty == null || qty < 100));
      name = name.split('|')[isCal ? 1 : 0].slice(2);
    }
    if (/buy ?in|cash ?out/.test(pre)) every = false;
    out.push({ name, category: h.al.cat || 'other', unit: h.al.unit || 'reps', qty, weightKg: kg, everyRound: every, scheme: sch, a: h.a, max: max && qty == null });
    if (qty != null && /^m(?!ax)/.test(unit || '') && !h.al.unit) out[out.length - 1].unit = 'm';
    if (pct) out[out.length - 1].pct = pct;
    if (pcts) out[out.length - 1].pcts = pcts;
    if (orPct) out[out.length - 1].orPct = Number(orPct[1]);
    // "60 cals" sem máquina, depois de "ski/row/bike": é a mesma escolha.
    if (!h.txt && alts) { const a = alts.find((x) => /Cals$/.test(x.of.name)); if (a) out[out.length - 1].name = a.of.name; }
    if (unitGuess) out[out.length - 1].unitGuess = true;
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

/* ---------- Percentagens em kg ---------- */

let wpBest = {};   // exerciseId -> melhor 1RM estimado dos últimos 90 dias

async function loadWpBest() {
  const since = addDaysISO(todayISO(), -90);
  const [sets, sessions] = await Promise.all([getAnnotatedSets(), DB.getSessions()]);
  const recent = new Set(sessions.filter((s) => s.date >= since).map((s) => s.id));
  wpBest = {};
  sets.forEach((s) => {
    if (s.warmup || !(s.weightKg > 0) || !(s.reps > 0) || !recent.has(s.sessionId)) return;
    wpBest[s.exerciseId] = Math.max(wpBest[s.exerciseId] || 0, setE1rm(s));
  });
}

/* O máximo de que sai a percentagem: o teu RM; sem ele, o 1RM estimado dos
 * treinos recentes; sem ambos, o melhor RM da família (Clean, Snatch…). */
function wpBase(name) {
  const ex = wpExerciseFor(name);
  if (!ex) return null;
  if (rmFor(ex.id)) return { kg: rmFor(ex.id), txt: 'RM ' + kgTxt(rmFor(ex.id), 1, 0) + ' kg', step: wpStep(ex) };
  if (wpBest[ex.id]) return { kg: wpBest[ex.id], txt: '1RM estimado ' + Math.round(wpBest[ex.id]) + ' kg', step: wpStep(ex) };
  const fam = liftFamilyOf(ex.id);
  const best = fam && familyIds(fam).filter((id) => rmFor(id)).sort((a, b) => rmFor(b) - rmFor(a))[0];
  return best ? { kg: rmFor(best), txt: 'pelo RM de ' + exerciseName(best) + ', ' + kgTxt(rmFor(best), 1, 0) + ' kg', step: wpStep(ex) } : null;
}

const wpStep = (ex) => (ex.category === 'barbell' ? 2.5 : 1);   // o que dá para montar na barra
const wpPctKg = (base, pct) => (base && pct ? Math.round((base.kg * pct) / 100 / base.step) * base.step : null);

/* Num complexo a carga é a mesma: sai do máximo do primeiro movimento. */
const wpSetKg = (s, base) => (s.kg != null ? s.kg : wpPctKg(s.lead ? wpBase(s.lead) : base, s.pct));

/* "75% 75 kg · 80% 80 kg · 85% 85 kg" */
const wpPctTxt = (p) => dec(p, p % 1 ? 1 : 0) + '%';
const wpRangeKgs = (pcts, base) => pcts.map((p) => ({ p, kg: wpPctKg(base, p) }));
const wpRangeHtml = (pcts, base, plus) => '<small class="wp-cx wp-range">' + wpRangeKgs(pcts, base).map((x, i) => '<span>' + wpPctTxt(x.p) + (plus && i === pcts.length - 1 ? '+' : '') +
  (x.kg != null ? ' <strong>' + kgTxt(x.kg, 1, 0) + ' kg</strong>' : '') + '</span>').join('') + '</small>';
/* Curto, para o registo e o botão: "75–85 kg". */
function wpRangeShort(pcts, base) {
  const k = wpRangeKgs(pcts, base).map((x) => x.kg);
  return k[0] == null ? Math.min(...pcts) + '–' + Math.max(...pcts) + '%' : kgTxt(Math.min(...k), 1, 0) + '–' + kgTxt(Math.max(...k), 1, 0) + ' kg';
}

/* Séries seguidas iguais numa linha só: "3 × 5 · 75% · 82,5 kg". */
function wpSetGroups(g, base) {
  const out = [];
  g.sets.forEach((raw) => {
    // O segundo movimento do complexo não repete o intervalo: já está no primeiro.
    const s = raw.lead && raw.pcts ? { reps: raw.reps, scheme: raw.scheme, cx: raw.cx, lead: raw.lead } : raw;
    const kg = s.lead && raw.pcts ? null : wpSetKg(s, base);
    const last = out[out.length - 1];
    if (last && last.reps === s.reps && last.pct === s.pct && last.kg === kg && last.scheme === s.scheme && String(last.pcts) === String(s.pcts) && !!last.plus === !!s.plus) last.n++;
    else out.push({ n: 1, reps: s.reps, pct: s.pct, kg, scheme: s.scheme, cx: s.cx, pcts: s.pcts, plus: s.plus, lead: s.lead });
  });
  return out;
}

function wpStrengthHtml(list) {
  if (!list.length) return '';
  return '<p class="xc-cap">Força</p><div class="wp-list">' + list.map((g) => {
    const ex = wpExerciseFor(g.name);
    const base = wpBase(g.name);
    const usesPct = g.sets.some((s) => s.pct && !s.lead);
    return '<div class="wp-row wp-lift"><b>' + escapeHtml(ex ? ex.name : g.name) + (ex ? '' : ' <em>novo</em>') +
      (usesPct && base ? '<small>' + escapeHtml(base.txt) + '</small>' : '') + '</b><span>' +
      wpSetGroups(g, base).map((x) => '<span>' + x.n + ' × ' + x.reps + (x.pct && !x.pcts ? ' · ' + wpPctTxt(x.pct) + (x.plus ? ' ou mais' : '') : '') +
        (x.pcts ? (x.lead ? '' : wpRangeHtml(x.pcts, base, x.plus)) : x.kg != null ? ' <strong>' + kgTxt(x.kg, 1, 0) + ' kg</strong>' : '') + (x.scheme ? '<small class="wp-cx">' + escapeHtml(x.scheme) + '</small>' : '') + '</span>').join('') +
      '</span></div>' +
      (usesPct && !base ? '<div class="wp-rm"><span>Para dizer os kg, falta o teu RM:</span><input type="number" inputmode="decimal" min="0" step="0.5" placeholder="kg" aria-label="RM de ' + escapeHtml(g.name) + '">' +
        '<button type="button" class="btn-secondary" data-wp-rm="' + escapeHtml(g.name) + '">Guardar RM</button></div>' : '');
  }).join('') + '</div>' + (list.some((g) => g.sets.some((s) => s.pct && !s.lead) && wpBase(g.name)) ? '<p class="hint">Barra arredondada aos 2,5 kg mais próximos.' +
    (list.some((g) => g.sets.some((s) => s.pcts)) ? ' No registo fica o peso mais baixo do intervalo: muda-o para o que usares.' : '') + '</p>' : '');
}

async function saveWpRm(btn) {
  const kg = numOrNull(btn.previousElementSibling.value);
  if (!(kg > 0)) return toast('Escreve o teu RM em kg.');
  const name = btn.dataset.wpRm;
  const g = parseWodText($('#wp-text').value, exercises.map((e) => e.name)).strength.find((x) => x.name === name);
  await ensureExercises(wpExerciseFor(name) ? [] : [[name, g ? g.category : 'barbell', 'reps']]);
  await DB.savePr({ exerciseId: wpExerciseFor(name).id, kg, date: null, updatedAt: new Date().toISOString() });
  await loadPrs();
  refreshPastePreview();
  toast('RM guardado');
}

/* "60 m burpee broad jump" quando no teu catálogo esse movimento se conta em
 * repetições: 60 m não são 60 reps, por isso a distância fica como nota. */
function wpAsMetres(m) {
  const ex = wpExerciseFor(m.name);
  return ex && m.unit === 'm' && m.qty != null && exerciseUnit(ex.id) === 'reps'
    ? Object.assign({}, m, { qty: null, scheme: m.everyRound || !m.scheme ? m.qty + ' m' : m.scheme + ' m' }) : m;
}

function wpPreviewHtml(p) {
  const strength = wpStrengthHtml(p.strength);
  if (!p.movements.length && p.strength.length) {
    return strength + '<p class="hint">Só encontrei a força. Não há WOD neste texto.</p>';
  }
  if (!p.movements.length) {
    return '<p class="hint">Não encontrei movimentos neste texto. Podes usá-lo na mesma: fica na descrição.</p>';
  }
  const timed = p.format === 'forTime' || p.format === 'other';
  const per = p.format === 'emom' && p.capMin && p.roundsPlanned ? p.capMin / p.roundsPlanned : null;
  const head = [WP_FORMAT_LABEL[p.format], !timed && p.capMin ? p.capMin + ' min' : null,
    p.roundsPlanned ? p.roundsPlanned + ' rondas' + (Number.isInteger(per) ? ' de ' + per + ' min' : '') : null,
    timed && p.capMin ? 'time cap ' + p.capMin + ' min' : null].filter(Boolean).join(' · ');
  // O que vai ser pedido no fim, conforme o formato.
  const ask = p.format === 'amrap' ? 'No registo escreves as rondas completas e as reps a mais.'
    : p.format === 'forTime' ? (p.capMin ? 'No registo escreves o tempo, ou as reps feitas se bateres no cap.' : 'Sem time cap: no registo escreves só o tempo.') : '';
  const row = (raw) => {
    const m = wpAsMetres(raw);
    const ex = wpExerciseFor(m.name);
    const unit = ex ? exerciseUnit(ex.id) : m.unit;
    const pctKg = m.pct ? wpPctKg(wpBase(m.name), m.pct) : null;
    if (m.pct) return '<div class="wp-row"><b>' + escapeHtml(wpBase1(ex ? ex.name : m.name)) + (ex ? '' : ' <em>novo</em>') + '</b><span>' +
      escapeHtml((m.scheme || (m.qty == null ? '—' : m.qty)) + (m.pcts ? '' : ' · ' + m.pct + '%')) + (m.pcts ? wpRangeHtml(m.pcts, wpBase(m.name)) + (pctKg ? '' : ' <small>falta o RM</small>') : pctKg ? ' <strong>' + kgTxt(pctKg, 1, 0) + ' kg</strong>' : ' <small>falta o RM</small>') + '</span></div>';
    const qty = m.perRound ? 'máx' + (p.stations ? '' : ' por ronda') + (m.goal && !p.stations ? ', até ' + m.goal : '') : m.qty == null ? (m.scheme || '—') : (m.scheme && m.scheme !== m.qty + '"' ? m.scheme + ' = ' : '') + m.qty + (UNITS[unit] ? ' ' + UNITS[unit] : '');
    return '<div class="wp-row"><b>' + escapeHtml(wpBase1(ex ? ex.name : m.name)) + (ex ? '' : ' <em>novo</em>') + '</b><span>' +
      escapeHtml(qty + (m.weightKg != null ? ' · ' + kgTxt(m.weightKg, 1, 0) + ' kg' : '')) +
      (m.orPct ? '<small class="wp-cx">ou ' + m.orPct + '% do RM' + (wpPctKg(wpBase(m.name), m.orPct) ? ' = ' + kgTxt(wpPctKg(wpBase(m.name), m.orPct), 1, 0) + ' kg' : '') + '</small>' : '') + '</span></div>';
  };
  // Num EMOM com minutos diferentes, um bloco por minuto, como no quadro.
  const total = p.movements.find((m) => m.goal);
  const list = !p.stations ? p.movements.map(row).join('')
    : Array.from({ length: p.stations }, (_, i) => {
      const here = p.movements.filter((m) => m.mins.includes(i));
      return '<h4>Minuto ' + (i + 1) + '</h4>' + (here.map(row).join('') || '<div class="wp-row"><span>descanso</span></div>');
    }).join('') + (total ? '<div class="wp-row wp-total"><b>Total de ' + escapeHtml(wpBase1(total.name)) + '</b><span>até <strong>' + total.goal + '</strong></span></div>' : '');
  return strength + '<p class="xc-cap">' + escapeHtml(head) + '</p><div class="wp-list">' + list + '</div>' +
  (p.unknown.length ? '<div class="dt-alert">' + dIcon('bolt') + '<span>Não reconheci: ' + p.unknown.map((u) => '“' + escapeHtml(u) + '”').join(', ') + '. Acrescenta à mão.</span></div>' : '') +
  (ask ? '<p class="hint">' + ask + '</p>' : '') + p.notes.map((n) => '<p class="hint">' + escapeHtml(n) + '</p>').join('');
}

async function openPasteSheet(text) {
  await loadWpBest();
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
  const pasted = inEditor && editor.groups.some((g) => g.fromPaste);
  if (inEditor && ($('#f-wod-desc').value.trim() || wodMovements.length || pasted) &&
      !confirm('Substituir o WOD desta sessão' + (pasted ? ' e a força já colada' : '') + ' pelo texto colado?')) return;
  closeSheet(true);
  if (!inEditor) {
    await openEditor(null);
    setEditorSlot(1);   // o treino da box é o Treino 1
  }
  await ensureExercises(p.strength.concat(p.movements).filter((m) => !wpExerciseFor(m.name)).map((m) => [m.name, m.category, m.unit]));
  const kept = applyPastedStrength(p.strength);
  // Só força: o WOD fica por preencher e o texto vai para as notas.
  if (!p.movements.length && p.strength.length) {
    if (!$('#f-notes').value.trim()) $('#f-notes').value = p.description;
    editor.fromDraft = p.description;
    return toast('Força preenchida. Confirma e guarda.' + kept);
  }
  if (!inEditor || p.name) $('#f-wod-name').value = p.name;
  $('#f-wod-format').value = p.format;
  $('#f-wod-cap').value = p.capMin != null ? p.capMin : '';
  $('#f-wod-rounds-planned').value = p.roundsPlanned != null ? p.roundsPlanned : '';
  $('#f-wod-desc').value = p.description;
  wodMovements = p.movements.map(wpAsMetres).map((m) => ({
    exerciseId: wpExerciseFor(m.name).id, qty: m.qty, weightKg: m.weightKg != null ? m.weightKg : wpPctKg(wpBase(m.name), m.pct),
    everyRound: m.everyRound, scheme: m.scheme, ...wodMoveExtras(m)
  }));
  editor.wodCapped = false;
  editor.emomK = p.format === 'emom' ? p.stations || 1 : null;   // antes de desenhar: as rondas saem daqui
  editor.emomN = wodMovements.length;
  editor.emomAuto = p.roundsPlanned && p.capMin === p.roundsPlanned * editor.emomK ? p.roundsPlanned : null;
  renderWodMovements();
  editor.fromDraft = p.description;   // ao gravar, este treino deixa de estar guardado para hoje
  toast((p.strength.length ? 'Força e ' : '') + p.movements.length + (p.movements.length === 1 ? ' movimento' : ' movimentos') + ' do WOD preenchidos. Confirma e guarda.' + kept);
}

/* Os pesos do intervalo, para os teres à vista no registo. */
function wpRangeNote(g, base) {
  const seen = new Set();
  return g.sets.filter((s) => s.pcts && !s.lead && !seen.has(String(s.pcts)) && seen.add(String(s.pcts)))
    .map((s) => wpRangeKgs(s.pcts, base).map((x, i) => wpPctTxt(x.p) + (s.plus && i === s.pcts.length - 1 ? '+' : '') + (x.kg != null ? ' = ' + kgTxt(x.kg, 1, 0) + ' kg' : '')).join(' · ')).join('\n') || null;
}

/* A força colada entra no bloco Força. Um exercício que já lá tenhas posto à
 * mão não é tocado; devolve o aviso a mostrar nesse caso. */
function applyPastedStrength(list) {
  editor.groups = editor.groups.filter((g) => !g.fromPaste);
  const kept = [];
  const key = DB.uid().slice(0, 8);
  list.forEach((g) => {
    const ex = wpExerciseFor(g.name);
    if (editor.groups.some((x) => x.exerciseId === ex.id)) { kept.push(ex.name); return; }
    const base = wpBase(g.name);
    // Sem máximo conhecido, guarda a % do dia: o 1RM sai dela e da carga.
    const top = Math.max(0, ...g.sets.map((s) => (s.lead ? 0 : s.pct || 0)));
    editor.groups.push({
      exerciseId: ex.id, pctPr: !base && top ? top : null, fromPaste: true,
      range: wpRangeNote(g, base),
      sets: g.sets.map((s) => ({ reps: s.reps, weightKg: wpSetKg(s, base), warmup: false, scheme: s.scheme || null, cx: s.cx ? key + s.cx : null }))
    });
  });
  renderGroups();
  return kept.length ? ' ' + kept.join(', ') + ' já estava preenchido: não mexi.' : '';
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
  let hint = 'toca para o registar';
  if (today) {   // as cargas da força à vista, sem abrir
    await loadWpBest();
    const g = parseWodText(d.text, exercises.map((e) => e.name)).strength[0];
    if (g) hint = g.name + ': ' + wpSetGroups(g, wpBase(g.name)).map((x) => x.n + '×' + (x.scheme || x.reps) + (x.pcts ? ' a ' + wpRangeShort(x.pcts, wpBase(g.name)) : x.kg != null ? ' a ' + kgTxt(x.kg, 1, 0) + ' kg' : x.pct ? ' a ' + x.pct + '%' : '')).join(', ');
  }
  host.innerHTML = '<button type="button" class="qr-btn" data-wp-open' + (today ? '="draft"' : '') + '>' + dIcon('layers') +
    '<span><b>' + (today ? 'Treino de hoje guardado' : 'Colar treino') + '</b><small>' +
    (today ? escapeHtml(hint) : 'preenche o WOD a partir do texto da box') + '</small></span></button>';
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
    else if (ev.target.closest('[data-wp-rm]')) saveWpRm(ev.target.closest('[data-wp-rm]'));
    else if (ev.target.closest('[data-wp-use]')) usePastedWod();
    else if (ev.target.closest('[data-wp-later]')) savePastedDraft();
  });
}

if (typeof module !== 'undefined') module.exports = { parseWodText };
