// What Etzba shares with the other Handful apps (Kupa, Stack): pay per month, upcoming shifts and the shift list.
// Android keeps the last copy and serves it to those apps only (native/android/HandfulShare.java). The running
// shift is not in here: Android works it out when asked, from what the widget already has, so it is never stale.
// The format is in docs/HANDFUL.md. Change it only by adding fields, and raise V when something old must change.
import * as native from './native-bridge.js';
import { S, jobById, place } from './state.js';
import { PAY, monthCalc, NET, netOpts } from './pay.js';
import { computeAll, weekStart } from './pay-engine.js';
import { grossToNet, taxFor } from './net-pay.js';

export const V = 1;
const MONTHS_BACK = 24, MAX_SHIFTS = 2000, MAX_UPCOMING = 30;
const r2 = x => Math.round((+x || 0) * 100) / 100;
const ym = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;

/** The shared data now, as a plain object. */
/** What each planned shift will pay (gross), worked out like a real shift, with the week's other shifts for overtime. */
function planPay(plans) {
  const out = new Map(), timed = plans.filter(p => p.end);
  if (!timed.length) return out;
  const from = +weekStart(Math.min(...timed.map(p => +new Date(p.start))));
  const res = computeAll([...S.shifts.filter(s => +new Date(s.start) >= from), ...timed.map(p => ({ ...p, id: 'plan:' + p.id }))], jobById, place());
  for (const p of timed) { const r = res.get('plan:' + p.id); if (r) out.set(p.id, r); }
  return out;
}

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
  const ahead = S.plans
    .filter(x => +new Date(x.end || x.start) > t)
    .sort((a, b) => new Date(a.start) - new Date(b.start))
    .slice(0, MAX_UPCOMING);
  const pp = planPay(ahead);
  // each month with planned shifts: what its pay comes to with them, and each shift's share of the net that adds
  const byMonth = new Map();
  for (const x of ahead) {
    const d = new Date(x.start), k = ym(d.getFullYear(), d.getMonth());
    let g = byMonth.get(k); if (!g) byMonth.set(k, g = { y: d.getFullYear(), m: d.getMonth(), plans: [], gross: 0 });
    g.plans.push(x); g.gross += pp.get(x.id)?.pay || 0;
  }
  const shareOf = new Map();
  for (const [k, g] of byMonth) {
    const M = monthCalc(g.y, g.m), now0 = M.net?.net ?? M.gross;
    const expGross = M.gross + g.gross, expNet = g.gross ? grossToNet(expGross, netOpts(g.y, g.m), taxFor(g.y)).net : now0;
    let row = months.find(r => r.month === k);
    if (!row) { row = { month: k, gross: 0, net: 0, hours: 0, shifts: 0 }; months.push(row); }
    row.expectedGross = r2(expGross); row.expectedNet = r2(expNet);
    for (const x of g.plans) shareOf.set(x.id, g.gross ? (expNet - now0) * (pp.get(x.id)?.pay || 0) / g.gross : 0);
  }
  for (const r of months) if (r.expectedGross == null) { r.expectedGross = r.gross; r.expectedNet = r.net; }
  months.sort((a, b) => (a.month < b.month ? -1 : 1));
  const upcoming = ahead.map(x => {
    const j = jobById(x.jobId), p = pp.get(x.id);
    return { start: +new Date(x.start), end: x.end ? +new Date(x.end) : 0, jobId: j?.id || '', job: j?.name || '', hours: r2(p?.hours), pay: r2(p?.pay), net: r2(shareOf.get(x.id)) };
  });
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
