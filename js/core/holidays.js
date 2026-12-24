/**
 * Gesetzliche Feiertage in Europa, den USA und Kanada – als Regeln statt als Liste von Daten (wenige KB, gilt jedes Jahr).
 *
 *   0101      fester Tag (MMTT)              e39 / o-2   Tage nach/vor Ostern (westlich / orthodox)
 *   3mo1      dritter Montag im Januar       -1mo5       letzter Montag im Mai
 *   sa0620    erster Samstag ab dem 20. Juni
 *   Anhängsel +  fällt er aufs Wochenende, zusätzlich der nächste freie Werktag (Großbritannien)
 *             ^  nur vom Sonntag auf den Montag          ~  Samstag → Freitag, Sonntag → Montag (USA)
 *             _  fällt er auf Sonntag, stattdessen am Samstag (Niederlande)
 *             @2026  erst ab diesem Jahr
 *   =Name     eigener Name; ohne Namen gilt der übliche aus der Sprachdatei (holidays.<Schlüssel>, siehe NAMES)
 *
 * `s`: zusätzliche Tage je Bundesland, Kanton, Region (Schlüssel: Anfang eines Worts im Namen, wie Photon ihn liefert, klein und
 * ohne Akzente; „*“: in allen, die nicht widersprechen). `d` beginnt mit „-“: gilt dort nicht. `z`: Zeitzone. Islamische Feiertage (Türkei, Bosnien, Albanien,
 * Kosovo) richten sich nach dem Mond und fehlen.
 */
import { t } from './i18n-text.js';

const NAMES = {
  '0101': 'new_year', '0106': 'epiphany', '0107': 'orthodox_christmas', '0319': 'st_joseph', 'e-3': 'maundy_thursday', 'e-2': 'good_friday',
  'o-2': 'good_friday', 'o-1': 'holy_saturday', e0: 'easter', o0: 'easter', e1: 'easter_monday', o1: 'easter_monday', '0501': 'labour_day', '0508': 'victory_day',
  e39: 'ascension', e49: 'pentecost', o49: 'pentecost', e50: 'whit_monday', o50: 'whit_monday', e60: 'corpus_christi', '0624': 'midsummer', sa0620: 'midsummer',
  '0815': 'assumption', '1101': 'all_saints', sa1031: 'all_saints', '1111': 'armistice', '1208': 'immaculate_conception', '1224': 'christmas_eve',
  '1225': 'christmas', '1226': 'second_christmas', '1231': 'new_years_eve',
};

