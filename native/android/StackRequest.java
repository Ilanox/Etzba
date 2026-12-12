package com.edvinstudios.etzba;

import android.content.Context;

/**
 * Stack asks for the widget: when it starts, and when its layout changes the sizes it shows ("WIDE,SMALL") or its colours.
 * It asks through HandfulShare (stack_request), which lets only the real Stack in.
 */
final class StackRequest {
    private StackRequest() { }

    static void handle(Context ctx, String sizes, String theme) {
        if (sizes != null && sizes.matches("[A-Z,]{1,60}")) WidgetState.prefs(ctx).edit().putString("stack_sizes", sizes).apply();
        // Stack's colours: a few "#AARRGGBB" values by name (surface, bg, ink, ink3, line)
        if (theme != null && theme.length() < 600 && theme.matches("[{}\\[\\]\"a-z0-9#:, A-F]*")) WidgetState.prefs(ctx).edit().putString("stack_theme", theme).apply();
        // draws, tells Stack, and starts the minute redraws when a shift runs
        EtzbaWidget.refresh(ctx);
    }
}
