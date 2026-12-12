package com.edvinstudios.etzba;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriMatcher;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Build;
import android.os.Process;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;

/**
 * Etzba's data for the other Handful apps: pay per month, the running shift, upcoming shifts and the shift list.
 * Only the apps in TRUSTED may read it, and only when signed with the key written next to them, so another app
 * that takes the same package name gets nothing. The format is in docs/HANDFUL.md.
 *
 * content://com.edvinstudios.etzba.handful/months | live | upcoming | shifts | meta
 * Stack also calls stack_request (the sizes and colours it shows the widget in) and stack_feed (the widget itself).
 */
public class HandfulShare extends ContentProvider {
    static final String AUTHORITY = "com.edvinstudios.etzba.handful";
    static final Uri BASE = Uri.parse("content://" + AUTHORITY);
    /** Sent to each trusted app (and only to it) when the data changes. */
    static final String CHANGED = "com.edvinstudios.etzba.HANDFUL_CHANGED";
    private static final String FILE = "handful-share.json";

    /** Package → SHA-256 of its signing certificate (lowercase hex). */
    static final String[][] TRUSTED = {
        { "com.edvinstudios.kupa", "cb37a8132b1b725370f8c1745bf5eea440941ed24cfb2f9a770436397d7509b2" },
        { "com.edvinstudios.stack", "1fa00bdbe413f4f2dff15c55262960ffa0745e0d41761be4eece39337604feaf" },
    };

    private static final int MONTHS = 1, LIVE = 2, UPCOMING = 3, SHIFTS = 4, META = 5;
    private static final UriMatcher PATHS = new UriMatcher(UriMatcher.NO_MATCH);
    static {
        PATHS.addURI(AUTHORITY, "months", MONTHS);
        PATHS.addURI(AUTHORITY, "live", LIVE);
        PATHS.addURI(AUTHORITY, "upcoming", UPCOMING);
        PATHS.addURI(AUTHORITY, "shifts", SHIFTS);
        PATHS.addURI(AUTHORITY, "meta", META);
    }

    @Override
    public boolean onCreate() { return true; }

    /** Saves what the app sent (js/share.js) and tells the trusted apps. */
    static void write(Context ctx, String json) throws Exception {
        new JSONObject(json);   // only valid JSON is kept
        File dir = ctx.getFilesDir(), tmp = new File(dir, FILE + ".tmp"), out = new File(dir, FILE);
        try (FileOutputStream f = new FileOutputStream(tmp)) { f.write(json.getBytes(StandardCharsets.UTF_8)); f.getFD().sync(); }
        if (!tmp.renameTo(out)) throw new Exception("rename failed");
        changed(ctx);
    }

