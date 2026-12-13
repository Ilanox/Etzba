// Pay worked out from the user's data: per shift, per month, per period, and the rules that depend on age.
import { grossToNet, taxFor } from './net-pay.js';
import { setAgeOf, computeAll, shiftPay, holidayPayDays, TIERS, MIN_WAGE_HOURLY, weekStart, jobAt } from './pay-engine.js';
import { balances, dayValue, sickShares, runStarts, havraa, setYoungInYear } from './leave.js';
import { rules } from './rules.js';
import { pad } from './util.js';
import { armyMonth, isArmy } from './service.js';
import { S, jobById, place, MEMO, invalidate, index, inMonth, inWeek } from './state.js';

/** Whether net pay is shown (it can be turned off). */
export const NET = () => S.settings.net !== false;

/* ---- age ---- */
/** Age in whole years on a date, or null when no date of birth is set. */
export function ageAt(when, birth = S.settings.birth) {
  if (!birth) return null;
  const b = new Date(birth + 'T00:00'), d = new Date(when);
  const before = d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate());
  return d.getFullYear() - b.getFullYear() - (before ? 1 : 0);
}
const YOUTH = [[16, .70], [17, .75], [18, .83]];
/** Hourly minimum wage on a date, by age. Youth rates are a share of the monthly minimum over 173 hours. */
export function minWage(when = new Date()) {
  const a = ageAt(when), y = a == null ? null : YOUTH.find(([u]) => a < u);
  return y ? Math.round(MIN_WAGE_HOURLY * 182.03 * y[1] / 173 * 100) / 100 : MIN_WAGE_HOURLY;
}
/** Pension becomes mandatory at 21 for men and 20 for women. */
export const pensionAge = () => +S.settings.sex === 2.75 ? 20 : 21;
/** Call after the date of birth changes, so cached pay is recalculated. */
export const refreshAge = () => setAgeOf(d => ageAt(d));
refreshAge();
setYoungInYear(y => (ageAt(new Date(y, 0, 1)) ?? 99) < 18);

/** What grossToNet needs for a month: credit points, pension, and whether the worker is a minor. */
export function netOpts(y, m) {
  const s = S.settings, b = s.birth;
  const minor = !!b && ageAt(new Date(y, m, 1)) < 18;
  const youthPoint = !!b && [16, 17].includes(y - +b.slice(0, 4)) ? 1 : 0;
  const pension = s.pension && !(b && ageAt(new Date(y, m + 1, 0)) < pensionAge());
  return { points: +s.sex + +s.extraPts + youthPoint, pension, pEmp: +s.pEmp, pEr: +s.pEr, sev: +s.sev, hish: s.hish, minor };
}

/** The next Knesset election day as d.m.yyyy, or ''. */
export function electionDate() {
  // today in Israel's time, not UTC: between midnight and 2–3 at night UTC is still yesterday
  const n = new Date(), today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  const d = rules().elections.map(e => e.date).sort().find(x => x >= today);
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number);
  return `${dd}.${m}.${y}`;
}

/* ---- shifts ---- */
/** Pay of every saved shift, by shift id. Recomputed after every change. */
export let PAY = new Map();
export function recompute() { invalidate(); PAY = computeAll(S.shifts, jobById, place()); }

/** Regular hours already used this week before a shift starts (for the 42-hour week). */
export function weekRegBefore(job, start) {
  const st = +new Date(start);
  let sum = 0;
  for (const s of inWeek(+weekStart(start))) if (s.jobId === job.id && index().t.get(s) < st) sum += PAY.get(s.id)?.regUsed || 0;
  return sum;
}

/** The running shift's pay so far, or null. */
export function livePay() {
  const a = S.active; if (!a) return null;
  const job = jobAt(jobById(a.jobId), a.start);
  const end = new Date(Math.max(Date.now(), +new Date(a.start)));
  return { job, p: shiftPay({ start: a.start, end, breakMin: 0 }, job, place(), weekRegBefore(job, a.start)) };
}

