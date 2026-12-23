/**
 * Sonnenaufgang und -untergang für Ort und Tag, gerechnet auf dem Gerät (Näherung der NOAA, auf etwa eine Minute genau).
 *   sunTimes(date, [lon, lat]) → { rise, set } als Date; null, wenn die Sonne an dem Tag nicht auf- bzw. untergeht
 */
const RAD = Math.PI / 180;
const DAY = 86400000;
/** Mitte der Sonne 0,833° unter dem Horizont: Oberrand am Horizont mit Lichtbrechung */
const HORIZON = -0.833;

export function sunTimes(date, [lon, lat]) {
  // Mittag des Kalendertags am Ort – so gilt der Tag auch weit weg von Greenwich
  const noon = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12) - (lon / 360) * DAY;
  const at = (ms) => {
    const n = ms / DAY - 10957.5;                                   // Tage seit 1.1.2000, 12 Uhr
    const g = (357.529 + 0.98560028 * n) * RAD, q = 280.459 + 0.98564736 * n;
    const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * n) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
    return { dec: Math.asin(Math.sin(e) * Math.sin(l)), eot: (((q - ra) % 360) + 540) % 360 - 180 };   // Zeitgleichung in Grad
  };
  const edge = (sign) => {
    let ms = noon;
    // Zweimal nachrechnen: Deklination und Zeitgleichung zur gefundenen Zeit
    for (let i = 0; i < 3; i += 1) {
      const { dec, eot } = at(ms);
      const c = (Math.sin(HORIZON * RAD) - Math.sin(lat * RAD) * Math.sin(dec)) / (Math.cos(lat * RAD) * Math.cos(dec));
      if (c < -1 || c > 1) return null;
      ms = noon - (eot / 360) * DAY + sign * (Math.acos(c) / RAD / 360) * DAY;
    }
    return new Date(ms);
  };
  return { rise: edge(-1), set: edge(1) };
}
