/**
 * Lizenzen von Kartendaten: erkennen, was man damit darf, und beim Anbieten im Katalog danach fragen.
 *
 *   licenseOf('© LGLN (CC BY 4.0)')  → 'CC BY 4.0'
 *   ruleOf('CC BY 4.0')              → 'name' (Texte: area_export.rule.*)
 */
import { esc } from './geo.js';
import { t } from './i18n.js';

export const LICENSE_URL = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-NC 4.0': 'https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC-SA 4.0': 'https://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY 3.0 AU': 'https://creativecommons.org/licenses/by/3.0/au/',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/', 'dl-de/by-2-0': 'https://www.govdata.de/dl-de/by-2-0', 'dl-de/zero-2-0': 'https://www.govdata.de/dl-de/zero-2-0',
  ODbL: 'https://www.openstreetmap.org/copyright', 'Licence Ouverte 2.0': 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
  'Open Government Licence – Ontario': 'https://www.ontario.ca/page/open-government-licence-ontario',
};
/** Zur Wahl beim Anbieten; '' steht für alles andere und eigene Daten ohne Lizenz */
const CHOICE = ['CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-NC-SA 4.0', 'CC0', 'ODbL', 'dl-de/by-2-0', 'dl-de/zero-2-0', 'Licence Ouverte 2.0'];

const FIND = /CC[ -]?BY(?:[ -](?:NC|SA|ND))*(?: \d\.\d(?: [A-Z]{2})?)?|CC0(?: 1\.0)?|public domain|ODbL(?: 1\.0)?|dl-de\/(?:by|zero)-2-0|Licence Ouverte(?: 2\.0)?/i;
/** Lizenz in einer Quellenangabe, sonst '' */
export const licenseOf = (text) => String(text ?? '').match(FIND)?.[0] ?? '';
/** Quellenangabe ohne die Lizenz darin: „© LGLN, CC BY 4.0“ → „© LGLN“ */
export const ownerPart = (text) => String(text ?? '').replace(FIND, '').replace(/\(\s*\)/g, '').replace(/[\s,;·–-]+$/, '').trim();

/** Was die Lizenz erlaubt: free, name, share, nc (nicht gewerblich), nd (nicht verändern), unknown */
export const ruleOf = (license) => (!license ? 'unknown' : /zero|public domain|CC0/i.test(license) ? 'free' : /\bND\b/i.test(license) ? 'nd' : /\bNC\b/i.test(license) ? 'nc' : /BY[ -]SA/i.test(license) ? 'share' : 'name');

/** Zwei Felder für das Anbieten: von wem die Daten sind und unter welcher Lizenz */
export const licenseFields = (by = '') => `<label>${t('licenses.by')}<input type="text" name="credit" maxlength="200" placeholder="© …" value="${esc(by && `© ${by}`)}"></label>
  <label>${t('licenses.license')}<select name="license"><option value="?">${t('licenses.choose')}</option>${CHOICE.map((l) => `<option>${l}</option>`).join('')}<option value="">${t('licenses.other')}</option></select></label>`;
/** Eingaben der beiden Felder → Quellenangabe; `need`: beide müssen ausgefüllt sein, sonst null */
export function creditFrom({ credit = '', license = '' }, need) {
  const by = credit.replace(/^©\s*$/, '').trim();
  if (need && (!by || license === '?')) return null;
  return license && license !== '?' && !licenseOf(by) ? `${by} (${license})`.trim() : by;
}
