// npm run github-release: builds the GitHub version of the app (the one that updates itself) on this computer, signed
// with the key in keystore.properties, and publishes it as a GitHub Release with its SHA-256, which the app's updater
// checks. The same result as Actions → Android APK, without putting the key on GitHub. Needs: the GitHub CLI (gh),
// signed in (gh auth login), and the commit pushed. Skip the tests with: npm run github-release -- --skip-tests
import { copyFileSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { root, pkg, run, WIN, ensureJava, versionCode } from './lib.mjs';

const out = cmd => execFileSync(cmd[0], cmd.slice(1), { cwd: root, encoding: 'utf8', shell: WIN }).trim();
const stop = msg => { console.error(`\n✗ ${msg}\n`); process.exit(1); };
const android = join(root, 'android');

// before anything slow: what would stop the release at the end
try { out(['gh', 'auth', 'status']); } catch { stop('The GitHub CLI isn\'t signed in (or isn\'t installed). Install it from cli.github.com, run: gh auth login, and try again.'); }
if (!existsSync(join(root, 'keystore.properties'))) stop('No keystore.properties: the signing key is made by npm run release the first time. It must be the key the phone\'s app was signed with.');
if (!existsSync(android)) stop('No android/ folder yet. Run first: npm run android:init');
if (out(['git', 'status', '--porcelain', '--untracked-files=no'])) stop('There are uncommitted changes. Commit and push first, so the release matches a commit on GitHub.');
run('git', ['fetch', '-q', 'origin']);
const head = out(['git', 'rev-parse', 'HEAD']);
try { out(['git', 'merge-base', '--is-ancestor', head, 'origin/main']); } catch { stop('This commit isn\'t on GitHub yet. Push first: git push'); }
ensureJava();

if (!process.argv.includes('--skip-tests')) {
  console.log('Checking before building…');
  run(process.execPath, [join(root, 'scripts/test.mjs')]);
  run(process.execPath, [join(root, 'scripts/check-translations.mjs'), '--strict']);
}

// the build number: above the last GitHub release, and 100000 above the computer's builds (npm run release raises
// those by one each time), so this build always installs over whatever the phone has
const tags = out(['gh', 'release', 'list', '--limit', '100', '--json', 'tagName', '--jq', '.[].tagName']).split('\n');
const codes = tags.map(t => +(/-b(\d+)$/.exec(t)?.[1] || 0));
const code = Math.max(Math.max(0, ...codes) + 1, versionCode(pkg) + 100000), version = pkg.version, tag = `v${version}-b${code}`;
const last = tags.find(t => /-b\d+$/.test(t));
console.log(`\nBuilding ${tag}…`);

const gradlew = WIN ? 'gradlew.bat' : './gradlew';
let apk;
try {
  // the GitHub build: with the updater and its install permission (scripts/native-setup.mjs reads these)
  process.env.ETZBA_CHANNEL = 'github'; process.env.ETZBA_VERSION_CODE = String(code);
  run(process.execPath, [join(root, 'scripts/build-www.mjs')]);
  run(process.execPath, [join(root, 'scripts/native-setup.mjs'), 'android']);
  run(WIN ? 'npx.cmd' : 'npx', ['cap', 'sync', 'android']);
  run(gradlew, ['assembleRelease'], android);
  apk = join(root, `etzba-${version}-${code}.apk`);
  copyFileSync(join(android, 'app/build/outputs/apk/release/app-release.apk'), apk);
} finally {
  // back to the Play setup, so Android Studio and npm run release never pick up the updater by accident
  delete process.env.ETZBA_CHANNEL; delete process.env.ETZBA_VERSION_CODE;
  run(process.execPath, [join(root, 'scripts/native-setup.mjs'), 'android']);
}

const sha = createHash('sha256').update(readFileSync(apk)).digest('hex');
writeFileSync(`${apk}.sha256`, sha + '\n');
let log = '';
try { log = out(['git', 'log', '--no-merges', '--format=- %s', ...(last ? [`${last}..HEAD`] : ['-15'])]); } catch { }
const note = process.argv.find(a => a.startsWith('--notes='))?.slice(8);
const notes = join(root, '.release-notes.md');
writeFileSync(notes, `${note ? note.split('|').map(l => `- ${l.trim()}`).join('\n') : log || '- עדכון'}\n\nSHA-256: ${sha}\n`);
try {
  run('gh', ['release', 'create', tag, apk, `${apk}.sha256`, '--target', head, '--title', `אצבע ${version} (${code})`, '--notes-file', notes, '--latest']);
} finally { rmSync(notes, { force: true }); }
console.log(`\n✓ ${tag} is on GitHub. Phones with the GitHub build will offer it within 6 hours, or now from Settings → עדכונים.`);
console.log(`  To put it on this phone by hand: npm run install-apk -- ${apk}\n`);
