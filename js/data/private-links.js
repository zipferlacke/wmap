/**
 * Private Adressen in einer eigenen Karte (Beschreibung, Knopf, übrige Angaben): Beim Teilen sähen sie alle. WMap fragt vorher
 * (pages/karte.js askLinks) und nimmt sie sonst heraus (data/map-file.js shareable).
 *
 * Privat heißt: ein Server im Heimnetz, eine IP-Adresse, ein Name, wie ihn Router und NAS nach außen bekommen, oder der
 * Server, auf dem die eigene Karte bzw. Cloud liegt. Jede unbekannte Webseite zu melden, wäre bei jedem Link eine Frage.
 */
import { provider } from '../services/fetch.js';

const HOME = /(^|\.)(local|lan|home|internal|intranet|localdomain|home\.arpa|fritz\.box|speedport\.ip|localhost|myfritz\.net|duckdns\.org|dyndns\.(org|info|tv|biz|com|de)|dyndns1?\.de|no-ip\.(org|com|biz|info)|ddns\.net|ddnss\.(de|org|eu)|dynv6\.net|dedyn\.io|hopto\.org|zapto\.org|sytes\.net|spdns\.(de|org|eu)|selfhost\.(de|eu|bz|co)|goip\.de|synology\.me|diskstation\.me|myds\.me|i234\.me|myqnapcloud\.com|ug\.link|ts\.net|asuscomm\.com|tplinkdns\.com)$/i;
const URLS = /\bhttps?:\/\/[^\s"'<>]+|\b(?:\d{1,3}\.){3}\d{1,3}\b(?::\d+)?(?:\/[^\s"'<>]*)?|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b(?::\d+)?(?:\/[^\s"'<>]*)?/gi;
const hostOf = (url) => { try { return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase(); } catch { return ''; } };

/** Server, auf denen die Karte selbst liegt (`home`: die verbundene Cloud) */
const ownHosts = (l) => [l.address, l.share?.url, l.cloudShare?.url, ...(l.home ?? [])].filter((u) => u && !provider(u)).map(hostOf);
const isPrivate = (host, own) => !!host && (own.includes(host) || HOME.test(host) || /^[\d.]+$/.test(host) || host.startsWith('[') || !host.includes('.'));
const inText = (s, own) => [...String(s ?? '').matchAll(URLS)].map((m) => m[0].replace(/[.,;:!?)]+$/, '')).filter((u) => isPrivate(hostOf(u), own));

/** → [{ i: Nummer des Objekts (-1: Beschreibung der Karte), name, url, host }], ohne erlaubte (`linksOk`) */
export function privateLinks(l) {
  const own = ownHosts(l), ok = l.linksOk ?? [], out = [];
  const take = (i, name, s) => { for (const url of inText(s, own)) if (!ok.includes(hostOf(url)) && !out.some((x) => x.i === i && x.url === url)) out.push({ i, name, url, host: hostOf(url) }); };
  take(-1, l.name, l.note);
  (l.data?.features ?? []).forEach((f, i) => { for (const v of Object.values(f.properties)) if (typeof v === 'string') take(i, f.properties.name, v); });
  return out;
}
/** Karte ohne diese Links; die Ebene selbst bleibt, wie sie ist */
export function withoutPrivate(l) {
  const found = privateLinks(l);
  if (!found.length) return l;
  // Die längsten zuerst: „nas.local/a“ steckt auch in „nas.local/a/b“
  const urls = [...new Set(found.map((x) => x.url))].sort((a, b) => b.length - a.length);
  const clean = (s) => urls.reduce((x, u) => x.replaceAll(u, ''), s).replace(/[ \t]{2,}/g, ' ').trim();
  return { ...l, note: clean(l.note ?? ''), data: { ...l.data, features: l.data.features.map((f) => {
    const p = Object.fromEntries(Object.entries(f.properties).map(([k, v]) => [k, typeof v === 'string' ? clean(v) : v]));
    if (!p.url) delete p.url_text;
    return { ...f, properties: p };
  }) } };
}
