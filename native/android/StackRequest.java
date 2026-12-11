package com.edvinstudios.etzba;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Stack asks for the widget: when it starts, and when its layout changes the sizes it shows ("WIDE,SMALL"). */
public class StackRequest extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String sizes = intent.getStringExtra("sizes");
        if (sizes != null && sizes.matches("[A-Z,]{1,60}")) WidgetState.prefs(ctx).edit().putString("stack_sizes", sizes).apply();
        // draws, sends to Stack, and starts the minute redraws when a shift runs
        EtzbaWidget.refresh(ctx);
    }
}
