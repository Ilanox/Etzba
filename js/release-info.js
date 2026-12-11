// Reads a GitHub release for the updater (js/updater.js). No imports, so the tests can run it directly.

/** The release's build number, from a tag like v1.0.0-b10012. */
export const codeOfTag = tag => +(/-b(\d+)$/.exec(tag || '')?.[1] || 0);

/** What we need from GitHub's answer: { tag, version, code, notes, url, sha256 } or null. */
export function readRelease(r) {
  if (!r || r.draft || r.prerelease) return null;
  const code = codeOfTag(r.tag_name), apk = (r.assets || []).find(a => /\.apk$/.test(a.name));
  const sha256 = /SHA-256:\s*([0-9a-f]{64})/i.exec(r.body || '')?.[1]?.toLowerCase();
  if (!code || !apk || !sha256) return null;
  const notes = (r.body || '').split('\n').map(l => l.trim()).filter(l => l && !/^SHA-256:/i.test(l)).map(l => l.replace(/^[-*]\s*/, ''));
  return { tag: r.tag_name, version: (/^v([^-]+)/.exec(r.tag_name) || [])[1] || '', code, notes, url: apk.browser_download_url, size: apk.size, sha256 };
}
