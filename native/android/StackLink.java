package com.edvinstudios.etzba;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/**
 * Hands the widget to Stack (com.edvinstudios.stack), the app that puts several widgets into one, so its Etzba tile
 * is this very widget: the same dial (a tap still clocks in or out), timer, amount and colours.
 *
 * Nothing goes out in the open: Etzba only tells Stack that the widget changed (a broadcast with nothing in it), and
 * only when the app on the phone is the real Stack, checked by its signing key. Stack then fetches the widget through
 * HandfulShare (feed), which checks Stack's key again. Stack asks for its sizes and colours the same way (StackRequest).
 */
final class StackLink {
    static final String STACK = "com.edvinstudios.stack";
    private static final String FEED = "com.edvinstudios.stack.FEED";

    private StackLink() { }

    /** True when the real Stack is on the phone. */
    static boolean present(Context ctx) {
        for (String[] t : HandfulShare.TRUSTED) if (STACK.equals(t[0])) return HandfulShare.signedBy(ctx, STACK, t[1]);
        return false;
    }

    /** Tells Stack the widget changed. Stack fetches it with feed(). */
    static void send(Context ctx) {
        if (!present(ctx)) return;
        try {
            ctx.sendBroadcast(new Intent(FEED).setPackage(STACK).addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES).putExtra("source", "etzba"));
        } catch (Exception e) {
            android.util.Log.w("Etzba", "stack ping failed", e);
        }
    }

    /** The widget in each size Stack shows, in Stack's colours: what HandfulShare hands Stack when it asks. */
    static Bundle feed(Context ctx) {
        Bundle out = new Bundle();
        out.putString("source", "etzba");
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
        for (String n : WidgetState.prefs(ctx).getString("stack_sizes", "WIDE").split(",")) {
            try {
                WidgetViews.Size z = WidgetViews.Size.valueOf(n.trim());
                android.widget.RemoteViews v = WidgetViews.build(ctx, s, z);
                // Stack draws the card around the widget, so the widget's own card goes
                if (!look.isEmpty()) {
                    int root = ctx.getResources().getIdentifier("w_root", "id", ctx.getPackageName());
                    v.setInt(root, "setBackgroundColor", 0);
                }
                out.putParcelable("views_" + z.name(), v);
            } catch (IllegalArgumentException ignored) { }
        }
        return out;
    }
}
