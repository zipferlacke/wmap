/**
 * Plugins › Themes: Vorschaubild, Editor, Teilen. Was ein Theme ist und wie es geprüft wird: core/look.js.
 *
 *   thumb(look)                     kleines Bild für die Karte in der Liste
 *   openEditor(box, look, { onDone })  Editor in `box`; die Seite selbst zeigt das Theme gleich beim Ändern
 *   shareLook(look)                 Link (alles steckt hinter # – ohne Server, ohne Konto) oder Datei
 *   lookFromHash()                  Theme aus so einem Link oder null
 */
import { theme } from '../core/theme.js';
import { COLORS, CORNERS, SPACES, FONTS, cleanLook, shownColors, lookVars, mix } from '../core/look.js';
import { packJson, unpackJson, download } from '../data/store.js';
import { pageUrl, share } from '../ui/share.js';
import { ask, toast } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

export const lookName = (l) => l.name || t(`plugins.look.names.${l.id}`);
const isLight = () => !theme.dark;

export function thumb(l) {
  const s = shownColors(isLight() ? l.light : l.dark), r = CORNERS[l.corners][0];
  return `<span class="look-thumb" style="background:${s.bg};border-radius:${0.7 * r}rem;--line-c:${mix(s.bg, s.text, 0.17)}" aria-hidden="true">
    <i style="background:${s.text};width:60%"></i><i class="box" style="background:${s.field};border-radius:${0.35 * r}rem"></i><i class="btn" style="background:${s.accent};border-radius:${r === 1 ? 1 : 0.35 * r}rem"></i></span>`;
}

export function openEditor(box, start, { onDone }) {
  const l = structuredClone(start);
  let mode = isLight() ? 'light' : 'dark';
  let dirty = false;
  const show = () => { theme.tryLook({ ...cleanLook(l), id: 'trial' }); theme.force(mode === 'dark'); };
  const choice = (key, values) => `<div class="look-row"><span>${t(`plugins.look.${key}.title`)}</span><span class="chip-row" role="group">${values.map((v) => `<button type="button" class="chip" data-look="${key}" data-v="${v}" aria-pressed="${l[key] === v}">${t(`plugins.look.${key}.${v}`)}</button>`).join('')}</span></div>`;
  const paint = () => {
    const { fixed } = shownColors(l[mode]);
    box.innerHTML = `
      <button type="button" class="button plug-back" data-look="cancel"><span class="msr">arrow_back</span> ${t('common.cancel')}</button>
      <label class="look-name"><input type="text" aria-label="${t('plugins.look.name')}" maxlength="60" data-look-text="name" placeholder="${t('plugins.look.name')}" value="${esc(l.name)}"></label>
      <div class="look-sample" aria-hidden="true">
        <strong>${t('plugins.look.sample.title')}</strong><span class="button primary">${t('plugins.look.sample.button')}</span>
        <div><b>${t('plugins.look.sample.tour')}</b><small>11,9 km · 1:06 h</small></div>
        <svg viewBox="0 0 200 26" preserveAspectRatio="none"><path d="M4 20 C40 2 70 26 110 12 S170 4 196 8" fill="none" stroke="${l[mode].route}" stroke-width="5" stroke-linecap="round"/></svg>
      </div>
      <div class="chip-row" role="group">${['light', 'dark'].map((m) => `<button type="button" class="chip" data-look="mode" data-v="${m}" aria-pressed="${mode === m}"><span class="msr">${m === 'light' ? 'light_mode' : 'dark_mode'}</span>${t(`settings.look.theme.options.${m}`)}</button>`).join('')}</div>
      <div class="look-rows">
        ${COLORS.map((k) => `<label class="look-row"><span>${t(`plugins.look.colors.${k}`)}</span><input type="color" data-look-color="${k}" value="${l[mode][k]}"></label>`).join('')}
        ${choice('corners', Object.keys(CORNERS))}${choice('space', SPACES)}${choice('font', Object.keys(FONTS))}
      </div>
      <p class="muted look-fixed" ${fixed.length ? '' : 'hidden'}>${t('plugins.look.fixed')}</p>
      <div class="plug-actions"><button type="button" class="button primary" data-look="save"><span class="msr">check</span> ${t('common.save')}</button></div>`;
  };
  const end = (saved) => {
    box.removeEventListener('click', click);
    box.removeEventListener('input', input);
    removeEventListener('popstate', gone);
    theme.tryLook(undefined);
    theme.force(null);
    if (saved !== undefined) onDone(saved);
  };
  const gone = () => end();
  const click = async (e) => {
    const b = e.target.closest('[data-look]');
    if (!b) return;
    e.stopPropagation();
    const { look: act, v } = b.dataset;
    if (act === 'save') { if (!l.name.trim()) { toast(t('plugins.look.need_name')); box.querySelector('[data-look-text]').focus(); return; } end(cleanLook(l)); return; }
    if (act === 'cancel') {
      if (dirty && await ask({ icon: 'palette', title: t('plugins.look.discard.title'), buttons: [{ value: 'no', label: t('plugins.look.discard.keep') }, { value: 'yes', label: t('plugins.look.discard.yes'), primary: true }] }) !== 'yes') return;
      end(null);
      return;
    }
    if (act === 'mode') mode = v; else { l[act] = v; dirty = true; }
    paint(); show();
    box.querySelector(`[data-look="${act}"][data-v="${v}"]`)?.focus();
  };
  const input = (e) => {
    const k = e.target.dataset.lookColor;
    if (k) { l[mode][k] = e.target.value; dirty = true; show(); box.querySelector('.look-sample path').setAttribute('stroke', l[mode].route); box.querySelector('.look-fixed').hidden = !shownColors(l[mode]).fixed.length; }
    if (e.target.dataset.lookText) { l.name = e.target.value; dirty = true; }
  };
  box.addEventListener('click', click);
  box.addEventListener('input', input);
  addEventListener('popstate', gone);
  paint(); show();
}

const small = ({ name, by, light, dark, corners, space, font }) => ({ name, by, light, dark, corners, space, font });
export async function shareLook(l) {
  const v = await ask({ icon: 'share', title: t('plugins.look.share.title', { name: lookName(l) }), text: t('plugins.look.share.text'),
    buttons: [{ value: 'file', label: t('plugins.look.share.file') }, { value: 'link', label: t('plugins.look.share.link'), primary: true }] });
  const o = small({ ...l, name: lookName(l) });
  if (v === 'link') share({ title: o.name, text: t('plugins.look.share.message', { name: o.name }), url: async () => `${pageUrl('plugins.html')}#theme=${await packJson(o)}` }, toast);
  if (v === 'file') download(`${o.name.replace(/[^\p{L}\d _-]/gu, '') || 'Theme'}.wmap-theme.json`, `${JSON.stringify({ type: 'wmap-theme', ...o }, null, 2)}\n`, 'application/json');
}
export async function lookFromHash() {
  const code = location.hash.match(/^#theme=([\w\-.~%+/=]{10,4000})$/)?.[1];
  if (!code) return null;
  const l = cleanLook(await unpackJson(decodeURIComponent(code)).catch(() => null));
  if (!l) toast(t('plugins.look.bad'));
  // Neue Kennung: Der Link kann kein eigenes Theme überschreiben
  return l && { ...l, id: cleanLook({ ...l, id: '' }).id };
}