const DE_BASE = '0101 e-2 e1 0501 e39 e50 1003=Tag der Deutschen Einheit 1225 1226';
const REFORM = '1031=Reformationstag';
const TABLE = {
  de: { z: 'Europe/Berlin', d: DE_BASE, s: {
    'baden-w': '0106 e60 1101', bayern: '0106 e60 0815 1101', bavaria: '0106 e60 0815 1101', berlin: '0308=Frauentag', brandenburg: REFORM, bremen: REFORM, hamburg: REFORM,
    hessen: 'e60', mecklenburg: `0308=Frauentag ${REFORM}`, niedersachsen: REFORM, nordrhein: 'e60 1101', 'rheinland-pf': 'e60 1101', saarland: 'e60 0815 1101',
    'sachsen-anhalt': `0106 ${REFORM}`, sachsen: `${REFORM} we1116=Buß- und Bettag`, schleswig: REFORM, thuringen: `0920=Weltkindertag ${REFORM}` } },
  at: { z: 'Europe/Vienna', d: '0101 0106 e1 0501 e39 e50 e60 0815 1026=Nationalfeiertag 1101 1208 1225 1226' },
  // Kantone: fast überall Karfreitag, Oster- und Pfingstmontag, 26. Dezember; darunter die Ausnahmen und die katholischen Tage
  ch: { z: 'Europe/Zurich', d: '0101 e39 0801=Bundesfeier 1225', s: {
    '*': 'e-2 e1 e50 1226', valais: '-e-2 -e1 -e50 -1226 0319 e60 0815 1101 1208', wallis: '-e-2 -e1 -e50 -1226 0319 e60 0815 1101 1208', ticino: '-e-2 0106 0319 0501 e60 0629=San Pietro e Paolo 0815 1101 1208',
    luzern: '0102=Berchtoldstag e60 0815 1101 1208', uri: '0106 0319 e60 0815 1101 1208', schwyz: '0106 0319 e60 0815 1101 1208', obwalden: '0102=Berchtoldstag e60 0815 0925=Bruder Klaus 1101 1208', nidwalden: '0319 e60 0815 1101 1208',
    zug: '0102=Berchtoldstag e60 0815 1101 1208', fribourg: 'e60 0815 1101 1208', solothurn: '', zurich: '0102=Berchtoldstag 0501', bern: '0102=Berchtoldstag', basel: '0501', schaffhausen: '0102=Berchtoldstag 0501', thurgau: '0102=Berchtoldstag 0501',
    'st. gallen': '1101', 'sankt gallen': '1101', glarus: '0102=Berchtoldstag th0401=Näfelser Fahrt 1101', aargau: '0102=Berchtoldstag', jura: '0102=Berchtoldstag 0501 e60 0623=Fête de l’indépendance 0815 1101', neuchatel: '0301=Instauration de la République 0501', geneve: 'th0907=Jeûne genevois 1231 -1226', vaud: '0102=Berchtoldstag mo0917=Lundi du Jeûne -1226' } },
  li: { z: 'Europe/Vaduz', d: '0101 0106 e-2 e1 0501 e39 e50 e60 0815=Staatsfeiertag 0908=Mariä Geburt 1101 1208 1225 1226' },
  lu: { z: 'Europe/Luxembourg', d: '0101 e1 0501 0509=Europadag e39 e50 0623=Nationalfeierdag 0815 1101 1225 1226' },
  be: { z: 'Europe/Brussels', d: '0101 e1 0501 e39 e50 0721=Nationale feestdag / Fête nationale 0815 1101 1111 1225' },
  nl: { z: 'Europe/Amsterdam', d: '0101 e0 e1 0427=Koningsdag_ e39 e49 e50 1225 1226' },
  fr: { z: 'Europe/Paris', d: '0101 e1 0501 0508 e39 e50 0714=Fête nationale 0815 1101 1111 1225', s: { 'grand est': 'e-2 1226', alsace: 'e-2 1226' } },
  mc: { z: 'Europe/Monaco', d: '0101^ 0127=Sainte Dévote e1 0501^ e39 e50 e60 0815^ 1101^ 1119=Fête du Prince^ 1208^ 1225^' },
  it: { z: 'Europe/Rome', d: '0101 0106 e0 e1 0425=Festa della Liberazione 0501 0602=Festa della Repubblica 0815 1004=San Francesco@2026 1101 1208 1225 1226', s: { trentino: 'e50', bolzano: 'e50' } },
  sm: { z: 'Europe/San_Marino', d: '0101 0106 0205=Sant’Agata e0 e1 0325=Arengo 0401=Capitani Reggenti 0501 e60 0728=Liberazione dal Fascismo 0815 0903=San Marino 1001=Capitani Reggenti 1101 1102 1208 1225 1226' },
  es: { z: 'Europe/Madrid', d: '0101 0106 e-2 0501 0815 1012=Fiesta Nacional 1101 1206=Día de la Constitución 1208 1225', s: {
    '*': 'e-3', cataluna: '-e-3 e1 0624 0911=Diada Nacional 1226', catalunya: '-e-3 e1 0624 0911=Diada Nacional 1226', catalonia: '-e-3 e1 0624 0911=Diada Nacional 1226', 'comunitat val': '-e-3 0319 e1 0624 1009=Dia de la Comunitat', 'valencian': '-e-3 0319 e1 0624 1009=Dia de la Comunitat',
    'illes balears': '0301=Dia de les Illes Balears e1 1226', euskadi: 'e1', 'pais vasco': 'e1', navarra: 'e1', 'la rioja': 'e1 0609=Día de La Rioja', andaluc: '0228=Día de Andalucía', aragon: '0423=San Jorge', asturias: '0908=Día de Asturias',
    canarias: '0530=Día de Canarias', cantabria: '0915=La Bien Aparecida', 'castilla y': '0423=Día de Castilla y León', 'castilla-la': 'e60 0531=Día de Castilla-La Mancha', extremadura: '0908=Día de Extremadura', galicia: '0517=Día das Letras Galegas 0725=Santiago Apóstol', madrid: '0502=Comunidad de Madrid', 'comunidad de madrid': '0502=Comunidad de Madrid', 'region de murcia': '0609=Región de Murcia' } },
  ad: { z: 'Europe/Andorra', d: '0101 0106 0314=Dia de la Constitució e-2 e1 0501 e50 0815 0908=Meritxell 1101 1208 1225 1226' },
  pt: { z: 'Europe/Lisbon', d: '0101 e-2 e0 0425=Dia da Liberdade 0501 e60 0610=Dia de Portugal 0815 1005=Implantação da República 1101 1201=Restauração da Independência 1208 1225' },
  gb: { z: 'Europe/London', d: '0101+ e-2 e1 1mo5=Early May bank holiday -1mo5=Spring bank holiday 1225+ 1226+', s: {
    england: '-1mo8=Summer bank holiday', wales: '-1mo8=Summer bank holiday', cymru: '-1mo8=Summer bank holiday', scotland: '-e1 0102=2nd January+ 1mo8=Summer bank holiday 1130=St Andrew’s Day+',
    'northern ireland': '0317=St Patrick’s Day+ 0712=Battle of the Boyne+ -1mo8=Summer bank holiday' } },
  ie: { z: 'Europe/Dublin', d: '0101 1mo2=St Brigid’s Day 0317=St Patrick’s Day e1 1mo5=May Day 1mo6=June Holiday 1mo8=August Holiday -1mo10=October Holiday 1225 1226' },
  is: { z: 'Atlantic/Reykjavik', d: '0101 e-3 e-2 e0 e1 th0419=Sumardagurinn fyrsti 0501 e39 e49 e50 0617=Þjóðhátíðardagurinn 1mo8=Frídagur verslunarmanna 1224 1225 1226 1231' },
  dk: { z: 'Europe/Copenhagen', d: '0101 e-3 e-2 e0 e1 e39 e49 e50 0605=Grundlovsdag 1225 1226' },
  no: { z: 'Europe/Oslo', d: '0101 e-3 e-2 e0 e1 0501 0517=Grunnlovsdagen e39 e49 e50 1225 1226' },
  se: { z: 'Europe/Stockholm', d: '0101 0106 e-2 e0 e1 0501 e39 e49 0606=Sveriges nationaldag sa0620 sa1031 1225 1226' },
  fi: { z: 'Europe/Helsinki', d: '0101 0106 e-2 e0 e1 0501=Vappu e39 e49 sa0620 sa1031 1206=Itsenäisyyspäivä 1225 1226' },
  ee: { z: 'Europe/Tallinn', d: '0101 0224=Iseseisvuspäev e-2 e0 0501 e49 0623=Võidupüha 0624 0820=Taasiseseisvumispäev 1224 1225 1226' },
  lv: { z: 'Europe/Riga', d: '0101 e-2 e0 e1 0501 0504=Neatkarības atjaunošana^ 0623=Līgo diena 0624 1118=Proklamēšanas diena^ 1224 1225 1226 1231' },
  lt: { z: 'Europe/Vilnius', d: '0101 0216=Valstybės atkūrimo diena 0311=Nepriklausomybės atkūrimo diena e0 e1 0501 0624 0706=Valstybės diena 0815 1101 1102=Vėlinės 1224 1225 1226' },
  pl: { z: 'Europe/Warsaw', d: '0101 0106 e0 e1 0501 0503=Święto Konstytucji e49 e60 0815 1101 1111=Święto Niepodległości 1224@2025 1225 1226' },
  cz: { z: 'Europe/Prague', d: '0101 e-2 e1 0501 0508 0705=Cyril a Metoděj 0706=Mistr Jan Hus 0928=Den české státnosti 1028=Vznik Československa 1117=Den boje za svobodu 1224 1225 1226' },
  sk: { z: 'Europe/Bratislava', d: '0101 0106 e-2 e1 0501 0705=Cyril a Metod 0829=Výročie SNP 1101 1224 1225 1226' },
  hu: { z: 'Europe/Budapest', d: '0101 0315=Nemzeti ünnep e-2 e0 e1 0501 e49 e50 0820=Államalapítás ünnepe 1023=Nemzeti ünnep 1101 1224@2024 1225 1226' },
  si: { z: 'Europe/Ljubljana', d: '0101 0102 0208=Prešernov dan e0 e1 0427=Dan upora 0501 0502 e49 0625=Dan državnosti 0815 1031=Dan reformacije 1101 1225 1226' },
  hr: { z: 'Europe/Zagreb', d: '0101 0106 e0 e1 0501 0530=Dan državnosti e60 0622=Dan antifašističke borbe 0805=Dan pobjede 0815 1101 1118=Dan sjećanja 1225 1226' },
  ba: { z: 'Europe/Sarajevo', d: '0101 0102 0501 0502' },
  rs: { z: 'Europe/Belgrade', d: '0101 0102 0107 0215=Dan državnosti 0216=Dan državnosti o-2 o-1 o0 o1 0501 0502 1111' },
  me: { z: 'Europe/Podgorica', d: '0101 0102 0107 o-2 o1 0501 0502 0521=Dan nezavisnosti 0522 0713=Dan državnosti 0714 1113=Njegošev dan' },
  mk: { z: 'Europe/Skopje', d: '0101 0107 o1 0501 0524=Kiril i Metodij 0802=Ilinden 0908=Den na nezavisnosta 1011=Den na vostanieto 1023=Den na revolucijata 1208=Kliment Ohridski' },
  al: { z: 'Europe/Tirane', d: '0101 0102 0314=Dita e Verës 0322=Nevruz e0 e1 o0 o1 0501 0905=Nënë Tereza 1128=Dita e Flamurit 1129=Dita e Çlirimit 1208 1225' },
  gr: { z: 'Europe/Athens', d: '0101 0106 o-48=Kathara Deftera 0325=Ikosti Pempti Martiou o-2 o0 o1 0501 o50 0815 1028=Imera tou Ochi 1225 1226' },
  cy: { z: 'Asia/Nicosia', d: '0101 0106 o-48=Kathara Deftera 0325=Ikosti Pempti Martiou 0401=Kypros-Imera o-2 o0 o1 0501 o50 0815 1001=Imera Anexartisias 1028=Imera tou Ochi 1225 1226' },
  bg: { z: 'Europe/Sofia', d: '0101+ 0303=Osvobozhdenie+ o-2 o-1 o0 o1 0501+ 0506=Gergyovden+ 0524=Kiril i Metodiy+ 0906=Saedinenie+ 0922=Nezavisimost+ 1224+ 1225+ 1226+' },
  ro: { z: 'Europe/Bucharest', d: '0101 0102 0106 0107=Sfântul Ioan 0124=Unirea Principatelor o-2 o0 o1 0501 0601=Ziua Copilului o49 o50 0815 1130=Sfântul Andrei 1201=Ziua Națională 1225 1226' },
  md: { z: 'Europe/Chisinau', d: '0101 0107 0108 0308 o0 o1 o8 0501 0509 0601 0827=Ziua Independenței 0831=Limba noastră 1225' },
  mt: { z: 'Europe/Malta', d: '0101 0210=San Pawl 0319 0331=Jum il-Ħelsien e-2 0501 0607=Sette Giugno 0629=San Pietru u San Pawl 0815 0908=Il-Vitorja 0921=Jum l-Indipendenza 1208 1213=Jum ir-Repubblika 1225' },
  tr: { z: 'Europe/Istanbul', d: '0101 0423=Ulusal Egemenlik ve Çocuk Bayramı 0501 0519=Gençlik ve Spor Bayramı 0715=Demokrasi Bayramı 0830=Zafer Bayramı 1029=Cumhuriyet Bayramı' },
  us: { z: 'America/New_York', d: '0101~ 3mo1=Martin Luther King Jr. Day 3mo2=Presidents’ Day -1mo5=Memorial Day 0619=Juneteenth~ 0704=Independence Day~ 1mo9=Labor Day 2mo10=Columbus Day 1111=Veterans Day~ 4th11=Thanksgiving 1225~' },
  ca: { z: 'America/Toronto', d: '0101 e-2 mo0518=Victoria Day 0701=Canada Day^ 1mo9=Labour Day 1225' },
};
/** Zeitzonen, die vom Rest des Landes abweichen (Anfang des Namens der Region) */
const ZONES = {
  es: { canarias: 'Atlantic/Canary' }, pt: { acores: 'Atlantic/Azores', azores: 'Atlantic/Azores', madeira: 'Atlantic/Madeira' },
  us: Object.fromEntries([['America/Chicago', 'alabama arkansas illinois iowa kansas louisiana minnesota mississippi missouri nebraska north_dakota oklahoma south_dakota tennessee texas wisconsin'],
    ['America/Denver', 'colorado idaho montana new_mexico utah wyoming'], ['America/Phoenix', 'arizona'], ['America/Los_Angeles', 'california nevada oregon washington'], ['America/Anchorage', 'alaska'], ['Pacific/Honolulu', 'hawaii']]
    .flatMap(([z, list]) => list.split(' ').map((s) => [s.replace('_', ' '), z]))),
  ca: { 'british columbia': 'America/Vancouver', alberta: 'America/Edmonton', saskatchewan: 'America/Regina', manitoba: 'America/Winnipeg', 'nova scotia': 'America/Halifax', 'new brunswick': 'America/Halifax', 'prince edward': 'America/Halifax', newfoundland: 'America/St_Johns' },
};