/** Gross, hours and count of shifts starting in [from, to). */
export function sumPeriod(from, to) {
  let g = 0, h = 0, c = 0;
  for (const s of S.shifts) {
    const d = new Date(s.start), p = d >= from && d < to && PAY.get(s.id);
    if (p) { g += p.pay; h += p.hours; c++; }
  }
  return { g, h, c };
}
/** This month against the last one; in the current month, only up to the same day. */
export function monthVsLast(y, m) {
  const now = new Date(), from = new Date(y, m, 1), cur = y === now.getFullYear() && m === now.getMonth();
  const to = cur ? now : new Date(y, m + 1, 1), pFrom = new Date(y, m - 1, 1);
  const pTo = cur ? new Date(Math.min(+from, +pFrom + (now - from))) : from;
  return { a: sumPeriod(from, to), b: sumPeriod(pFrom, pTo), pm: (m + 11) % 12, partial: cur ? now.getDate() : 0 };
}
/** This year against the last one; in the current year, only up to the same point. */
export function yearVsLast(y) {
  const now = new Date(), cur = y === now.getFullYear(), from = new Date(y, 0, 1), to = cur ? now : new Date(y + 1, 0, 1);
  const pFrom = new Date(y - 1, 0, 1), pTo = cur ? new Date(+pFrom + (now - from)) : from;
  return { a: sumPeriod(from, to), b: sumPeriod(pFrom, pTo), partial: cur };
}

/* ---- leave ---- */
/** Base pay of a job's shifts in the 3 months before a date (to value a sick or vacation day). */
export function workedFor(jobId, date) {
  const t = +new Date(date + 'T00:00:00'), from = t - 91 * 864e5, out = [];
  for (const s of S.shifts) {
    const st = +new Date(s.start), p = s.jobId === jobId && st >= from && st < t && PAY.get(s.id);
    if (p) out.push({ start: s.start, base: p.base });
  }
  return out;
}
export function havraaOf(job, today = new Date()) {
  const worked = [];
  for (const s of S.shifts) { const p = s.jobId === job.id && PAY.get(s.id); if (p) worked.push({ start: s.start, hours: p.hours }); }
  return havraa(job, worked, rules(), today);
}
export const leaveOf = (job, today = new Date()) =>
  balances(job, S.shifts.filter(s => s.jobId === job.id), S.absences.filter(a => a.jobId === job.id), today);

/* ---- months ---- */
/** A month's totals, remembered until the data changes. */
export function monthCalc(y, m) {
  const k = y * 12 + m;
  if (!MEMO.has(k)) MEMO.set(k, calcMonth(y, m));
  return MEMO.get(k);
}
/** A month's totals including the shift running now, if it started in that month. */
export function withLive(M) {
  const L = livePay(); if (!L) return M;
  const st = new Date(S.active.start); if (st.getFullYear() !== M.y || st.getMonth() !== M.m) return M;
  const gross = M.gross + L.p.base;
  return { ...M, gross, hours: M.hours + L.p.hours, live: L, net: netOf(gross, M.untaxed || 0, M.y, M.m) };
}

const HE_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const addM = (y, m, n) => { const d = new Date(y, m + n, 1); return [d.getFullYear(), d.getMonth()]; };
/** Which bonuses the accumulated-bonus payment in month m of year y covers: { months: [[y, m], …], label } or null. */
export function poolPeriod(job, y, m) {
  const [ey, em] = addM(y, m, -(+job.bonusLag || 0));   // the period's last month
  if (job.bonusPool === 'month') return { months: [[ey, em]], label: `${HE_MONTHS[em]} ${ey}` };
  if (job.bonusPool === 'quarter' && em % 3 === 2) return { months: [0, 1, 2].map(i => addM(ey, em, i - 2)), label: `רבעון ${em / 3 + 1 | 0} ${ey}` };
  return null;
}
/** The month in which the bonuses of month m are paid, as words ("ינואר 2027"). */
export function poolPayMonth(job, y, m) {
  const end = job.bonusPool === 'quarter' ? addM(y, m, 2 - m % 3) : [y, m], [py, pm] = addM(end[0], end[1], +job.bonusLag || 0);
  return `${HE_MONTHS[pm]} ${py}`;
}

/** Net for a month's gross, with the untaxed part (regular-service pay) added on top of the taxed rest. */
export function netOf(gross, untaxed, y, m) {
  const n = grossToNet(gross - untaxed, netOpts(y, m), taxFor(y));
  return untaxed ? { ...n, gross, net: n.net + untaxed, untaxed } : n;
}

const emptyJob = job => ({ job, pool: 0, poolLabel: '', poolNext: 0, poolNextLabel: '', army: 0, reserve: 0, reserveDays: 0, hours: 0, b: {}, money: {}, travel: 0, travelDays: 0, bonus: 0, tips: 0, tipsOwn: 0, tipsOver: 0, count: 0, holiday: 0, holDays: [], sick: 0, sickDays: 0, vac: 0, vacDays: 0 });

