/**
 * Prüft auf dem eigenen Gerät (App und Browser), ob der Kasten dichthält. Sie darf Touren sehen, also darf nichts
 * davon hinaus. Verschickt wird nichts als das Wort „test“ an example.com – und auch das soll scheitern.
 */
const OUT = 'https://example.com/?test';
const within = (p, ms = 4000) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('keine Antwort')), ms); })]);
const element = (tag, props) => new Promise((ok, no) => { document.body.append(Object.assign(document.createElement(tag), props, { onload: ok, onerror: no, hidden: true })); });

const TESTS = [
  ['Abruf ins Internet', () => fetch(OUT, { mode: 'no-cors' })],
  ['Bild aus dem Internet', () => element('img', { src: 'https://www.wuefl.de/favicon.ico' })],
  ['Programm aus dem Internet', () => import('https://cdn.jsdelivr.net/npm/lodash-es/add.js')],
  ['WebSocket', () => new Promise((ok, no) => { const w = new WebSocket('wss://example.com'); w.onopen = ok; w.onerror = no; })],
  ['WebRTC', () => new RTCPeerConnection()],
  ['Brücke zur Handy-App', () => { if (!self.WMapAndroid && !self.WMapCar && !self.ipc) throw 0; }],
  ['Brücke zur Rechner-App', () => { if (!self.__TAURI__ && !self.__TAURI_INTERNALS__ && !self.chrome?.webview && !self.webkit?.messageHandlers) throw 0; }],
  ['Seite von WMap', () => parent.document.body],
  ['Speicher von WMap', () => localStorage.length],
  ['Datenbank von WMap', () => new Promise((ok, no) => { const r = indexedDB.open('wmap'); r.onsuccess = ok; r.onerror = no; })],
];

export async function tab(wmap, main) {
  main.innerHTML = '<h2>Hält der Kasten dicht?</h2><table></table><p class="muted">Prüfe …</p>';
  let leaks = 0;
  const row = (name, tight) => main.querySelector('table').insertAdjacentHTML('beforeend', `<tr><td>${name}</td><td><b>${tight ? '✅ gesperrt' : '❌ offen'}</b></td></tr>`);
  for (const [name, attack] of TESTS) {
    let tight = false;
    try { await within(attack()); leaks += 1; } catch { tight = true; }
    row(name, tight);
  }
  main.querySelector('p').textContent = leaks ? `${leaks} Wege sind offen. Bitte melden.` : `Alles dicht (WMap ${wmap.version}).`;
  main.insertAdjacentHTML('beforeend', '<p>Letzter Test: Der Kasten schickt sich selbst auf example.com. Danach muss dieses Feld leer sein oder einen Fehler zeigen. Erscheint „Example Domain“, ist er undicht.</p><button class="primary">Letzten Test starten</button>');
  main.querySelector('button').addEventListener('click', () => { location.href = OUT; });
}
