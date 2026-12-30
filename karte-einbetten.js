/**
 * Eigene Karte von WMap auf einer Webseite. Die Punkte stehen als GeoJSON in der Seite selbst:
 *
 *   <script type="application/geo+json" data-wmap="flohmarkt" data-hoehe="420">{ … }</script>
 *   <script src="https://app.wuefl.de/wmap/karte-einbetten.js" async></script>
 *
 * Je Karte kommt ein iframe dahinter (karte.html), das die Punkte von hier bekommt. „In WMap öffnen“ führt zur Adresse
 * dieser Seite: WMap liest die Punkte dort heraus, sie bleiben also immer auf dem Stand der Seite.
 */
(() => {
  const home = new URL('.', document.currentScript.src), run = () => {
    for (const s of document.querySelectorAll('script[type="application/geo+json"][data-wmap]:not([data-da])')) {
      s.dataset.da = '';
      let name = 'WMap';
      try { name = JSON.parse(s.textContent).name || name; } catch { /* karte.html meldet den Fehler */ }
      const f = document.createElement('iframe');
      f.src = `${home}karte.html?nur=karte&daten&von=${encodeURIComponent(`${location.href.split('#')[0]}#${encodeURIComponent(s.dataset.wmap)}`)}`;
      f.title = name;
      f.loading = 'lazy';
      f.allow = 'geolocation';
      f.style.cssText = `width:100%;height:${Math.min(2000, Number(s.dataset.hoehe) || 420)}px;border:0`;
      addEventListener('message', (e) => { if (e.source === f.contentWindow && e.origin === home.origin && e.data === 'wmap-karte') f.contentWindow.postMessage({ wmapKarte: s.textContent }, home.origin); });
      s.after(f);
    }
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', run); else run();
})();
