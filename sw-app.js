/**
 * Service Worker als Modul: sw.js (Offline, Kacheln, Updates) und der Abgleich (js/sw/sync.js). Angemeldet von
 * js/data/offline.js – kann ein Browser keinen Service Worker als Modul, nimmt er sw.js allein (ohne Abgleich, die
 * Seiten gleichen dann selbst ab).
 */
// BUILD aus sw.js, von appdata/version.py. Ohne Änderung in dieser Datei startet Chromium den neuen Service Worker
// beim Update nicht, wenn nur sw.js neu ist – „Aktualisieren“ endete dann mit „Das Laden hat nicht geklappt“
// Stand: 3bf7649687
import './sw.js';
import './js/sw/sync.js';