    /** Tells observers and each trusted app that is installed. Also called when the running shift starts or ends. */
    static void changed(Context ctx) {
        try { ctx.getContentResolver().notifyChange(BASE, null); } catch (Exception ignored) { }
        for (String[] t : TRUSTED) {
            if (!signedBy(ctx, t[0], t[1])) continue;
            try { ctx.sendBroadcast(new Intent(CHANGED).setPackage(t[0]).addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES)); } catch (Exception ignored) { }
        }
    }

    private static JSONObject read(Context ctx) {
        try (FileInputStream in = new FileInputStream(new File(ctx.getFilesDir(), FILE))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new JSONObject(out.toString("UTF-8"));
        } catch (Exception e) { return new JSONObject(); }
    }

    /** True when the package is installed and signed with that certificate. */
    static boolean signedBy(Context ctx, String pkg, String sha256) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
        try { return ctx.getPackageManager().hasSigningCertificate(pkg, hex(sha256), PackageManager.CERT_INPUT_SHA256); }
        catch (Exception e) { return false; }
    }

    /** Etzba itself (the on-device tests) or a trusted app, checked by the caller's uid, not by what it says it is. */
    private boolean allowed() { return caller(null); }

    /** Whether the caller is the trusted app pkg (any trusted app when null), or Etzba itself. */
    private boolean caller(String pkg) {
        Context ctx = getContext(); if (ctx == null) return false;
        int uid = Binder.getCallingUid();
        if (uid == Process.myUid()) return true;
        String[] pkgs = ctx.getPackageManager().getPackagesForUid(uid);
        if (pkgs == null) return false;
        for (String p : pkgs) for (String[] t : TRUSTED) if (t[0].equals(p) && (pkg == null || pkg.equals(p)) && signedBy(ctx, p, t[1])) return true;
        return false;
    }

    /** Stack's two calls. The widget classes are only in builds with the widget, so they are reached by name. */
    @Override
    public Bundle call(String method, String arg, Bundle extras) {
        if (!"stack_request".equals(method) && !"stack_feed".equals(method)) return null;
        if (!caller("com.edvinstudios.stack")) throw new SecurityException("only Stack");
        Context ctx = getContext();
        try {
            String pkg = HandfulShare.class.getPackage().getName();
            if ("stack_request".equals(method)) {
                Class.forName(pkg + ".StackRequest").getDeclaredMethod("handle", Context.class, String.class, String.class)
                    .invoke(null, ctx, extras != null ? extras.getString("sizes") : null, extras != null ? extras.getString("theme") : null);
                return new Bundle();
            }
            return (Bundle) Class.forName(pkg + ".StackLink").getDeclaredMethod("feed", Context.class).invoke(null, ctx);
        } catch (ClassNotFoundException e) {
            return null;   // a build without the widget
        } catch (Exception e) {
            android.util.Log.w("Etzba", "stack " + method + " failed", e);
            return null;
        }
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        if (!allowed()) throw new SecurityException("Etzba shares its data only with Handful apps");
        Context ctx = getContext();
        JSONObject d = read(ctx);
        MatrixCursor c;
        switch (PATHS.match(uri)) {
            case MONTHS: {
                c = new MatrixCursor(new String[] { "month", "gross", "net", "hours", "shifts", "expected_gross", "expected_net" });
                JSONArray a = arr(d, "months");
                for (int i = 0; i < a.length(); i++) {
                    JSONObject m = a.optJSONObject(i); if (m == null) continue;
                    double g = m.optDouble("gross", 0), n = m.optDouble("net", 0);
                    c.addRow(new Object[] { m.optString("month"), g, n, m.optDouble("hours", 0), m.optInt("shifts", 0), m.optDouble("expectedGross", g), m.optDouble("expectedNet", n) });
                }
                break;
            }
            case LIVE: {
                c = new MatrixCursor(new String[] { "active", "start", "job", "rate", "hours", "earned" });
                SharedPreferences p = ctx.getSharedPreferences(AppActionsPlugin.PREFS, Context.MODE_PRIVATE);
                long now = System.currentTimeMillis(), start = p.getLong("start", 0L);
                boolean on = p.getBoolean("active", false) && start > 0 && start <= now;
                double earned = 0;
                if (on) {
                    try {
                        JSONArray segs = new JSONArray(p.getString("segs", "[]"));
                        for (int i = 0; i < segs.length(); i++) {
                            JSONArray s = segs.getJSONArray(i);
                            long from = s.getLong(0), to = i + 1 < segs.length() ? segs.getJSONArray(i + 1).getLong(0) : Long.MAX_VALUE, b = Math.min(to, now);
                            if (b > from) earned += (b - from) / 3.6e6 * s.getDouble(1);
                        }
                    } catch (Exception ignored) { }
                }
                c.addRow(new Object[] { on ? 1 : 0, on ? start : 0L, on ? p.getString("job", "") : "",
                    on ? Double.longBitsToDouble(p.getLong("rate", 0L)) : 0.0, on ? (now - start) / 3.6e6 : 0.0, Math.round(earned * 100) / 100.0 });
                break;
            }
            case UPCOMING: {
                c = new MatrixCursor(new String[] { "start", "end", "job_id", "job", "hours", "pay", "net" });
                JSONArray a = arr(d, "upcoming"); long now = System.currentTimeMillis();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject x = a.optJSONObject(i); if (x == null) continue;
                    long end = x.optLong("end", 0L), start = x.optLong("start", 0L);
                    if ((end > 0 ? end : start) <= now) continue;   // passed since the app last saved
                    c.addRow(new Object[] { start, end, x.optString("jobId"), x.optString("job"), x.optDouble("hours", 0), x.optDouble("pay", 0), x.optDouble("net", 0) });
                }
                break;
            }
            case SHIFTS: {
                c = new MatrixCursor(new String[] { "id", "start", "end", "job_id", "job", "hours", "pay" });
                JSONArray a = arr(d, "shifts");
                for (int i = 0; i < a.length(); i++) {
                    JSONObject x = a.optJSONObject(i); if (x == null) continue;
                    c.addRow(new Object[] { x.optString("id"), x.optLong("start", 0L), x.optLong("end", 0L), x.optString("jobId"), x.optString("job"), x.optDouble("hours", 0), x.optDouble("pay", 0) });
                }
                break;
            }
            case META: {
                c = new MatrixCursor(new String[] { "version", "updated", "currency", "net" });
                c.addRow(new Object[] { d.optInt("v", 0), d.optLong("updated", 0L), d.optString("currency", "ILS"), d.optBoolean("net", true) ? 1 : 0 });
                break;
            }
            default:
                throw new IllegalArgumentException("unknown path: " + uri.getPath());
        }
        if (ctx != null) c.setNotificationUri(ctx.getContentResolver(), BASE);
        return c;
    }

    private static JSONArray arr(JSONObject d, String k) { JSONArray a = d.optJSONArray(k); return a != null ? a : new JSONArray(); }

    private static byte[] hex(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16);
        return b;
    }

    @Override public String getType(Uri uri) { return "vnd.android.cursor.dir/vnd.etzba." + uri.getLastPathSegment(); }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException("read only"); }
    @Override public int delete(Uri uri, String selection, String[] selectionArgs) { throw new UnsupportedOperationException("read only"); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { throw new UnsupportedOperationException("read only"); }
}
