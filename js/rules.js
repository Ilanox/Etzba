import { setElectionDays, setMinWage, setReserveMin } from './pay-engine.js';
import { setTaxTables } from './net-pay.js';
import * as dbg from './diagnostics.js';

export const RULES_URL = 'https://etzba.co.il/data/rules.json';
const KEY = 'etzba.rules', CHECKED = 'etzba.rules.checked', DAY = 864e5;

// keep in step with data/rules.json
export const BUILT_IN = {
  version: 10,
  minWage: [{ from: '2025-04-01', hourly: 34.32 }, { from: '2026-04-01', hourly: 35.40 }],
  elections: [{ date: '2026-10-27', name: 'בחירות לכנסת' }],
  travelMaxDaily: 22.6,
  early: { recap: '2099-12-31' },
  havraa: { 2025: 418, 2026: 451.5 },
  havraaDays: [5, 6, 6, 7, 7, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 9, 9, 9, 9, 10],
  // military service: monthly pay estimates (Defense Ministry, 2026; rear as actually paid in November 2026), release money per month of service (the Ministry's
  // Department for Discharged Soldiers: deposit Aug 2026, grant Oct 2026), reserve duty by day (National Insurance, 2026)
  service: {
    monthly: { elite: 3568, combat: 2901, support: 2112, rear: 1462.67 },
    deposit: { combat: 1000.08, support: 833.4, rear: 666.72 },
    grant: { combat: 687.61, support: 572.6, rear: 457.58 },
    reserve: { minDaily: 328.76, maxDaily: 1730.33, extraFrom: 32, extraTo: 60, extraDaily: 133.33 },
  },
  tax: {
    2026: {
      brackets: [[7010, .10], [10060, .14], [19000, .20], [25100, .31], [46690, .35], [null, .47]],
      surtaxFrom: 60130, surtaxRate: .03, pointValue: 242, blLow: 7703, blMax: 51910,
      niLow: .0104, niHigh: .07, hLow: .0323, hHigh: .0517, erLow: .0451, erHigh: .076, pensionCreditCap: 9700,
    },
    2027: {
      brackets: [[7010, .10], [10060, .14], [19000, .20], [25100, .31], [46690, .35], [null, .47]],
      surtaxFrom: 60130, surtaxRate: .03, pointValue: 242, blLow: 7703, blMax: 51910,
      niLow: .0104, niHigh: .07, hLow: .0323, hHigh: .0517, erLow: .0451, erHigh: .076, pensionCreditCap: 9700,
    },
  },
};

let current = BUILT_IN;
export const rules = () => current;

export function validate(r) {
  const num = (x, lo, hi) => typeof x === 'number' && isFinite(x) && x >= lo && x <= hi;
  if (!r || typeof r !== 'object' || !Number.isInteger(r.version)) throw new Error('version');
  if (!Array.isArray(r.minWage) || !r.minWage.length || !r.minWage.every(m => /^\d{4}-\d\d-\d\d$/.test(m.from) && num(m.hourly, 20, 200))) throw new Error('minWage');
  if (!Array.isArray(r.elections) || !r.elections.every(e => /^\d{4}-\d\d-\d\d$/.test(e.date))) throw new Error('elections');
  if (!r.tax || typeof r.tax !== 'object' || !Object.keys(r.tax).length) throw new Error('tax');
  for (const [y, t] of Object.entries(r.tax)) {
    if (!/^\d{4}$/.test(y) || !Array.isArray(t.brackets) || t.brackets.length < 3) throw new Error('tax ' + y);
    if (!t.brackets.every(([cap, rate]) => (cap === null || num(cap, 1000, 1e6)) && num(rate, 0, .7))) throw new Error('brackets ' + y);
    for (const k of ['pointValue', 'blLow', 'blMax']) if (!num(t[k], 1, 1e6)) throw new Error(k + ' ' + y);
    for (const k of ['niLow', 'niHigh', 'hLow', 'hHigh', 'erLow', 'erHigh', 'surtaxRate']) if (!num(t[k], 0, .3)) throw new Error(k + ' ' + y);
  }
  if (r.service) {
    const s = r.service, all = o => o && typeof o === 'object' && Object.values(o).every(v => num(v, 1, 20000));
    if (!all(s.monthly) || !all(s.deposit) || !all(s.grant) || !all(s.reserve)) throw new Error('service');
  }
  return r;
}

export function apply(r) {
  current = r;
  // today in Israel's time, not UTC: between midnight and 2–3 at night UTC is still yesterday
  const n = new Date(), today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  const wage = [...r.minWage].sort((a, b) => a.from < b.from ? -1 : 1).filter(m => m.from <= today).pop() || r.minWage[0];
  setMinWage(wage.hourly);
  setElectionDays(r.elections.map(e => e.date));
  setReserveMin((r.service || BUILT_IN.service).reserve.minDaily);
  setTaxTables(Object.fromEntries(Object.entries(r.tax).map(([y, t]) => [y, { ...t, brackets: t.brackets.map(([c, rate]) => [c === null ? Infinity : c, rate]) }])));
}

export function loadRules() {
  let r = BUILT_IN;
  try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && saved.version > r.version) r = validate(saved); } catch {  }
  apply(r);
  return r;
}

export async function checkForUpdates(onChange, { force = false } = {}) {
  try {
    if (!navigator.onLine) return false;
    const last = +(localStorage.getItem(CHECKED) || 0);
    if (!force && Date.now() - last < DAY) return false;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(RULES_URL, { cache: 'no-store', signal: ctl.signal }); clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const r = validate(await res.json());
    try { localStorage.setItem(CHECKED, String(Date.now())); } catch {}
    if (r.version <= current.version) { dbg.log('info', `rules: up to date (v${current.version})`); return false; }
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch {}
    apply(r); dbg.log('info', `rules: updated to v${r.version}`);
    onChange?.(r);
    return true;
  } catch (e) {
    dbg.log('warn', 'rules: check failed: ' + (e?.message || e));
    return false;
  }
}