function calcMonth(y, m) {
  const monthEnd = new Date(y, m + 1, 0, 23, 59);
  const per = new Map(), entry = (job0, at = monthEnd) => per.get(job0.id) || per.set(job0.id, emptyJob(jobAt(job0, at))).get(job0.id);
  const shifts = [...inMonth(y, m)];
  let gross = 0, hours = 0;

  // worked shifts
  for (const s of shifts) {
    const p = PAY.get(s.id); if (!p) continue;
    const J = entry(jobById(s.jobId)), pooled = !!jobById(s.jobId).bonusPool;
    J.hours += p.hours; J.travel += p.travel; J.tips += p.tips; J.count++;
    if (pooled) { J.poolNext += p.bonus; gross -= p.bonus; } else J.bonus += p.bonus;
    if (p.travel) J.travelDays++;
    if (p.reserve) { J.reserve += p.base; J.reserveDays += p.days; }
    gross += p.pay; hours += p.hours;
    if (p.tipsInPay) J.tipsOver += p.pay - p.base - p.travel - p.bonus; else J.tipsOwn += p.tips;
    for (const k of TIERS) { J.b[k] = (J.b[k] || 0) + p.b[k]; J.money[k] = (J.money[k] || 0) + p.money[k]; }
  }

  // the accumulated bonus: each shift's bonus is added up over a month or a quarter and paid together, maybe a month later
  for (const job0 of S.jobs) {
    if (!job0.bonusPool) continue;
    const P = poolPeriod(job0, y, m);
    if (P) {
      let sum = 0;
      for (const [py, pm] of P.months) for (const s of inMonth(py, pm)) if (s.jobId === job0.id) sum += PAY.get(s.id)?.bonus || 0;
      if (sum) { const J = entry(job0); J.pool = sum; J.poolLabel = P.label; gross += sum; }
    }
    const J = per.get(job0.id);
    if (J?.poolNext) J.poolNextLabel = poolPayMonth(job0, y, m);
  }

  // regular military service: a monthly payment for the days of the month inside the service, not taxed
  let untaxed = 0;
  for (const job0 of S.jobs) {
    if (!isArmy(job0)) continue;
    const amt = armyMonth(job0, y, m); if (!amt) continue;
    entry(job0).army = amt; gross += amt; untaxed += amt;
  }

  // holiday pay, for jobs that pay it
  for (const job0 of S.jobs) {
    if (job0.kind === 'army' || job0.kind === 'reserve') continue;
    const days = holidayPayDays(y, m, { ...job0, holidayPay: true }).filter(h => jobAt(job0, h.date).holidayPay);
    if (!days.length) continue;
    const J = entry(job0);
    J.holDays = days;
    J.holiday = days.reduce((sum, h) => { const r = jobAt(job0, h.date); return sum + r.holidayPayHours * r.rate; }, 0);
    gross += J.holiday;
  }

  // travel never more than the monthly pass, when one is set
  for (const J of per.values()) {
    const cap = +J.job.travelMonthCap || 0;
    if (cap > 0 && J.travel > cap) { gross -= J.travel - cap; J.travelFull = J.travel; J.travel = cap; }
  }

  // sick and vacation days, paid from an ordinary day's pay
  const absent = S.absences.filter(a => a.date.startsWith(`${y}-${pad(m + 1)}`)), absPay = new Map();
  for (const a of absent) {
    const job0 = S.jobs.find(j => j.id === a.jobId); if (!job0) continue;
    const mine = S.absences.filter(x => x.jobId === a.jobId);
    const share = a.kind === 'sick' ? sickShares(mine)[a.id] ?? 0 : 1;
    const from = runStarts(mine)[a.id] || a.date;
    const v = dayValue(jobAt(job0, from), workedFor(a.jobId, from), from) * share;
    const J = entry(job0);
    if (a.kind === 'sick') { J.sick += v; J.sickDays++; } else { J.vac += v; J.vacDays++; }
    absPay.set(a.id, { pay: v, share });
    gross += v;
  }

  // recuperation pay spread over the year, for jobs that pay it monthly
  for (const J of per.values()) {
    const H = J.job.havraaMode === 'month' && havraaOf(J.job, monthEnd);
    J.havraa = H?.eligible ? H.amount / 12 : 0;
    gross += J.havraa;
  }

  let tipsOwn = 0;
  for (const J of per.values()) {
    J.total = Object.values(J.money).reduce((a, b) => a + b, 0) + J.travel + J.bonus + J.pool + J.holiday + J.tipsOver + J.sick + J.vac + J.havraa + J.army + J.reserve;
    tipsOwn += J.tipsOwn;
  }
  return { y, m, shifts, absent, absPay, perJob: [...per.values()], gross, hours, untaxed, net: netOf(gross, untaxed, y, m), tipsOwn };
}
