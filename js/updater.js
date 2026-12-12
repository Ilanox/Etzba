// Updates for the app built on GitHub (Actions → Android APK): looks for a newer release, and downloads and installs it
// through the native Updater plugin, which exists only in that build. The Play build has no plugin, so none of this runs.
import * as dbg from './diagnostics.js';
import { usePlugin } from './native-bridge.js';
import { readRelease } from './release-info.js';
export { readRelease, codeOfTag } from './release-info.js';

const API = 'https://api.github.com/repos/Ilanox/Etzba/releases/latest';
const SEEN = 'etzba.updateCheck', SKIP = 'etzba.updateSkip', EVERY = 6 * 3.6e6;
const U = fn => usePlugin('Updater', fn);
export const canUpdate = () => !!window.Capacitor?.isPluginAvailable?.('Updater');

/** A newer release than this install, or null. Asks GitHub at most every 6 hours unless forced. */
export async function findUpdate({ force = false } = {}) {
  if (!canUpdate()) return null;
  const last = +localStorage.getItem(SEEN) || 0;
  if (!force && Date.now() - last < EVERY) return null;
  try {
    const [info, res] = await Promise.all([U(u => u.info()), fetch(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })]);
    if (!res.ok) throw new Error('GitHub ' + res.status);
    localStorage.setItem(SEEN, String(Date.now()));
    const rel = readRelease(await res.json());
    return rel && rel.code > +info.versionCode ? rel : null;
  } catch (e) { dbg.log('warn', 'update check: ' + (e?.message || e)); if (force) throw e; return null; }
}

export const skipped = rel => localStorage.getItem(SKIP) === rel.tag;
export const skip = rel => localStorage.setItem(SKIP, rel.tag);

/** Downloads (onProgress(0..1)), checks the hash, opens the installer. 'permission' if Android needs it allowed first. */
export async function install(rel, onProgress = () => {}) {
  const h = await U(u => u.addListener('progress', p => onProgress(p.total > 0 ? p.done / p.total : 0)));
  try { await U(u => u.download({ url: rel.url, sha256: rel.sha256 })); }
  finally { h?.remove?.(); }
  const r = await U(u => u.install());
  return r?.needsPermission ? 'permission' : 'started';
}

/** After allowing installs in Android's settings and coming back: the file is already here, just install. */
export async function installDownloaded() {
  const r = await U(u => u.install());
  return r?.needsPermission ? 'permission' : 'started';
}
