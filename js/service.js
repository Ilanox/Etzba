// Military service as a "job": regular service (a fixed monthly payment by track, not taxed) and reserve duty (paid by
// the day). Figures from rules().service (data/rules.json); people can type their own amount instead of the estimate.
import { rules, BUILT_IN } from './rules.js';
import { reserveDays } from './pay-engine.js';
export { reserveDays };

export const TRACKS = { elite: 'לוחם/ת חוד', combat: 'לוחם/ת', support: 'תומך/ת לחימה', rear: 'עורף' };
const R = () => rules().service || BUILT_IN.service;
const day = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const ymd = d => new Date(d + 'T00:00');

export const isArmy = job => job?.kind === 'army';
export const isReserve = job => job?.kind === 'reserve';
export const isWork = job => !isArmy(job) && !isReserve(job);

/** The monthly payment in regular service: the amount typed in, or the estimate for the track. */
export const monthlyOf = job => +job.monthly || R().monthly[job.track] || R().monthly.combat;
/** The estimate alone, for hints. */
export const monthlyEstimate = track => R().monthly[track] || R().monthly.combat;
/** Reserve pay for one day: the amount typed in, or the minimum. */
export const dailyOf = job => +job.daily || R().reserve.minDaily;
export const reserveRules = () => R().reserve;

/** Regular-service pay for month m of year y: the monthly amount times the share of the month inside the service. */
export function armyMonth(job, y, m) {
  if (!job.svcStart) return 0;
  const first = new Date(y, m, 1), last = new Date(y, m + 1, 0), days = last.getDate();
  const a = Math.max(+first, +ymd(job.svcStart)), b = Math.min(+last, job.svcEnd ? +ymd(job.svcEnd) : +last);
  if (b < a) return 0;
  const served = Math.round((b - a) / 864e5) + 1;
  return Math.round(monthlyOf(job) * Math.min(1, served / days) * 100) / 100;
}

/** Which month of service a date falls in (1 = the month of enlistment, counted from the enlistment day). */
export function serviceMonth(job, at = new Date()) {
  if (!job.svcStart) return 0;
  const s = ymd(job.svcStart), d = day(at);
  if (d < s) return 0;
  let n = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth();
  if (d.getDate() < s.getDate()) n--;
  return n + 1;
}

/** Whole months served so far (up to the release date), and months left. */
export function serviceProgress(job, at = new Date()) {
  const done = Math.max(0, serviceMonth(job, job.svcEnd && day(at) > ymd(job.svcEnd) ? ymd(job.svcEnd) : at) - 1);
  const total = job.svcEnd ? serviceMonth(job, ymd(job.svcEnd)) : 0;
  const daysLeft = job.svcEnd ? Math.max(0, Math.round((+ymd(job.svcEnd) - +day(at)) / 864e5)) : null;
  return { done, total, daysLeft };
}

/** The money waiting after release for the months served so far: personal deposit and release grant. */
export function releaseMoney(job, at = new Date()) {
  const k = job.track === 'elite' ? 'combat' : (job.track || 'combat'), r = R(), { done } = serviceProgress(job, at);
  const deposit = done * (r.deposit[k] || 0), grant = done * (r.grant[k] || 0);
  return { months: done, deposit, grant, total: deposit + grant };
}

/** A year of reserve duty: days, pay, and the extra National Insurance pays for days 32 to 60 (in May of the next year). */
export function reserveYear(job, shifts, y) {
  const seen = new Set();
  for (const s of shifts) {
    if (s.jobId !== job.id) continue;
    const n = reserveDays(s), d0 = day(s.start);
    for (let i = 0; i < n; i++) { const d = new Date(d0); d.setDate(d.getDate() + i); if (d.getFullYear() === y) seen.add(+d); }
  }
  const days = seen.size, r = R().reserve;
  const extraDays = Math.max(0, Math.min(days, r.extraTo) - (r.extraFrom - 1));
  return { days, pay: days * dailyOf(job), extraDays, extra: extraDays * r.extraDaily, toExtra: Math.max(0, r.extraFrom - days) };
}

/** How a job's pay reads in one line: "₪40 לשעה", "₪2,901 בחודש" or "₪328.76 ליום". */
export function payLabel(job) {
  const ils = x => `₪${(+x).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  return isArmy(job) ? `${ils(monthlyOf(job))} בחודש` : isReserve(job) ? `${ils(dailyOf(job))} ליום` : `${ils(job.rate)} לשעה`;
}
