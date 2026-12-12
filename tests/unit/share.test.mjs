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
});

test('share: Android serves only the Handful apps, each by its signing key', () => {
  const j = readFileSync(new URL('../../native/android/HandfulShare.java', import.meta.url), 'utf8');
  assert.match(j, /"com\.edvinstudios\.kupa", "[0-9a-f]{64}"/);
  assert.match(j, /"com\.edvinstudios\.stack", "[0-9a-f]{64}"/);
  assert.match(j, /if \(!allowed\(\)\) throw new SecurityException/);
  assert.match(j, /Binder\.getCallingUid\(\)/, 'checked by uid, not by a name the caller gives');
});
