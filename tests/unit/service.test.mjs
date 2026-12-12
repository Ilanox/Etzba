// Military service: regular service paid monthly by track (not taxed), reserve duty paid by the day.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.addEventListener ??= () => {};
const S = await import('../../js/service.js');
const { shiftPay, defaultJob } = await import('../../js/pay-engine.js');
const { BUILT_IN } = await import('../../js/rules.js');
import { readFileSync } from 'node:fs';

const army = { kind: 'army', track: 'combat', svcStart: '2025-03-10', svcEnd: '2027-11-09', monthly: 0 };

test('regular service: the month\'s pay by days served, the track\'s estimate unless one is typed', () => {
  assert.equal(S.armyMonth(army, 2026, 11), 2901, 'a whole month');
  assert.equal(S.armyMonth(army, 2025, 2), Math.round(2901 * 22 / 31 * 100) / 100, 'enlisted on the 10th: 22 of 31 days');
  assert.equal(S.armyMonth(army, 2025, 1), 0, 'before enlistment');
  assert.equal(S.armyMonth(army, 2027, 11), 0, 'after release');
  assert.equal(S.armyMonth({ ...army, monthly: 3100 }, 2026, 11), 3100, 'the amount typed in wins');
  assert.equal(S.armyMonth({ ...army, track: 'rear' }, 2026, 11), 1462.67);
  assert.equal(S.armyMonth({ ...army, svcStart: '' }, 2026, 11), 0);
});

test('regular service: month of service, months left, and the money waiting after release', () => {
  const now = new Date(2026, 11, 12);
  assert.equal(S.serviceMonth(army, now), 22);
  assert.deepEqual(S.serviceProgress(army, now), { done: 21, total: 32, daysLeft: 332 });
  const R = S.releaseMoney(army, now);
  assert.equal(R.months, 21);
  assert.equal(Math.round(R.deposit), Math.round(21 * 1000.08)); assert.equal(Math.round(R.grant), Math.round(21 * 687.61));
  assert.equal(S.releaseMoney({ ...army, track: 'elite' }, now).total, R.total, 'elite counts as combat');
  assert.equal(S.serviceProgress(army, new Date(2028, 0, 1)).done, 31, 'stops at release');
});

test('reserve duty: paid by the calendar day, the minimum unless set, no overtime or Shabbat', () => {
  const job = { ...defaultJob('מילואים'), kind: 'reserve' };
  const p = shiftPay({ start: '2026-03-06T08:00:00', end: '2026-03-08T08:00:00', breakMin: 0 }, job, { city: 'תל אביב', candleMin: 20, havdalahMin: 40 });
  assert.equal(p.days, 3); assert.equal(p.pay, 3 * 328.76); assert.equal(p.otHours, 0); assert.equal(p.restHours, 0, 'Shabbat is not 150% here');
  assert.equal(shiftPay({ start: '2026-03-06T08:00:00', end: '2026-03-06T20:00:00' }, { ...job, daily: 500 }, { city: 'תל אביב' }).pay, 500);
  const Y = S.reserveYear({ id: 'r', kind: 'reserve' }, [
    { jobId: 'r', start: '2026-01-01T08:00', end: '2026-02-05T08:00' },   // 36 days
    { jobId: 'r', start: '2026-02-05T10:00', end: '2026-02-05T18:00' },   // the same day again: not counted twice
    { jobId: 'x', start: '2026-03-01T08:00', end: '2026-03-02T08:00' },
  ], 2026);
  assert.equal(Y.days, 36); assert.equal(Y.extraDays, 5); assert.equal(Math.round(Y.extra * 100), Math.round(5 * 133.33 * 100)); assert.equal(Y.toExtra, 0);
});

test('the figures are in the rules file and the built-in copy alike', () => {
  const file = JSON.parse(readFileSync(new URL('../../data/rules.json', import.meta.url)));
  assert.deepEqual(file.service, BUILT_IN.service);
});
