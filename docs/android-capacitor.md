# Android / Capacitor Wrapper Guide (M4 Readiness)

Per `AGENTS.md`, the MVP ships as an installable, offline-first PWA before introducing a native Android build directory (`android/`).

The client codebase is structured so wrapping into Android via Capacitor takes only three commands once ready:

1. Build the production web bundle:
   ```bash
   npm run build
   ```
2. Initialize Capacitor and add Android:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/local-notifications
   npx cap init "1% Better" "app.onepercentbetter.discipline" --web-dir=dist
   npx cap add android
   ```
3. Sync and open in Android Studio:
   ```bash
   npx cap sync android
   npx cap open android
   ```

## Ready Abstractions
- `src/services/notifications.ts` abstracts Web Push / browser notifications cleanly so Capacitor `LocalNotifications` / WorkManager can plug in without touching UI screens.
- `src/services/backup.ts` handles JSON/CSV/AES-GCM encrypted export independent of browser-only storage APIs.
- `src/styles/app.css` uses `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` for notch/gesture-bar safe rendering on mobile devices.
