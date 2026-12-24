/**
 * Varianten einer Richtung: Fahrten nach Ziel ordnen, bei nur einem Ziel nach dem Weg.
 *
 * variantsOf(deps) → { list: [{ key, label }], keyOf(dep), viaOf(dep) }
 *   deps   Fahrten wie aus lineDepartures; `way` (Halte ab hier mit Ort) nennt nicht jeder Anbieter, ohne zählt nur das Ziel
 *   list   häufigste zuerst, leer bei weniger als zwei Varianten
 *   viaOf  „über Diemarden, Sattenhausen“: die Orte, die nicht jede Fahrt anfährt, die seltensten zuerst gewählt
 */
import { t } from '../core/i18n.js';

const VIA = 3;                    // so viele Orte höchstens hinter „über“

export function variantsOf(deps) {
  const known = new Set(deps.flatMap((x) => (x.way ?? []).map((s) => s.place)).filter(Boolean));
  // Manche Halte tragen als Ort nur die Gemeinde, der Name beginnt aber mit dem Ortsteil
  const placeOf = (s) => [...known].find((p) => s.name.startsWith(`${p} `)) ?? s.place;
  const cache = new Map();
  const placesOf = (x) => {
    if (!cache.has(x)) cache.set(x, [...new Set((x.way ?? []).map(placeOf).filter(Boolean))]);
    return cache.get(x);
  };
  const goalOf = (x) => {
    if (!x.way) return x.to;
    const end = placeOf(x.way.at(-1));
    return end && end !== placeOf(x.way[0]) ? end : x.to;
  };

  // Jeder Weg zählt einmal, egal wie oft er gefahren wird
  const ways = new Map(deps.filter((x) => x.way).map((x) => [placesOf(x).join('|'), placesOf(x)]));
  const count = new Map();
  for (const w of ways.values()) for (const p of w) count.set(p, (count.get(p) ?? 0) + 1);
  const viaOf = (x) => {
    if (!x.way) return '';
    const goal = goalOf(x), some = placesOf(x).slice(1).filter((p) => p !== goal && count.get(p) < ways.size);
    const rare = new Set([...some].sort((a, b) => count.get(a) - count.get(b)).slice(0, VIA));
    return rare.size ? t('lines.via', { places: some.filter((p) => rare.has(p)).join(', ') }) : '';
  };

  const single = new Set(deps.map(goalOf)).size < 2;
  const keyOf = (x) => (single ? viaOf(x) : goalOf(x));
  const found = new Map();
  for (const x of deps) found.set(keyOf(x), (found.get(keyOf(x)) ?? 0) + 1);
  const list = [...found].sort((a, b) => b[1] - a[1]).map(([key]) => ({ key, label: key || t('lines.direct') }));
  return { list: list.length > 1 ? list : [], keyOf, viaOf };
}
