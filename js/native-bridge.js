
import * as dbg from './diagnostics.js';

const C = window.Capacitor;
const warn = what => e => dbg.log('warn', `native ${what}: ${e?.message || e}`);
export const NATIVE = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
export const PLATFORM = NATIVE ? C.getPlatform() : 'web';

let core = null;
const loaded = NATIVE
  ? (typeof C.registerPlugin === 'function' ? Promise.resolve() : import('./vendor/capacitor-core.js').then(m => { core = m; }).catch(warn('core')))
  : Promise.resolve();
const plugins = {};
function P(name) {
  if (!NATIVE) return null;
  if (plugins[name]) return plugins[name];
  if (core && core[name] && typeof core[name] === 'object') return (plugins[name] = core[name]);
  const reg = (core && core.registerPlugin) || (typeof window.Capacitor?.registerPlugin === 'function' && window.Capacitor.registerPlugin);
  const p = reg ? reg(name) : window.Capacitor?.Plugins?.[name];
  return p ? (plugins[name] = p) : null;
}
const withP = (name, fn) => loaded.then(() => { const p = P(name); return p ? fn(p) : undefined; });
/**
 * Runs fn(plugin) once the bridge is ready (undefined on the web or when the build doesn't have it). Never hand a
 * plugin itself out of a promise: Capacitor's plugin objects answer every property, "then" too, so awaiting one fails.
 */
export const usePlugin = (name, fn) => withP(name, fn);

export async function saveFile(name, text) {
  await loaded;
  // text is written as UTF-8; bytes (a PDF) as base64
  const bin = text instanceof Uint8Array;
  let data = text;
  if (bin) { let s = ''; for (let i = 0; i < text.length; i += 0x8000) s += String.fromCharCode.apply(null, text.subarray(i, i + 0x8000)); data = btoa(s); }
  const { uri } = await P('Filesystem').writeFile({ path: name, data, directory: 'CACHE', ...(bin ? {} : { encoding: 'utf8' }) });
  try { await P('Share').share({ title: name, files: [uri], dialogTitle: name }); }
  catch (e) { if (!/cancel/i.test(e?.message || '')) throw e; return false; }
  return true;
}

/** The share sheet with a line of text and a link. */
export async function shareText(title, text, url) {
  await loaded;
  try { await P('Share').share({ title, text, url, dialogTitle: title }); return true; }
  catch (e) { if (/cancel/i.test(e?.message || '')) return false; throw e; }
}

/* ---- files in: shared from another app, or opened with אצבע ---- */
const b64ToBuf = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };

export async function onSharedFile(onFile) {
  if (!NATIVE) return;
  await loaded;
  const deliver = (name, b64) => onFile({ name, arrayBuffer: async () => b64ToBuf(b64) });
  if (PLATFORM === 'android') {
    const si = P('ShareIn'); if (!si) return;
    const take = async () => { try { const r = await si.take(); if (r && r.data) deliver(r.name || 'shared.xls', r.data); } catch (e) { warn('share-in')(e); } };
    take();
    si.addListener('shared', take);
  } else {
    const fromUrl = async url => {
      if (!url || !url.startsWith('file:')) return;
      try { const { data } = await P('Filesystem').readFile({ path: url }); deliver(decodeURIComponent(url.split('/').pop()), data); } catch (e) { warn('open file')(e); }
    };
    P('App').addListener('appUrlOpen', e => fromUrl(e.url));
    P('App').getLaunchUrl().then(r => fromUrl(r?.url)).catch(warn('launch url'));
  }
}

