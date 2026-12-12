// npm run github-secrets: puts the signing key on GitHub as the three secrets .github/workflows/apk.yml needs, so
// Actions → Android APK can build releases. Reads etzba-upload.jks and keystore.properties from this folder and hands
// them to the GitHub CLI (gh) on its input, so they never show in the terminal or in the command line. Run it once
// (again after changing the key). Needs: gh auth login.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { root, WIN } from './lib.mjs';

const stop = msg => { console.error(`\n✗ ${msg}\n`); process.exit(1); };
const props = join(root, 'keystore.properties');
if (!existsSync(props)) stop('No keystore.properties here. Run this in the project folder where npm run release made the key.');
const p = Object.fromEntries(readFileSync(props, 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const jks = join(root, p.storeFile || 'etzba-upload.jks');
if (!existsSync(jks)) stop(`No ${p.storeFile || 'etzba-upload.jks'} here.`);
if (!p.storePassword) stop('keystore.properties has no storePassword.');
if (p.keyAlias && p.keyAlias !== 'etzba') stop(`The key alias is "${p.keyAlias}", but the workflow expects "etzba". Tell me and I'll change the workflow.`);

const set = (name, value) => {
  const r = spawnSync('gh', ['secret', 'set', name, '--repo', 'Ilanox/Etzba'], { cwd: root, input: value, encoding: 'utf8', shell: WIN });
  if (r.status !== 0) stop(`Couldn't set ${name}: ${(r.stderr || r.error?.message || '').trim()}\n  Signed in? gh auth login`);
  console.log(`✓ ${name}`);
};
set('ANDROID_KEYSTORE_B64', readFileSync(jks).toString('base64'));
set('ANDROID_KEYSTORE_PASSWORD', p.storePassword);
set('ANDROID_KEY_PASSWORD', p.keyPassword || p.storePassword);
console.log('\nDone. Actions → Android APK → Run workflow now builds and publishes releases.\n');
