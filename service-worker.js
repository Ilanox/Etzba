// אצבע — offline cache. Every file the app needs is listed here (a test checks it). The website replaces
// VERSION with the commit on each deploy (.github/workflows/pages.yml), so old caches are cleared by themselves.
const VERSION = 'etzba-dev';
const FILES = ['./', 'index.html', 'css/base.css', 'css/components.css', 'css/home.css', 'css/shift-form.css', 'css/shifts.css', 'css/summary.css', 'css/rights.css', 'css/settings.css', 'css/onboarding.css', 'css/recap.css', 'css/themes.css', 'css/adapt.css', 'fonts/heebo.woff', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'languages/index.js', 'languages/en.js', 'js/app.js', 'js/add-link.js', 'js/build-info.js', 'js/dev-status.js', 'js/device-tests.js', 'js/device-fixtures.js', 'js/views/device-check.js', 'js/views/dashboard.js', 'js/pay-engine.js', 'js/hebrew-calendar.js', 'js/net-pay.js', 'js/svg-icons.js', 'js/file-reader.js', 'js/shift-import.js', 'js/diagnostics.js', 'js/native-bridge.js', 'js/translate.js', 'js/a11y.js', 'js/rules.js', 'js/features.js', 'js/remote-packs.js', 'js/leave.js', 'js/util.js', 'js/report.js', 'js/notifications.js', 'js/widget.js', 'js/share.js', 'js/outside.js', 'js/csv.js', 'js/files.js', 'js/early.js', 'js/problems.js', 'js/switch-language.js', 'js/views/debug.js', 'js/views/dev-tools.js', 'js/views/common.js', 'js/views/data.js', 'js/views/settings.js', 'js/views/job.js', 'js/views/support.js', 'js/views/onboarding.js', 'js/views/rights.js', 'js/views/recap.js', 'js/views/summary.js', 'js/views/month-card.js', 'js/views/update.js', 'js/service.js', 'js/updater.js', 'js/release-info.js', 'js/views/leave-days.js', 'js/views/report-sheet.js', 'js/views/shifts.js', 'js/views/shift-form.js', 'js/views/home.js', 'js/views/celebrate.js', 'js/lang.js', 'js/nav.js', 'js/ui.js', 'js/theme.js', 'js/pay.js', 'js/state.js', 'js/dev-key.js', 'languages/pack-versions.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== 'etzba-share').map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // a file shared from another app (Android share menu): keep it, then open the app to import it
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData(), f = fd.getAll('file').find(x => x && x.size);
        const c = await caches.open('etzba-share');
        if (f) await c.put('shared-file', new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || 'shared.xls'), 'content-type': f.type || 'application/octet-stream' } }));
      } catch (err) {}
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  // network first, so an update is never half old files and half new; the cache is for offline
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok && url.origin === location.origin) { const c = res.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
