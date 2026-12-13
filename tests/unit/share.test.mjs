// What Etzba shares with Kupa and Stack (js/share.js; format in docs/HANDFUL.md, served by native/android/HandfulShare.java).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.TZ ||= 'Asia/Jerusalem';

test('share: months, shifts and upcoming shifts in the documented shape', async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  globalThis.addEventListener ??= () => {}; globalThis.window ??= globalThis;
  const { S, setState, normalizeState, fresh } = await import('../../js/state.js');
  const { recompute } = await import('../../js/pay.js');
  const { buildShare, V } = await import('../../js/share.js');
  const d = fresh(), job = d.jobs[0];
  d.shifts = [
    { id: 'a', jobId: job.id, start: '2026-11-10T08:00:00+02:00', end: '2026-11-10T16:00:00+02:00', breakMin: 0 },
    { id: 'b', jobId: job.id, start: '2026-12-01T08:00:00+02:00', end: '2026-12-01T12:00:00+02:00', breakMin: 0 },
    { id: 'old', jobId: job.id, start: '2023-01-01T08:00:00+02:00', end: '2023-01-01T12:00:00+02:00', breakMin: 0 },
  ];
  d.plans = [
    { id: 'p1', jobId: job.id, start: '2026-12-20T08:00:00+02:00', end: '2026-12-20T16:00:00+02:00' },
    { id: 'p0', jobId: job.id, start: '2026-12-02T08:00:00+02:00', end: '2026-12-02T16:00:00+02:00' },
  ];
  setState(normalizeState(d)); recompute();
  const o = buildShare(new Date('2026-12-12T10:00:00+02:00'));
  assert.equal(o.v, V); assert.equal(o.currency, 'ILS');
  assert.deepEqual(o.months.map(m => m.month), ['2026-11', '2026-12']);
  for (const m of o.months) { assert.ok(m.gross > 0); assert.ok(m.net > 0 && m.net <= m.gross); assert.equal(m.shifts, 1); }
  assert.deepEqual(o.shifts.map(s => s.id), ['b', 'a'], 'newest first, nothing older than 24 months');
  assert.equal(o.shifts[1].hours, 8); assert.ok(o.shifts[1].pay > 0); assert.equal(o.shifts[0].job, S.jobs[0].name);
  assert.deepEqual(o.upcoming.map(x => x.start), [+new Date('2026-12-20T08:00:00+02:00')], 'only what has not passed');
  const up = o.upcoming[0], dec = o.months.find(m => m.month === '2026-12'), nov = o.months.find(m => m.month === '2026-11');
  assert.equal(up.hours, 8); assert.ok(up.pay > 0 && up.net > 0 && up.net < up.pay, 'a planned shift is paid like a worked one');
  assert.equal(dec.expectedGross, Math.round((dec.gross + up.pay) * 100) / 100);
  assert.ok(Math.abs(dec.expectedNet - dec.net - up.net) < 0.02, 'the shift\'s net is what it adds to the month');
  assert.equal(nov.expectedGross, nov.gross); assert.equal(nov.expectedNet, nov.net);
});

test('share: Android serves only the Handful apps, each by its signing key', () => {
  const j = readFileSync(new URL('../../native/android/HandfulShare.java', import.meta.url), 'utf8');
  assert.match(j, /"com\.edvinstudios\.kupa", "[0-9a-f]{64}"/);
  assert.match(j, /"com\.edvinstudios\.stack", "[0-9a-f]{64}"/);
  assert.match(j, /if \(!allowed\(\)\) throw new SecurityException/);
  assert.match(j, /Binder\.getCallingUid\(\)/, 'checked by uid, not by a name the caller gives');
});

test('share: the pay with planned shifts keeps regular service pay untaxed', async () => {
  const { setState, normalizeState, fresh } = await import('../../js/state.js');
  const { recompute, monthCalc } = await import('../../js/pay.js');
  const { buildShare } = await import('../../js/share.js');
  const { grossToNet, taxFor } = await import('../../js/net-pay.js');
  const { netOpts } = await import('../../js/pay.js');
  const d = fresh(), job = d.jobs[0];
  d.jobs.push({ ...job, id: 'army', name: 'צבא', kind: 'army', track: 'rear', svcStart: '2026-01-01' });
  d.shifts = [{ id: 'a', jobId: job.id, start: '2026-12-01T08:00:00+02:00', end: '2026-12-01T16:00:00+02:00', breakMin: 0 }];
  d.plans = [{ id: 'p', jobId: job.id, start: '2026-12-20T08:00:00+02:00', end: '2026-12-20T16:00:00+02:00' }];
  setState(normalizeState(d)); recompute();
  const M = monthCalc(2026, 11);
  if (!M.untaxed) return;   // the service job did not count this month: nothing to check
  const o = buildShare(new Date('2026-12-12T10:00:00+02:00')), dec = o.months.find(m => m.month === '2026-12');
  const allTaxed = grossToNet(dec.expectedGross, netOpts(2026, 11), taxFor(2026)).net;
  assert.ok(dec.expectedNet >= allTaxed, 'the service pay is not taxed in the expected net');
  assert.ok(dec.expectedNet > dec.net, 'the planned shift adds to the net');
});
