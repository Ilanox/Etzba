package com.edvinstudios.etzba;

import android.content.Context;
import android.content.Intent;

/**
 * Hands the widget to Stack (com.edvinstudios.stack), the app that puts several widgets into one, so its Etzba tile
 * is this very widget: the same dial (a tap still clocks in or out), timer, amount and colours.
 * Stack says which sizes it shows (StackRequest); they are sent every time the widget is drawn.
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
            Intent i = new Intent(FEED).setPackage(STACK).addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES).putExtra("source", "etzba");
            // only the sizes Stack shows: each one carries its own pictures, and a broadcast has room for a few
            for (String n : WidgetState.prefs(ctx).getString("stack_sizes", "WIDE").split(",")) {
                try {
                    WidgetViews.Size z = WidgetViews.Size.valueOf(n.trim());
                    i.putExtra("views_" + z.name(), WidgetViews.build(ctx, s, z));
                } catch (IllegalArgumentException ignored) { }
            }
            ctx.sendBroadcast(i);
        } catch (Exception e) {
            android.util.Log.w("Etzba", "stack send failed", e);
        }
    }
}
