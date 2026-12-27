/**
 * Cloud verbinden (Seite „Sicherung & Synchronisation“):
 *
 *   connectCloud(bisher)   Anbieter, Adresse, Nutzername, Passwort, Ordner → geprüfter Zugang (data/cloud.js) oder null.
 *                          Der Ordner wird angelegt, wenn es ihn noch nicht gibt. `bisher`: Zugang zum Ändern
 *
 * Der Dialog bleibt offen, bis der Zugang geht – ein Fehler steht darin, Eingetipptes bleibt stehen.
 */
import { ask } from './dialogs.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { CLOUDS, CloudError, browse, checkCloud, cloudLabel, createFolder, makeCloud } from '../data/cloud.js';

const DEFAULT_FOLDER = 'WMap';
const PLAIN = 'autocomplete="off" autocapitalize="off" spellcheck="false"';

export function connectCloud(before = null) {
  const was = before ?? { type: 'nextcloud', server: '', user: '', path: DEFAULT_FOLDER };
  const field = (name, label, input) => `<label class="cloud-field" data-field="${name}"><span>${label}</span>${input}</label>`;
  const read = (dlg) => Object.fromEntries([...dlg.querySelectorAll('[data-field] [name]')].map((el) => [el.name, el.value]));
  /** Aus den Eingaben; ein leeres Passwort beim Ändern heißt: das alte */
  const cloudIn = (dlg) => {
    const v = read(dlg);
    if (!v.password && before?.type === v.type) v.password = before.password;
    if (CLOUDS[v.type].needs.some((k) => !String(v[k] ?? '').trim())) throw new Error(t('sync.cloud.fill_in'));
    return makeCloud(v);
  };
  const problem = (dlg, err) => {
    const p = dlg.querySelector('.cloud-problem');
    p.hidden = !err;
    p.textContent = err?.message ?? '';
  };
  /** Während geprüft wird, ist der Dialog gesperrt */
  const busy = async (dlg, fn) => {
    const button = dlg.querySelector('.confirm-actions .primary'), label = button.innerHTML;
    const all = [button, dlg.querySelector('[data-pick]')];
    for (const b of all) b.disabled = true;
    button.textContent = t('sync.cloud.checking');
    problem(dlg, null);
    try { return await fn(); } catch (err) { problem(dlg, err); return null; } finally {
      for (const b of all) b.disabled = false;
      button.innerHTML = label;
    }
  };
  const connect = (dlg, done) => busy(dlg, async () => {
    const cloud = await checkCloud(cloudIn(dlg));
    // Nie die ganze Cloud: ohne Ordner erst einen aussuchen
    const path = cloud.path || await pickFolder(cloud);
    if (!path) return;
    dlg.querySelector('[name=path]').value = path;
    await createFolder(cloud, path);
    done({ ...cloud, path });
  });

  return ask({
    icon: 'cloud', title: t('sync.cloud.title'), className: 'cloud-connect',
    html: `<div class="cloud-form">
      ${field('type', t('sync.cloud.provider'), `<select name="type">${Object.keys(CLOUDS).map((k) => `<option value="${k}" ${k === was.type ? 'selected' : ''}>${esc(cloudLabel(k))}</option>`).join('')}</select>`)}
      ${field('server', t('sync.cloud.server'), `<input type="text" inputmode="url" name="server" value="${esc(was.server ?? '')}" placeholder="cloud.example.org" ${PLAIN}>`)}
      ${field('user', t('sync.cloud.user'), `<input type="text" name="user" value="${esc(was.user ?? '')}" ${PLAIN}>`)}
      ${field('password', t('sync.cloud.password'), `<span class="cloud-with"><input type="password" name="password" ${before?.password ? 'placeholder="••••••••"' : ''} ${PLAIN}>
        <button type="button" class="button" data-eye aria-pressed="false" title="${t('sync.cloud.show_password')}" aria-label="${t('sync.cloud.show_password')}"><span class="msr">visibility</span></button></span>`)}
      <p class="cloud-hint" data-only="nextcloud">${t('sync.cloud.app_password')}</p>
      ${field('path', t('sync.cloud.folder'), `<span class="cloud-with"><input type="text" name="path" value="${esc(was.path ?? '')}" ${PLAIN}>
        <button type="button" class="button" data-pick title="${t('sync.cloud.pick.title')}" aria-label="${t('sync.cloud.pick.title')}"><span class="msr">folder_open</span></button></span>`)}
      <p class="cloud-problem" role="alert" hidden></p>
      <p class="cloud-hint"><span class="msr">lock</span> <span>${t('sync.cloud.privacy')}</span></p>
    </div>`,
    buttons: [{ value: 'no', label: t('common.cancel'), run: (dlg, done) => done(null) }, { value: 'yes', label: t('sync.cloud.connect'), primary: true, run: connect }],
    setup(dlg, done) {
      const type = dlg.querySelector('[name=type]');
      const show = () => {
        for (const el of dlg.querySelectorAll('[data-field]')) el.hidden = !['type', 'path', ...CLOUDS[type.value].needs].includes(el.dataset.field);
        for (const el of dlg.querySelectorAll('[data-only]')) el.hidden = el.dataset.only !== type.value;
      };
      type.addEventListener('change', () => { show(); problem(dlg, null); });
      show();
      dlg.querySelector('[data-eye]').addEventListener('click', (e) => {
        const input = dlg.querySelector('[name=password]'), on = input.type === 'password';
        input.type = on ? 'text' : 'password';
        e.currentTarget.setAttribute('aria-pressed', on);
        e.currentTarget.querySelector('.msr').textContent = on ? 'visibility_off' : 'visibility';
      });
      dlg.querySelector('[data-pick]').addEventListener('click', () => busy(dlg, async () => {
        const path = await pickFolder(await checkCloud(cloudIn(dlg)));
        if (path) dlg.querySelector('[name=path]').value = path;
      }));
      dlg.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.target.matches('input')) return;
        e.preventDefault();
        if (!dlg.querySelector('.confirm-actions .primary').disabled) connect(dlg, done);
      });
    },
  });
}

