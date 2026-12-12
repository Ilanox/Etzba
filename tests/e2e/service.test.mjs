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
