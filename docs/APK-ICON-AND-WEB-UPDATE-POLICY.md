# APK branding and website-update policy — 2026-12-23

Branch: `e2ee-rebuild-audit`

## Approved app icon

The user requires the previously supplied **Bilal Connect Gold App Icon** to remain the APK launcher icon. Do not create a replacement or use the temporary generated monogram artwork.

The original artwork is present in the user's Library as `Bilal Connect Gold App Icon.png`. It is a square black-and-gold Bilal Connect icon with the white/gold B mark, chat bubble, people, call symbol, and Bilal Connect title.

Important repository finding: the staging branch currently contains only `assets/icon-background.png`; it does not contain the original artwork or generated `icon-only.png` / `icon-foreground.png`. The prior APK workflow generated a different SVG icon during every build. That behavior has been removed. The APK workflow now requires the approved `assets/icon-only.png` and `assets/icon-foreground.png` files and fails clearly rather than silently generating a different icon. Restore those files from the original artwork before the next APK build.

## Website updates inside installed APK

`capacitor.config.json` now keeps the existing application identity:
- app ID: `com.bilalconnect.app`
- app name: `Bilal Connect`

It also points the WebView at the current GitHub Pages website:
`https://bilalchaudhery7-jpg.github.io/bilal-connect/`

This is intended to let website-only changes appear in the installed APK when the app next loads the remote site, without requiring a new APK for every HTML/CSS/JavaScript website deployment. It does **not** update native Android code, permissions, bundled plugins, Firebase/OneSignal native SDKs, or the APK package itself. Those changes still require a newly built and installed APK.

## Important release checks still required

- Verify that the GitHub Pages URL is the actual production URL and serves the intended version.
- Test remote WebView loading on Android, Capacitor bridge/plugin access, login, camera/microphone, OneSignal push, deep links, and offline/reconnect behavior.
- Remote WebView loading depends on an internet connection unless a separate offline strategy is implemented.
- Do not distribute a new APK until the original icon assets are restored and all smoke tests pass.
- No APK was built by these commits, and no live deployment was performed.
