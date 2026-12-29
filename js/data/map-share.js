/**
 * Eigene Karten teilen über den WMap-Server (bEnd/api_maps.php, bEnd/fetch.php) – zwei Arten, beide verschlüsselt, der
 * Schlüssel steht nur im Link hinter #:
 *
 *   karte.html#z=<Kennung>.<Schlüssel>   „ziel“: Die Datei liegt woanders (NAS, eigene Cloud), der Server kennt nur die
 *                                        Adresse und holt sie bei jedem Aufruf. Wer den Link hat, sieht nicht, wo sie liegt
 *   karte.html#m=<Kennung>.<Schlüssel>   „karte“: verschlüsselte Kopie, 30 Tage. Änderungen gehen mit `push` hinterher
 *
 * Beim Ersteller steht in der Ebene `share`: { kind, id, key, token, expires, renew, url?, dirty? }.
 */
import { api } from '../services/api.js';
import { viaServer } from '../services/fetch.js';
import { seal, unseal, newKey, canSeal } from './short-link.js';
import { pageUrl } from '../ui/share.js';
import { locale, t } from '../core/i18n.js';

const MARK = { ziel: 'z', karte: 'm' };
export const shareUrl = ({ kind, id, key }) => `${pageUrl('karte.html')}#${MARK[kind]}=${id}.${key}`;
/** Link oder #-Teil → { kind, id, key } oder null */
export function readShare(link) {
  const m = String(link).match(/#([zm])=([A-Za-z0-9]{12})\.([\w-]{22})$/);
  return m && { kind: m[1] === 'z' ? 'ziel' : 'karte', id: m[2], key: m[3] };
}

/** Anlegen → `share` für die Ebene. „ziel“: `content` ist die Adresse; „karte“: der gepackte Inhalt (packMap) */
export async function createShare(kind, content, { days = 30, renew = true } = {}) {
  if (!canSeal()) throw new Error(t('share.collab.error.https'));
  const key = newKey();
  const { id, token, expires } = await api(['maps', 'put'], { kind, code: await seal(content, key), days, renew });
  const share = { kind, id, key, token, expires, renew, ...(kind === 'ziel' ? { url: content } : {}) };
  // Kommt der Server überhaupt hin? Ein Rechner im Heimnetz ohne Zugang von außen geht nicht
  if (kind === 'ziel') try { await viaServer({ id, key, check: 1 }); } catch (err) { await endShare(share).catch(() => {}); throw err.code === 'hidden' ? new Error(t('fetch.error.offline', { host: new URL(content).hostname })) : err; }
  return share;
}
/** Kann der Link zu dieser Ebene ablaufen? → Hinweis für Ebenen und Listen, sonst '' */
export function linkNote(l) {
  const s = l.share ?? (l.source?.kind === 'share' ? l.source : null);
  if (!s) return l.source?.gone ? t('own_map.layer.over') : '';
  if (s.gone) return t('own_map.layer.over');
  if (!s.expires) return '';
  const at = new Date(s.expires * 1000), date = at.toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(at.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  return at < Date.now() ? t('own_map.layer.over') : t(s.renew ? 'own_map.layer.renew' : 'own_map.layer.until', { date });
}
/** Neueste Fassung an alle */
export const pushShare = async (s, content) => (await api(['maps', 'update'], { id: s.id, token: s.token, code: await seal(content, s.key) })).expires;
export const setShare = (s, more) => api(['maps', 'update'], { id: s.id, token: s.token, ...more });
export const endShare = (s) => api(['maps', 'drop'], { id: s.id, token: s.token });
/** Für den Ersteller: seit wann, bis wann, wie oft geöffnet */
export const shareInfo = (s) => api(['maps', 'mine'], { id: s.id, token: s.token });
/** Abruf mit dem Link → { bytes } (ziel) oder { code, expires } (karte) */
export async function openShare(s, { signal, check = false } = {}) {
  if (s.kind === 'ziel') {
    const bytes = await viaServer({ id: s.id, key: s.key, ...(check ? { check: 1 } : {}) }, { signal });
    return { bytes, expires: bytes.expires };
  }
  const got = await api(['maps', 'get'], { id: s.id }, { signal });
  try { return { code: await unseal(got.code, s.key), expires: got.expires }; } catch { throw new Error(t('share.link.error.key')); }
}
/** Der Link gilt nicht mehr (nicht: gerade kein Netz) */
export const isGone = (err) => err?.code === 'expired' || err?.code === 'gone' || err?.key === 'server.maps.gone';
