package com.edvinstudios.etzba;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Updates for the build from GitHub Releases (never in the Play build, which Google Play updates): downloads the new
 * APK, checks it against the SHA-256 published with it, and hands it to Android's installer. Android itself refuses
 * an APK signed with another key, so only our own builds can replace the app.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private static final String HOST = "github.com", ASSETS = "githubusercontent.com";

    private File apk() { File d = new File(getContext().getCacheDir(), "updates"); d.mkdirs(); return new File(d, "etzba-update.apk"); }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            r.put("versionName", pi.versionName);
            r.put("versionCode", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
        } catch (Exception ignored) { }
        r.put("canInstall", Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(r);
    }

    /** Downloads { url, sha256 } with "progress" events ({ done, total } in bytes), then checks the hash. */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", ""), want = call.getString("sha256", "").toLowerCase();
        if (!safe(url) || !want.matches("[0-9a-f]{64}")) { call.reject("bad url or hash"); return; }
        new Thread(() -> {
            File out = apk();
            try {
                HttpURLConnection c = open(url);
                long total = c.getContentLengthLong(), done = 0, lastSent = 0;
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                    byte[] buf = new byte[64 * 1024]; int n;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n); md.update(buf, 0, n); done += n;
                        if (done - lastSent > 256 * 1024 || done == total) {
                            lastSent = done;
                            JSObject p = new JSObject(); p.put("done", done); p.put("total", total);
                            notifyListeners("progress", p);
                        }
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equals(want)) { out.delete(); call.reject("hash mismatch"); return; }
                JSObject r = new JSObject(); r.put("bytes", done); call.resolve(r);
            } catch (Exception e) { out.delete(); call.reject("download: " + e.getMessage()); }
        }).start();
    }

    /** Opens Android's installer for the downloaded APK; first the "install unknown apps" setting if it is off. */
    @PluginMethod
    public void install(PluginCall call) {
        JSObject r = new JSObject();
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(s);
            r.put("needsPermission", true); call.resolve(r); return;
        }
        File f = apk();
        if (!f.exists()) { call.reject("nothing downloaded"); return; }
        Uri u = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        r.put("started", true); call.resolve(r);
    }

    /** Only GitHub, only https, also after each redirect (release files are served from githubusercontent.com). */
    private static boolean safe(String url) {
        try {
            URL u = new URL(url); String h = u.getHost();
            return "https".equals(u.getProtocol()) && (h.equals(HOST) || h.endsWith("." + HOST) || h.endsWith("." + ASSETS));
        } catch (Exception e) { return false; }
    }

    private static HttpURLConnection open(String url) throws Exception {
        for (int hop = 0; hop < 5; hop++) {
            if (!safe(url)) throw new Exception("not a GitHub address");
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(30000);
            c.setRequestProperty("Accept", "application/octet-stream");
            int code = c.getResponseCode();
            if (code / 100 == 3) { url = new URL(new URL(url), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
            if (code != 200) throw new Exception("HTTP " + code);
            return c;
        }
        throw new Exception("too many redirects");
    }
}
