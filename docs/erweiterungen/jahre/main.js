/** Beispiel für einen eigenen Reiter in „Meine Touren“. Zum Abwandeln gedacht. */
const km = (m) => `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 0 })} km`;
const text = (s) => Object.assign(document.createElement('span'), { textContent: s }).innerHTML;

export async function tab(wmap, main) {
  async function paint() {
    const years = new Map();
    for (const x of await wmap.getTours()) {
      const y = new Date(x.start).getFullYear();
      if (!years.has(y)) years.set(y, []);
      years.get(y).push(x);
    }
    main.innerHTML = [...years].sort((a, b) => b[0] - a[0]).map(([y, list]) => {
      const longest = list.reduce((a, b) => (b.length > a.length ? b : a));
      return `<section class="card">
        <h2>${y}</h2>
        <p>${list.length} Touren, ${km(list.reduce((n, x) => n + x.length, 0))}</p>
        <p class="muted">Längste: ${text(longest.name)}, ${km(longest.length)}</p>
        <button data-id="${text(longest.id)}">Ansehen</button>
      </section>`;
    }).join('') || '<p class="muted">Noch keine Touren aufgezeichnet.</p>';
  }
  main.addEventListener('click', (e) => { if (e.target.dataset.id) wmap.openTour(e.target.dataset.id); });
  wmap.onToursChanged(paint);
  await paint();
}