const plain = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Längster passender Wortanfang: „Hansestadt Bremen“, „Canton du Jura“; „Sachsen-Anhalt“ ist nicht „Sachsen“ */
const pick = (map, state) => { const s = ` ${plain(state)}`; return Object.keys(map ?? {}).filter((k) => k !== '*' && s.includes(` ${k}`)).sort((a, b) => b.length - a.length)[0]; };

/** Osterabstand rechnen: westlich (Gauß/Butcher) bzw. orthodox (julianisch, im gregorianischen Kalender) */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
function orthodox(y) {
  const d = (19 * (y % 19) + 15) % 30, e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7, n = d + e + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1 + 13);
}
/** Ostersonntag eines Jahres – auch für „easter“ in Öffnungszeiten (core/opening-hours.js) */
export const easterSunday = easter;

const DOW = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const TOKEN = /(-)?([eo]-?\d+|-?\d(?:su|mo|tu|we|th|fr|sa)\d+|(?:su|mo|tu|we|th|fr|sa)\d{4}|\d{4})(?:=(.*?))?([+^~_])?(?:@(\d{4}))?(?=\s+(?:-?(?:[eo]-?\d|-?\d(?:su|mo|tu|we|th|fr|sa)\d|(?:su|mo|tu|we|th|fr|sa)\d{4}|\d{4}))|\s*$)/y;

