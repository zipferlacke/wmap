/**
 * Tour für alle auf WMap teilen (Entdecken → Von anderen) – sofort sichtbar.
 *   publishTour(tour, coords, { ascent })  → Kennung auf dem Server oder null (abgebrochen, fehlgeschlagen)
 */
import { ask, toast } from '../ui/dialogs.js';
import { bbox, cumulative, simplifyTo } from '../core/geo.js';
import { shapeOf } from '../data/store.js';
import { ensureLogin } from '../services/konto.js';
import { api } from '../services/api.js';
import { t } from '../core/i18n.js';

/** Grober Verlauf für die Liste und die Übersichtskarte; den ganzen holt erst, wer die Tour öffnet */
const OUTLINE_POINTS = 300;

export async function publishTour(tour, coords, { ascent = 0 } = {}) {
  const v = await ask({
    icon: 'public', title: t('tour.publish.title'), text: t('tour.publish.text'),
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('tour.more.publish'), primary: true }],
  });
  if (v !== 'yes' || !await ensureLogin(t('tour.publish.login_reason'))) return null;
  try {
    const r = await api(['tours', 'save'], {
      id: tour.serverId ?? undefined, name: tour.name, description: tour.description ?? '', profile: tour.profile,
      shape: shapeOf(coords), outline: shapeOf(simplifyTo(coords, OUTLINE_POINTS)), length: tour.stats?.length ?? cumulative(coords).at(-1), ascent, bbox: bbox(coords), publish: true,
    });
    toast(t('tour.publish.done'));
    return r.id;
  } catch (err) { toast(err.message); return null; }
}
