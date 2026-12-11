// End-to-end. The GitHub build's updater, with a pretend Android bridge and a pretend GitHub: finds a newer release,
// downloads it with the published hash, asks Android for install permission once, then installs. The Play build
// (no Updater plugin) shows none of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, open, wait } from './helpers.mjs';

setup();
const HASH = 'ab'.repeat(32);
const release = code => ({ tag_name: `v1.0.0-b${code}`, draft: false, prerelease: false, body: `- תיקון בווידג׳ט\n- עוד משהו\n\nSHA-256: ${HASH}`,
  assets: [{ name: `etzba-1.0.0-${code}.apk`, size: 8e6, browser_download_url: `https://github.com/Ilanox/Etzba/releases/download/v1.0.0-b${code}/etzba-1.0.0-${code}.apk` }] });

async function app(code) {
  const r = await open({ native: true, plugins: ['AppActions', 'LocalNotifications', 'App', 'Updater'] });
  await r.ctx.route('https://api.github.com/repos/Ilanox/Etzba/releases/latest', route => route.fulfill({ json: release(code) }));
  await r.page.evaluate(() => { window.__answers = { 'Updater.info': { versionCode: 10003, versionName: '1.0.0' } }; });
  await r.page.click('[data-v=set]'); await wait(r.page);
  return r;
}

test('a newer release: notes, download with the published hash, the permission step, then the installer', async () => {
  const { page, ctx, errors } = await app(10005);
  await page.click('#s-update'); await wait(page, 600);
  assert.match(await page.locator('#sheet').innerText(), /גרסה חדשה של אצבע[\s\S]*10005[\s\S]*תיקון בווידג׳ט/);
  assert.doesNotMatch(await page.locator('#sheet').innerText(), /SHA-256/);
  await page.evaluate(() => { window.__answers['Updater.install'] = { needsPermission: true }; });
  await page.click('#up-go'); await wait(page, 500);
  const calls = await page.evaluate(() => __calls.filter(c => c.n === 'Updater').map(c => [c.m, c.a]));
  const dl = calls.find(c => c[0] === 'download');
  assert.equal(dl[1].sha256, 'ab'.repeat(32)); assert.match(dl[1].url, /^https:\/\/github\.com\/Ilanox\/Etzba\/releases\/download\//);
  assert.match(await page.locator('#up-msg').innerText(), /אישור/);
  await page.evaluate(() => { window.__answers['Updater.install'] = { started: true }; });
  await page.click('#up-go'); await wait(page, 400);
  const after = await page.evaluate(() => __calls.filter(c => c.n === 'Updater').map(c => c.m));
  assert.equal(after.filter(m => m === 'download').length, 1, 'not downloaded twice');
  assert.equal(after.filter(m => m === 'install').length, 2);
  assert.deepEqual(errors, []); await ctx.close();
});

test('no newer release: "you have the latest"; the Play build has no update row at all', async () => {
  const { page, ctx, errors } = await app(10003);
  await page.click('#s-update'); await wait(page, 600);
  assert.match(await page.locator('#toast').innerText(), /הגרסה האחרונה/);
  await ctx.close();
  const play = await open({ native: true });
  await play.page.click('[data-v=set]'); await wait(play.page);
  assert.equal(await play.page.locator('#s-update').count(), 0);
  assert.deepEqual(errors, []); await play.ctx.close();
});
