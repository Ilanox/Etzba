# Etzba's data for the Handful apps

Kupa and Stack can read Etzba's data on the phone: pay per month, the running shift, upcoming shifts and the shift list. Nothing leaves the phone.

## Who may read it

Only the apps in `HandfulShare.TRUSTED` (`native/android/HandfulShare.java`), each checked by its signing certificate (SHA-256). Any other app gets a `SecurityException`.

| App | Package | Signing certificate (SHA-256) |
|---|---|---|
| Kupa | `com.edvinstudios.kupa` | `cb37a8132b1b725370f8c1745bf5eea440941ed24cfb2f9a770436397d7509b2` |
| Stack | `com.edvinstudios.stack` | `1fa00bdbe413f4f2dff15c55262960ffa0745e0d41761be4eece39337604feaf` |

If an app's signing key ever changes, update its line, or Etzba stops answering it. A new app gets a line of its own.

## Reading it

Authority `com.edvinstudios.etzba.handful`. The reading app needs this in its manifest:

```xml
<queries>
    <package android:name="com.edvinstudios.etzba" />
    <provider android:authorities="com.edvinstudios.etzba.handful" />
</queries>
```

| URI | One row per | Columns |
|---|---|---|
| `content://com.edvinstudios.etzba.handful/months` | month with shifts or planned shifts, last 24 months and the months ahead, oldest first | `month` (yyyy-mm), `gross`, `net`, `hours`, `shifts`, `expected_gross`, `expected_net` (with the planned shifts added) |
| `…/live` | always one row | `active` (1/0), `start` (ms), `job`, `rate` (₪ an hour), `hours`, `earned` (₪ so far) |
| `…/upcoming` | planned shift that hasn't ended, soonest first | `start` (ms), `end` (ms, 0 if none), `job_id`, `job`, `hours`, `pay` (₪ gross), `net` (₪ it adds to the month's net) |
| `…/shifts` | shift in the last 24 months, newest first (up to 2000) | `id`, `start` (ms), `end` (ms), `job_id`, `job`, `hours`, `pay` (₪ gross) |
| `…/meta` | always one row | `version`, `updated` (ms), `currency` (ILS), `net` (1 when the person sees net pay in Etzba) |

`net` is Etzba's estimate (income tax, National Insurance, health tax, pension), the same number the app shows. `live` is worked out when asked, so `earned` is up to the minute. A planned shift is paid out like a real one, with the week's other shifts counted for overtime; one with no end time pays 0.

```kotlin
contentResolver.query(Uri.parse("content://com.edvinstudios.etzba.handful/months"), null, null, null, null)?.use { c ->
    while (c.moveToNext()) {
        val month = c.getString(c.getColumnIndexOrThrow("month"))
        val net = c.getDouble(c.getColumnIndexOrThrow("net"))
    }
}
```

## Knowing when it changed

- Etzba sends `com.edvinstudios.etzba.HANDFUL_CHANGED` to each trusted app (by package) when the data changes and when a shift starts or ends. Register a receiver for it in the manifest.
- Or register a `ContentObserver` on `content://com.edvinstudios.etzba.handful` while the app is open.

## Stack's widget tile

Stack shows Etzba's own widget as its Etzba tile. Both ways go through the provider, so each side knows who it talks to:

- `call("stack_request", null, extras)` with `sizes` ("WIDE,SMALL") and `theme` (Stack's colours as JSON): which sizes and colours Stack shows the widget in.
- `call("stack_feed", null, null)` returns a Bundle with `views_<SIZE>` (a `RemoteViews` per size).

Only Stack may make these calls. Etzba sends `com.edvinstudios.stack.FEED` (with `source=etzba` and nothing else) to Stack, and only to the real Stack, when the widget changes, and Stack fetches it with `stack_feed`. Before, Stack asked with a broadcast any app could send, and Etzba sent the widget itself in the broadcast.

## Changing the format

Only add columns and paths. When something existing has to change, raise `V` in `js/share.js` and keep the old columns until Kupa and Stack have moved on.