/** Ordner in der Cloud aussuchen oder anlegen → Pfad von ganz oben oder null */
export function pickFolder(cloud) {
  let path = '';
  return ask({
    icon: 'folder_open', title: t('sync.cloud.pick.title'), className: 'cloud-pick',
    html: `<nav class="cloud-path"></nav>
      <div class="cloud-entries"></div>
      <button type="button" class="button cloud-new" data-new><span class="msr">create_new_folder</span> ${t('sync.cloud.pick.create')}</button>`,
    buttons: [{ value: 'no', label: t('common.back'), run: (dlg, done) => done(null) }, { value: 'yes', label: t('sync.cloud.pick.take'), primary: true, run: (dlg, done) => done(path) }],
    setup(dlg) {
      const list = dlg.querySelector('.cloud-entries');
      const take = dlg.querySelector('.confirm-actions .primary');
      const show = async (to) => {
        path = to;
        const parts = to.split('/').filter(Boolean);
        dlg.querySelector('.cloud-path').innerHTML = [['', cloud.name], ...parts.map((name, i) => [parts.slice(0, i + 1).join('/'), name])]
          .map(([p, name], i) => `<button type="button" data-open="${esc(p)}" ${i === parts.length ? 'aria-current="page"' : ''}>${esc(name)}</button>`).join('<span class="msr" aria-hidden="true">chevron_right</span>');
        // Ganz oben geht nicht: sonst räumte WMap in der ganzen Cloud auf
        take.disabled = true;
        list.innerHTML = `<p>${t('sync.cloud.pick.loading')}</p>`;
        try {
          const names = await browse(cloud, to);
          if (path !== to) return;   // schon weitergetippt
          list.innerHTML = names.map((name) => `<button type="button" data-open="${esc([to, name].filter(Boolean).join('/'))}"><span class="msr">folder</span><span>${esc(name)}</span><span class="msr">chevron_right</span></button>`).join('')
            || `<p>${t('sync.cloud.pick.empty')}</p>`;
          take.disabled = !to;
        } catch (err) { if (path === to) list.innerHTML = `<p class="cloud-problem">${esc(err.message)}</p>`; }
      };
      dlg.addEventListener('click', async (e) => {
        const el = e.target.closest('[data-open], [data-new]');
        if (!el) return;
        if (el.dataset.open !== undefined) { show(el.dataset.open); return; }
        const at = path;
        const name = await ask({
          icon: 'create_new_folder', title: t('sync.cloud.pick.create'),
          html: `<input type="text" name="name" value="${DEFAULT_FOLDER}" maxlength="80" aria-label="${t('sync.cloud.pick.create')}" ${PLAIN}>`,
          buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('sync.cloud.pick.create_button'), primary: true }],
          read: (d) => ({ name: d.querySelector('[name=name]').value.replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+/, '').trim() }),
        });
        if (!name?.name) return;
        const to = [at, name.name].filter(Boolean).join('/');
        try { await createFolder(cloud, to); show(to); } catch (err) {
          list.innerHTML = `<p class="cloud-problem">${esc(err instanceof CloudError ? err.message : String(err))}</p>`;
        }
      });
      show('');
    },
  });
}