/* ---- haptics (iOS has no navigator.vibrate) ---- */
export function haptic(kind = 'light') {
  if (!NATIVE) return false;
  withP('Haptics', h => {
    if (kind === 'success') h.notification({ type: 'SUCCESS' });
    else if (kind === 'warn') h.notification({ type: 'WARNING' });
    else h.impact({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
  }).catch(warn('listeners'));
  return true;
}

export async function onBack(handler) {
  if (PLATFORM !== 'android') return;
  await loaded; if (!P('App')) return;
  P('App').addListener('backButton', () => { if (!handler()) P('App').minimizeApp().catch(() => P('App').exitApp()); });
}

/* ---- system bars and splash ---- */
export function setBars(dark) {
  withP('SystemBars', sb => { sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(warn('bars')); }).catch(warn('bars'));
}
export function ready() { withP('SplashScreen', s => { s.hide({ fadeOutDuration: 150 }).catch(warn('splash')); }).catch(warn('splash')); }

export async function notifyStatus() {
  if (!NATIVE) return { display: 'unsupported', exact: null };
  return withP('LocalNotifications', async n => {
    const { display } = await n.checkPermissions();
    return { display, exact: null };
  }).catch(e => { warn('notify status')(e); return { display: 'error', exact: null }; });
}
export async function notifyAllowed(ask = false) {
  if (!NATIVE) return false;
  return withP('LocalNotifications', async n => {
    let s = await n.checkPermissions();
    if (s.display !== 'granted' && ask) s = await n.requestPermissions();
    return s.display === 'granted';
  }).catch(e => { warn('notify permission')(e); return false; });
}
export function openNotificationSettings() { return withP('AppActions', a => a.openNotificationSettings()).catch(warn('notification settings')); }

export async function scheduleNotifications(items) {
  if (!NATIVE) return 0;
  if (window.Capacitor?.isPluginAvailable?.('Notify')) {
    const list = items.filter(x => +x.at > Date.now() + 5000).slice(0, 30).map((x, i) => ({ id: 100 + i, at: +x.at, title: x.title, body: x.body }));
    const r = await withP('Notify', n => n.schedule({ items: list }));
    return r?.count ?? list.length;
  }
  return withP('LocalNotifications', async n => {
    const { notifications: pend } = await n.getPending();
    const ours = pend.filter(x => x.id >= 100 && x.id < 900);
    if (ours.length) await n.cancel({ notifications: ours.map(x => ({ id: x.id })) });
    const now = Date.now() + 5000;
    const list = items.filter(x => +x.at > now).slice(0, 30).map((x, i) => ({
      id: 100 + i, title: x.title, body: x.body,
      schedule: { at: x.at, allowWhileIdle: true },
      smallIcon: 'ic_stat_etzba', iconColor: '#FF6A3D',
    }));
    if (list.length) await n.schedule({ notifications: list });
    return list.length;
  });
}
export function exitApp() { withP('App', a => { a.exitApp().catch(() => a.minimizeApp()); }).catch(warn('exit')); }
export async function testNotifications(items, gap = 6) {
  if (!NATIVE) return false;
  return (await withP('LocalNotifications', async n => {
    let ok = (await n.checkPermissions()).display === 'granted';
    if (!ok) ok = (await n.requestPermissions()).display === 'granted';
    if (!ok) return false;
    const t0 = Date.now() + 3000;
    if (window.Capacitor?.isPluginAvailable?.('Notify')) {
      await P('Notify').schedule({ items: items.map((x, i) => ({ id: 900 + i, at: t0 + i * gap * 1000, title: x.title, body: x.body })) });
      return true;
    }
    await n.schedule({ notifications: items.map((x, i) => ({ id: 900 + i, title: x.title, body: x.body, schedule: { at: new Date(t0 + i * gap * 1000), allowWhileIdle: true }, smallIcon: 'ic_stat_etzba', iconColor: '#FF6A3D' })) });
    return true;
  }).catch(() => false)) || false;
}
export async function watchEarly(url, items) {
  if (!NATIVE || !window.Capacitor?.isPluginAvailable?.('Notify')) return;
  await withP('Notify', n => n.watchEarly({ url, items })).catch(() => {  });
}
export async function pendingNotifications() {
  if (!NATIVE) return [];
  if (window.Capacitor?.isPluginAvailable?.('Notify'))
    return (await withP('Notify', n => n.pending()).catch(() => null))?.items?.map(x => ({ id: x.id, title: x.title, body: x.body, at: new Date(x.at) })) || [];
  return (await withP('LocalNotifications', async n => (await n.getPending()).notifications.map(x => ({ id: x.id, title: x.title, body: x.body, at: x.schedule?.at })))
    .catch(() => [])) || [];
}

// owned(): { supported: true when a support purchase is found, owned: its ids, error: why Google Play couldn't be reached }
const NOTHING_OWNED = { supported: false, owned: [], error: 'no billing' };
export const billing = {
  available: () => PLATFORM === 'android' && !!window.Capacitor?.isPluginAvailable?.('Billing'),
  products: ids => withP('Billing', b => b.products({ ids })).then(r => r?.products || []),
  buy: id => withP('Billing', b => b.buy({ id })),
  setIcon: name => withP('Billing', b => b.setIcon({ name })),
  owned: () => withP('Billing', b => b.owned()).then(r => r || NOTHING_OWNED, () => NOTHING_OWNED),
  onPaid: cb => withP('Billing', b => { b.addListener('paid', cb); return b.restore(); }).catch(() => {}),
};

const callGeo = (m, arg) => withP('Geo', g => g[m](arg)).catch(e => { throw e; });
export const geo = {
  available: () => PLATFORM === 'android' && !!window.Capacitor?.isPluginAvailable?.('Geo'),
  status: () => callGeo('status').catch(() => ({ location: false, background: false })),
  requestLocation: () => callGeo('requestLocation').catch(() => ({ location: false, background: false })),
  requestBackground: () => callGeo('requestBackground').catch(() => ({ location: false, background: false })),
  current: () => callGeo('current'),
  geocode: address => callGeo('geocode', { address }).then(r => (r && r.results) || []),
  setFences: (fences, texts) => callGeo('setFences', { fences, texts }).catch(() => ({ registered: false })),
  test: (kind, jobId, name) => callGeo('test', { kind, jobId, name }).catch(warn('geo test')),
  setActive: (active, jobId) => callGeo('setActive', { active, jobId: jobId || '' }).catch(warn('geo active')),
};

export const appActions = {
  async onAction(cb) {
    if (PLATFORM !== 'android') return;
    await loaded;
    const a = P('AppActions'); if (!a) return;
    const take = async () => { try { const r = await a.take(); if (r && r.action) cb(r); } catch (e) { warn('app action')(e); } };
    take(); a.addListener('action', take);
  },
  deviceId: () => withP('AppActions', a => a.deviceId()).then(r => r?.id || '').catch(() => ''),
  updateWidget(state) {
    if (PLATFORM !== 'android') return;
    withP('AppActions', a => a.updateWidget(state)).catch(warn('widget'));
  },
  /** What Kupa and Stack may read (js/share.js), as JSON. */
  updateShare(json) {
    if (PLATFORM !== 'android') return;
    withP('AppActions', a => a.updateShare({ json })).catch(warn('share'));
  },
};

const SNAP = 'etzba-data.json';
let snapTimer = null;
export const snapshot = {
  save(json) {
    if (!NATIVE) return;
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => withP('Filesystem', f => f.writeFile({ path: SNAP, data: json, directory: 'DATA', encoding: 'utf8' })).catch(warn('snapshot save')), 1500);
  },
  async load() {
    if (!NATIVE) return null;
    try { const { data } = await withP('Filesystem', f => f.readFile({ path: SNAP, directory: 'DATA', encoding: 'utf8' })); return typeof data === 'string' ? data : null; }
    catch { return null; }
  },
};

/** The installed Android app's version and build number, or null on the web. */
export const appInfo = () => withP('App', a => a.getInfo()).then(r => r || null, () => null);

/** Calls any plugin method directly (the on-device tests). Throws when the plugin or method isn't there. */
export const raw = (name, method, args) => withP(name, p => {
  if (typeof p[method] !== 'function') throw new Error(`${name}.${method} is missing`);
  return p[method](args);
}).then(r => { if (r === undefined && !has(name)) throw new Error(`plugin ${name} is missing`); return r; });
const has = name => !!window.Capacitor?.isPluginAvailable?.(name);