/** Regeltext → [{ rule, name, shift, from, not }] */
function parse(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  for (let rest = text; rest.trim();) {
    rest = rest.trim();
    TOKEN.lastIndex = 0;
    // „-1mo5“ ist der letzte Montag, „-e1“ und „-1226“ heißen „gilt hier nicht“
    const not = /^-(?:[eo]|\d{4})/.test(rest);
    const m = TOKEN.exec(not ? rest.slice(1) : rest);
    if (!m) throw new Error(`Feiertagsregel: ${rest.slice(0, 40)}`);
    out.push({ rule: (m[1] ?? '') + m[2], name: m[3] ?? null, shift: m[4] ?? null, from: Number(m[5] ?? 0), not });
    rest = (not ? rest.slice(1) : rest).slice(m[0].length);
  }
  return out;
}

const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function dateOf(rule, y) {
  let m = rule.match(/^([eo])(-?\d+)$/);
  if (m) return plus(m[1] === 'e' ? easter(y) : orthodox(y), Number(m[2]));
  m = rule.match(/^(\d\d)(\d\d)$/);
  if (m) return new Date(y, m[1] - 1, Number(m[2]));
  m = rule.match(/^([a-z]{2})(\d\d)(\d\d)$/);
  if (m) { const d = new Date(y, m[2] - 1, Number(m[3])); return plus(d, (DOW.indexOf(m[1]) - d.getDay() + 7) % 7); }
  m = rule.match(/^(-?\d)([a-z]{2})(\d+)$/);
  const n = Number(m[1]), wd = DOW.indexOf(m[2]), mon = Number(m[3]) - 1;
  if (n > 0) { const d = new Date(y, mon, 1); return plus(d, ((wd - d.getDay() + 7) % 7) + 7 * (n - 1)); }
  const d = new Date(y, mon + 1, 0);
  return plus(d, -((d.getDay() - wd + 7) % 7));
}

