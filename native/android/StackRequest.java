package com.edvinstudios.etzba;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Stack asks for the widget: when it starts, and when its layout changes the sizes it shows ("WIDE,SMALL") or its colours. */
public class StackRequest extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String sizes = intent.getStringExtra("sizes");
        if (sizes != null && sizes.matches("[A-Z,]{1,60}")) WidgetState.prefs(ctx).edit().putString("stack_sizes", sizes).apply();
        // Stack's colours: a few "#AARRGGBB" values by name (surface, bg, ink, ink3, line)
        String theme = intent.getStringExtra("theme");
        if (theme != null && theme.length() < 600 && theme.matches("[{}\\[\\]\"a-z0-9#:, A-F]*")) WidgetState.prefs(ctx).edit().putString("stack_theme", theme).apply();
        // draws, sends to Stack, and starts the minute redraws when a shift runs
        EtzbaWidget.refresh(ctx);
    }
}
