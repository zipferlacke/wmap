/**
 * Mitgelieferte Kartenebenen: Wege (Waymarked Trails) und Bahnstrecken.
 *
 * Aktiviert werden sie unter „Erweiterungen“ (pages/plugins.js); erst dann stehen sie im Ebenen-Menü
 * (ui/layer-menu.js), wo man sie an- und ausschaltet. Beides steht in localStorage „wmap.layers“:
 * `added` sind die aktivierten, `state[Schlüssel]` sagt, ob die Ebene gerade auf der Karte liegt.
 */
import { local } from './store.js';

const KEY = 'wmap.layers';
export const BUILTIN = ['hiking', 'cycling', 'mtb', 'slopes', 'rails'];

/** Gespeicherte Wahl; Stände bis 3.3.0 ohne `added` behalten, was eingeschaltet war */
export function readLayers() {
  const state = local.get(KEY, {});
  // „Wandern & Rad“ war bis 3.3.0 ein eigener Schalter: Wanderwege und Relief
  if (state.focus) Object.assign(state, { hiking: true, relief: true });
  delete state.focus;
  // Sperrungen und Baustellen gehören seit 3.4.0 fest zur Karte (app/roads-layer.js)
  delete state.roads;
  state.added = Array.isArray(state.added) ? state.added.filter((k) => BUILTIN.includes(k)) : BUILTIN.filter((k) => state[k]);
  state.recent = Array.isArray(state.recent) ? state.recent : [];
  return state;
}

export const saveLayers = (state) => local.set(KEY, state);

/** Aktivieren legt die Ebene ins Menü und auf die Karte, deaktivieren nimmt sie aus beidem */
export function setBuiltin(key, on) {
  const state = readLayers();
  state.added = BUILTIN.filter((k) => (k === key ? on : state.added.includes(k)));
  state[key] = on;
  saveLayers(state);
}
