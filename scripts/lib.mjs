// Shared by the scripts: paths, the app version, running commands, and where the Android SDK is.
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The project folder. */
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const fromRoot = (...parts) => join(root, ...parts);
export const readJSON = file => JSON.parse(readFileSync(fromRoot(file), 'utf8'));
export const pkg = readJSON('package.json');
export const WIN = process.platform === 'win32';

/**
 * The Android build number (versionCode). Google Play needs it higher on every upload, even when the version
 * people see (1.0.0) stays the same. `npm run release` raises it and keeps it in package.json (androidBuild).
 * Before that it came from the version alone: 1.0.0 → 1000000; new numbers always stay above that.
 */
export const fromVersion = v => { const [a, b, c] = v.split('.').map(Number); return a * 1000000 + b * 1000 + c; };
export const versionCode = p => Math.max(p.androidBuild || 0, fromVersion(p.version));

/** True when the file is run directly (node scripts/x.mjs), not imported. */
export const isMain = url => !!process.argv[1] && fileURLToPath(url) === process.argv[1];

/** Runs a command in the terminal and stops everything if it fails. */
export function run(cmd, args, cwd = root) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: WIN });
  if (r.status !== 0) { console.error(`\n✗ ${cmd} ${args.join(' ')} failed`); process.exit(r.status || 1); }
}

/** Where the Android SDK may be: the environment first, then where Android Studio puts it on each system. */
export const sdkDirs = () => [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), 'Android/Sdk'), join(homedir(), 'Library/Android/sdk'),
  join(homedir(), 'AppData/Local/Android/Sdk'), '/opt/android-sdk'].filter(Boolean);
export const androidSdk = () => sdkDirs().find(d => existsSync(d));

/** Writes the commit and time into a copy of js/build-info.js (the dashboard compares it with the website). */
export function stampBuild(file, commit = git('rev-parse', '--short=7', 'HEAD') || 'unknown') {
  const s = readFileSync(file, 'utf8').replace(/export default \{[^}]*\};/, `export default { commit: '${commit}', built: '${new Date().toISOString()}' };`);
  writeFileSync(file, s);
}
const git = (...args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim(); } catch { return ''; } };

/** Finds Java 17 to 24 for the Android build (Gradle 8 can't run newer), and stops with how to install it if there is none. */
const javaMajor = home => {
  try { const m = /JAVA_VERSION="(\d+)/.exec(readFileSync(join(home, 'release'), 'utf8')); return m ? +m[1] : 0; } catch { return 0; }
};
const ok = home => { const v = javaMajor(home); return v >= 17 && v <= 24; };
export function ensureJava() {
  if (!process.env.JAVA_HOME || !ok(process.env.JAVA_HOME)) {
    const jvm = d => { try { return readdirSync(d).map(x => join(d, x)); } catch { return []; } };
    const candidates = [
      ...['/usr/lib/jvm', '/Library/Java/JavaVirtualMachines', 'C:/Program Files/Java', 'C:/Program Files/Eclipse Adoptium']
        .flatMap(jvm).flatMap(d => [d, join(d, 'Contents/Home')]),
      '/opt/android-studio/jbr', '/usr/local/android-studio/jbr', join(homedir(), 'android-studio/jbr'),
      '/Applications/Android Studio.app/Contents/jbr/Contents/Home', 'C:/Program Files/Android/Android Studio/jbr',
    ].filter(d => existsSync(join(d, 'release')) && ok(d)).sort((x, y) => (javaMajor(x) === 21 ? -1 : 0) - (javaMajor(y) === 21 ? -1 : 0));
    if (candidates.length) { process.env.JAVA_HOME = candidates[0]; console.log(`Using Java ${javaMajor(candidates[0])}: ${candidates[0]}`); }
    else {
      console.error('\n✗ Need Java 21 for the Android build (Android Studio bundles Java 25, which Gradle 8 can\'t run).');
      console.error('  Arch:    sudo pacman -S jdk21-openjdk');
      console.error('  Ubuntu:  sudo apt install openjdk-21-jdk');
      console.error('  Windows/Mac: install "Temurin 21" from adoptium.net\n  Then run the command again.\n');
      process.exit(1);
    }
  }
}
