/**
 * Mit Tastatur und Maus durch die Karte – vor allem, um sich in 3D umzusehen.
 *
 * Immer (Karte hat den Fokus, kein Eingabefeld):
 *   W / S         vor / zurück (in Blickrichtung)
 *   A / D         nach links / rechts
 *   Q / E         nach links / rechts drehen
 *   R / F         nach oben / unten schauen (Neigung)
 *   Leertaste     höher (herauszoomen)
 *   Shift         tiefer (hineinzoomen)
 *   Esc           zurück zur normalen Ansicht: flach, Norden oben
 *                 (in der Navigation: zurück zum eigenen Standort)
 *
 * Tempo: langsam los, wer die Taste hält, wird schneller (bis zum Sechsfachen
 * nach 2,5 s).
 */

const MOVE_KEYS = new Set(['w', 's', 'a', 'd', 'q', 'e', 'r', 'f', ' ', 'shift']);

/** Tippt man gerade irgendwo, gehört die Taste dem Feld. */
function typing(e) {
  const el = e.target;
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/** Offene Liste, Menü oder Dialog: Esc schließt erst das. */
const somethingOpen = () => !!document.querySelector(
  'dialog[open]:modal, #suggest:not([hidden]), .appnav-menu:not([hidden]), .maplibregl-popup');

const BASE_PX = 3.2;                  // Schritt je Bild am Anfang
const MAX_BOOST = 6;
const RAMP_MS = 2500;

/**
 * @param map
 * @param opts.onManual   die Karte wurde von Hand bewegt (Navigation hört dann auf zu folgen)
 * @param opts.onEscape   Esc ohne offene Liste – liefert true, wenn schon erledigt
 */
export function keyboardControl(map, { onManual, onEscape } = {}) {
  const down = new Set();
  let raf = null;
  let since = 0;

  const frame = (stamp) => {
    if (!down.size) { raf = null; return; }
    since ||= stamp;
    // Langsam los, dann schneller – sanft ansteigend
    const k = Math.min(1, (stamp - since) / RAMP_MS);
    const boost = 1 + (MAX_BOOST - 1) * k * k;
    const v = BASE_PX * boost;
    let dx = 0, dy = 0, dz = 0;
    const fwd = (down.has('w') ? 1 : 0) - (down.has('s') ? 1 : 0);
    if (fwd) dy -= fwd * v * 2;
    if (down.has('a')) dx -= v * 2;
    if (down.has('d')) dx += v * 2;
    if (dx || dy) map.panBy([dx, dy], { duration: 0 });

    const cam = {};
    if (down.has('q')) cam.bearing = map.getBearing() - 0.5 * Math.min(boost, 3);
    if (down.has('e')) cam.bearing = map.getBearing() + 0.5 * Math.min(boost, 3);
    if (down.has('r')) cam.pitch = Math.min(map.getMaxPitch(), map.getPitch() + 0.5);
    if (down.has('f')) cam.pitch = Math.max(0, map.getPitch() - 0.5);
    if (down.has(' ')) dz -= 0.012 * boost;
    if (down.has('shift')) dz += 0.012 * boost;
    if (dz) cam.zoom = Math.min(19.5, Math.max(2, map.getZoom() + dz));
    if (Object.keys(cam).length) map.jumpTo(cam);

    raf = requestAnimationFrame(frame);
  };

  window.addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key === ' ' ? ' ' : e.key.toLowerCase();
    if (k === 'escape') {
      if (somethingOpen()) return;
      if (onEscape?.()) return;
      map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
      return;
    }
    if (!MOVE_KEYS.has(k)) return;
    // Auf einem Knopf löst die Leertaste weiterhin den Knopf aus
    if (k === ' ' && e.target instanceof HTMLElement && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName)) return;
    // Leertaste würde sonst scrollen oder den fokussierten Knopf auslösen
    e.preventDefault();
    if (!down.size) { since = 0; onManual?.(); }
    down.add(k);
    raf ??= requestAnimationFrame(frame);
  });
  window.addEventListener('keyup', (e) => {
    down.delete(e.key === ' ' ? ' ' : e.key.toLowerCase());
  });
  // Fenster verliert den Fokus: nichts soll weiterlaufen
  window.addEventListener('blur', () => down.clear());
}
