// End-to-end. Military service as a job: regular service (monthly, not taxed) and reserve duty (by the day).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, open, wait } from './helpers.mjs';

setup();

test('regular service: set up from the job sheet, shown on home, paid in the month without tax', async () => {
  const { page, ctx, errors, state } = await open();
  await page.click('[data-v=set]'); await wait(page);
  await page.locator('[data-job]').first().click(); await wait(page, 500);
  await page.click('#j-kind [data-kind=army]'); await wait(page, 200);
  assert.equal(await page.locator('#j-work').isVisible(), false, 'no hourly settings');
  assert.equal(await page.inputValue('[data-k=name]'), 'שירות סדיר');
  await page.click('#j-track [data-t=combat]');
  const y = new Date().getFullYear();
  await page.fill('[data-k=svcStart]', `${y - 1}-03-10`); await page.fill('[data-k=svcEnd]', `${y + 1}-11-09`);
  await page.click('#j-save'); await wait(page, 600);
  const j = (await state()).jobs[0];
  assert.deepEqual([j.kind, j.track, j.svcStart], ['army', 'combat', `${y - 1}-03-10`]);
  await page.click('[data-v=home]'); await wait(page, 400);
  const card = await page.locator('#svcCard').innerText();
  assert.match(card, /2,901 בחודש/); assert.match(card, /מחכה לך אחרי השחרור/); assert.match(card, /עד השחרור/);
  await page.click('[data-v=sum]'); await wait(page, 1800);   // the big number counts up
  const sum = await page.locator('#v-sum').innerText();
  assert.match(sum, /דמי קיום/); assert.match(sum, /לא חייבים במס/);
  assert.match(await page.locator('.hero .big').innerText(), /2,901/, 'net equals gross: no tax on service pay');
  assert.deepEqual(errors, []); await ctx.close();
});

test('reserve duty: days logged like shifts, paid by the day, counted toward the yearly extra', async () => {
  const { page, ctx, errors } = await open();
  const y = new Date().getFullYear();
  await page.evaluate(y => {
    const st = JSON.parse(localStorage.getItem('etzba.v1'));
    Object.assign(st.jobs[0], { kind: 'reserve', name: 'מילואים', daily: 0 });
    st.shifts.push({ id: 'r1', jobId: st.jobs[0].id, start: `${y}-01-05T08:00:00`, end: `${y}-01-07T08:00:00`, breakMin: 0, bonus: 0, note: '', rest: 'auto' });
    localStorage.setItem('etzba.v1', JSON.stringify(st));
  }, y);
  await page.reload(); await wait(page, 800);
  const card = await page.locator('#svcCard').innerText();
  assert.match(card, new RegExp(`מילואים ${y}`)); assert.match(card, /3 ימים · ₪986/); assert.match(card, /עד התוספת ליום[\s\S]*29 ימים/);
  assert.deepEqual(errors, []); await ctx.close();
});

test('regular service has no clock: home hides it when that is the only job, and other jobs\' pickers leave it out', async () => {
  const { page, ctx, errors } = await open();
  const y = new Date().getFullYear();
  await page.evaluate(y => {
    const st = JSON.parse(localStorage.getItem('etzba.v1'));
    Object.assign(st.jobs[0], { kind: 'army', name: 'שירות סדיר', track: 'rear', svcStart: `${y - 1}-08-01`, svcEnd: `${y + 1}-04-01` });
    localStorage.setItem('etzba.v1', JSON.stringify(st));
  }, y);
  await page.reload(); await wait(page, 800);
  assert.equal(await page.locator('#punch').isVisible(), false, 'no clock');
  assert.match(await page.locator('#svcCard').innerText(), /1,462\.67 בחודש/);
  await page.click('[data-v=shifts]'); await wait(page); await page.click('#fab'); await wait(page, 400);
  assert.equal(await page.locator('#f-save').count(), 0, 'no shift form');
  // add an ordinary job: the clock comes back, for that job only
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('etzba.v1'));
    st.jobs.push({ ...st.jobs[0], id: 'w2', kind: 'work', name: 'קפה', rate: 40, rateOk: true });
    localStorage.setItem('etzba.v1', JSON.stringify(st));
  });
  await page.reload(); await wait(page, 800);
  assert.equal(await page.locator('#punch').isVisible(), true);
  assert.equal(await page.locator('#jobChips').count(), 0, 'one job with a clock: no chooser');
  await page.click('#punchBtn'); await wait(page, 400);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('etzba.v1')));
  assert.equal(st.active.jobId, 'w2', 'the clock started on the ordinary job');
  assert.deepEqual(errors, []); await ctx.close();
});
