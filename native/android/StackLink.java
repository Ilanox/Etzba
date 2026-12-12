package com.edvinstudios.etzba;

import android.content.Context;
import android.content.Intent;

/**
 * Hands the widget to Stack (com.edvinstudios.stack), the app that puts several widgets into one, so its Etzba tile
 * is this very widget: the same dial (a tap still clocks in or out), timer, amount and colours.
 * Stack says which sizes it shows and in which colours (StackRequest); they are sent every time the widget is drawn.
 */
final class StackLink {
    static final String STACK = "com.edvinstudios.stack";
    private static final String FEED = "com.edvinstudios.stack.FEED";

    private StackLink() { }

    /** True when Stack is on the phone. */
    static boolean present(Context ctx) {
        try {
            ctx.getPackageManager().getPackageInfo(STACK, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static void send(Context ctx) {
        if (!present(ctx)) return;
        try {
            WidgetState s = new WidgetState(ctx);
            // Stack's colours, so the tile matches the rest of its widget: its card, text and line colours over the app's
            String look = WidgetState.prefs(ctx).getString("stack_theme", "");
            if (!look.isEmpty()) {
                try {
                    org.json.JSONObject t = new org.json.JSONObject(look);
                    for (java.util.Iterator<String> k = t.keys(); k.hasNext(); ) { String key = k.next(); s.theme.put(key, t.optString(key)); }
                    s.style = "classic";
                } catch (org.json.JSONException ignored) { }
            }
            Intent i = new Intent(FEED).setPackage(STACK).addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES).putExtra("source", "etzba");
            // only the sizes Stack shows: each one carries its own pictures, and a broadcast has room for a few
            for (String n : WidgetState.prefs(ctx).getString("stack_sizes", "WIDE").split(",")) {
                try {
                    WidgetViews.Size z = WidgetViews.Size.valueOf(n.trim());
                    android.widget.RemoteViews v = WidgetViews.build(ctx, s, z);
                    // Stack draws the card around the widget, so the widget's own card goes
                    if (!look.isEmpty()) {
                        int root = ctx.getResources().getIdentifier("w_root", "id", ctx.getPackageName());
                        v.setInt(root, "setBackgroundColor", 0);
                    }
                    i.putExtra("views_" + z.name(), v);
                } catch (IllegalArgumentException ignored) { }
            }
            ctx.sendBroadcast(i);
        } catch (Exception e) {
            android.util.Log.w("Etzba", "stack send failed", e);
        }
    }
}