const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const years = new Map();

function year(country, state, y) {
  const c = TABLE[country];
  const own = pick(c.s, state) ?? '';
  const id = `${country}|${own || !!state}|${y}`;
  if (years.has(id)) return years.get(id);
  const rules = parse([c.d, state && c.s?.['*'], c.s?.[own]].filter(Boolean).join(' '));
  const gone = new Set(rules.filter((r) => r.not).map((r) => r.rule));
  const days = new Map();
  const list = rules.filter((r) => !r.not && !gone.has(r.rule) && y >= r.from).map((r) => ({ ...r, date: dateOf(r.rule, y) }));
  // Der 1. Januar des nächsten Jahres kann auf den 31. Dezember fallen (USA)
  for (const r of rules) if (r.shift === '~' && r.rule === '0101') list.push({ ...r, date: new Date(y + 1, 0, 1) });
  for (const r of list) if (r.shift === '_' && r.date.getDay() === 0) r.date = plus(r.date, -1);
  for (const r of list) days.set(key(r.date), r);
  for (const r of list) {
    const wd = r.date.getDay();
    if (!r.shift || r.shift === '_' || (wd !== 0 && wd !== 6) || (r.shift === '^' && wd === 6)) continue;
    let d = r.shift === '~' && wd === 6 ? plus(r.date, -1) : plus(r.date, wd === 6 ? 2 : 1);
    // Der Ersatztag rückt weiter, wenn dort schon einer liegt (25. und 26. Dezember am Wochenende)
    while (r.shift === '+' && days.has(key(d))) d = plus(d, 1);
    if (!days.has(key(d))) days.set(key(d), r);
  }
  years.set(id, days);
  if (years.size > 60) years.delete(years.keys().next().value);
  return days;
}

