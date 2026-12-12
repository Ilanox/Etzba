// What Etzba shares with the other Handful apps (Kupa, Stack): pay per month, upcoming shifts and the shift list.
// Android keeps the last copy and serves it to those apps only (native/android/HandfulShare.java). The running
// shift is not in here: Android works it out when asked, from what the widget already has, so it is never stale.
// The format is in docs/HANDFUL.md. Change it only by adding fields, and raise V when something old must change.
import * as native from './native-bridge.js';
import { S, jobById } from './state.js';
import { PAY, monthCalc, NET } from './pay.js';

export const V = 1;
const MONTHS_BACK = 24, MAX_SHIFTS = 2000, MAX_UPCOMING = 30;
const r2 = x => Math.round((+x || 0) * 100) / 100;
const ym = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;

/** The shared data now, as a plain object. */
export function buildShare(now = new Date()) {
  const months = [];
  for (let i = MONTHS_BACK - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1), M = monthCalc(d.getFullYear(), d.getMonth());
    if (!M.shifts.length && !M.gross) continue;
    months.push({ month: ym(d.getFullYear(), d.getMonth()), gross: r2(M.gross), net: r2(M.net?.net ?? M.gross), hours: r2(M.hours), shifts: M.shifts.length });
  }
  const from = +new Date(now.getFullYear(), now.getMonth() - MONTHS_BACK + 1, 1), t = +now;
  const shifts = S.shifts
    .filter(s => +new Date(s.start) >= from)
    .sort((a, b) => new Date(b.start) - new Date(a.start))
    .slice(0, MAX_SHIFTS)
    .map(s => { const p = PAY.get(s.id), j = jobById(s.jobId); return { id: s.id, start: +new Date(s.start), end: +new Date(s.end), jobId: j?.id || '', job: j?.name || '', hours: r2(p?.hours), pay: r2(p?.pay) }; });
  const upcoming = S.plans
    .filter(x => +new Date(x.end || x.start) > t)
    .sort((a, b) => new Date(a.start) - new Date(b.start))
    .slice(0, MAX_UPCOMING)
    .map(x => { const j = jobById(x.jobId); return { start: +new Date(x.start), end: x.end ? +new Date(x.end) : 0, jobId: j?.id || '', job: j?.name || '' }; });
  return { v: V, updated: t, currency: 'ILS', net: NET(), months, upcoming, shifts };
}

let last = '';
/** Sends the shared data to Android when it changed. */
export function syncShare() {
  if (!native.NATIVE) return;
  let json;
  try { const o = buildShare(); json = JSON.stringify({ ...o, updated: 0 }); if (json === last) return; last = json; json = JSON.stringify(o); }
  catch (e) { console.warn('share', e); return; }
  native.appActions.updateShare(json);
}