/** Kennt die Tabelle das Land? */
export const knowsHolidays = (region) => !!TABLE[region?.country];

/** Feiertag an diesem Tag (Ortszeit) in { country: 'de', state: 'Hessen' } → { name } oder null */
export function holidayOn(date, region) {
  if (!knowsHolidays(region)) return null;
  const r = year(region.country, region.state, date.getFullYear()).get(key(date));
  if (!r) return null;
  return { name: r.name ?? (NAMES[r.rule] ? t(`holidays.${NAMES[r.rule]}`) : t('poi.hours.holiday')) };
}

/**
 * Feiertage, Heiligabend und Silvester der nächsten zwölf Monate → [{ date, name, eve, fixed, easter }].
 * `fixed`: jedes Jahr am selben Tag; `easter`: Abstand zu Ostern in Tagen; beides nicht: Datum gilt nur dieses Mal.
 */
export function comingHolidays(region, from) {
  const out = [];
  const at = (y, m, d) => new Date(y, m, d);
  for (let i = 0; i < 365; i += 1) {
    const date = at(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const y = date.getFullYear(), m = date.getMonth(), d = date.getDate();
    const h = holidayOn(date, region);
    if (!h) {
      if (m === 11 && (d === 24 || d === 31)) out.push({ date, name: t(`holidays.${d === 24 ? 'christmas_eve' : 'new_years_eve'}`), eve: true, fixed: true, easter: null });
      continue;
    }
    const e = easterSunday(y), off = Math.round((Date.UTC(y, m, d) - Date.UTC(y, e.getMonth(), e.getDate())) / 86400000);
    const always = (day) => [1, 2, 3, 4, 5].every((n) => holidayOn(day(y + n), region)?.name === h.name);
    const fixed = always((x) => at(x, m, d));
    out.push({ date, name: h.name, eve: false, fixed, easter: !fixed && always((x) => { const s = easterSunday(x); return at(x, s.getMonth(), s.getDate() + off); }) ? off : null });
  }
  return out;
}

/** Zeitzone der Region – null, wenn unbekannt */
export function zoneOf(region) {
  const c = region?.country;
  return ZONES[c]?.[pick(ZONES[c], region.state)] ?? TABLE[c]?.z ?? null;
}
