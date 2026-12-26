# Kinga Binti Mobile (React Native / Expo SDK 58)

Mobile client for the Kinga Binti backend: recording stories with consent, finding and reviewing stories, reports, consent records, accounts, and drafts of outreach messages.

## Run (mobile + backend)
```bash
# Terminal 1 — backend (reachable on LAN for device)
cd ~/Downloads/NLP_Maa/Kinga_Binti
source backend/venv/bin/activate 2>/dev/null || source venv/bin/activate 2>/dev/null || true
export PYTHONPATH="$PWD:$PWD/backend"
HOST=0.0.0.0 PORT=8000 python3 -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload
```
```bash
# Terminal 2 — mobile (Expo SDK 58)
cd ~/Downloads/NLP_Maa/Kinga_Binti/mobile
npm install          # first time / after clean
npx expo start -c    # scan QR with Expo Go (SDK 58)
```

## Backend URL (important for "offline/failed to connect")
- Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_BASE_URL` to your PC LAN IP (e.g. `http://192.168.x.x:8000`) for a physical device. `.env` is not committed; **restart Expo with `-c`** after changes.
- Android emulator: `http://10.0.2.2:8000`. iOS simulator: `http://localhost:8000`.
- Start the backend with `HOST=0.0.0.0 ./run-dev.sh`; Docker Compose publishes it to this PC only, so a phone cannot reach it there. Logins and narratives then cross the Wi‑Fi unencrypted: use a private network you trust, and only for development.
- Backend must run on `0.0.0.0:8000`, phone and PC on same Wi‑Fi, and firewall must allow port 8000. Test: open `http://<PC-IP>:8000/api/health` in the phone browser.

## Login and security
- Accounts are created by an admin under **Users**, in the web or the phone app. A temporary password must be replaced at the first login.
- Tokens are kept only in `expo-secure-store` (Keychain / Keystore). An expired login is renewed once, then the app returns to the login screen.
- `http://` works only in development and for local network addresses. Release builds refuse any address that is not `https://`.

## Capabilities
- **Login:** required for everything.
- **Home:** starts a recording, shows what is waiting, and explains what narrators consent to.
- **Recording a story:** four steps with consent first, text or voice, and encrypted drafts; see [Recording a story](../README.md#recording-a-story). Without a connection the story waits encrypted on the phone; see [Offline use](../README.md#offline-use).
- **Privacy:** the app covers itself when it leaves the screen, and blocks screenshots; see [Privacy on the screen](../README.md#privacy-on-the-screen).
- **Stories:** the stored stories (field workers see their own), search, filters, the details of each story, and withdrawal of consent.
- **Overview:** totals, and for reviewers, coordinators and admins what reviewers found.
- **More**, depending on the role: **Review stories**, **Signals recorded**, **Accuracy**, **Consent records** and **Users**, with the same rules as in the web app. They need a connection.
- **More**, for everyone: Translate, the language (English, Kiswahili, Maa), **Change password**, **Log out**, and **Technical details** with the server's address and status. Translations are [background jobs](../docs/TECHNICAL.md#background-jobs): the first one takes minutes, and the worker must be running. Every Maa draft says that a Maa speaker must check it.
- Downloading stories is in the web app only, so that no unprotected copies are left on phones.

## Stack & config
- Expo SDK 58, React Native 0.88, React 19, React Navigation (tabs), New Architecture enabled.
- Colours: `../frontend/src/shared/palette.ts`, the same as in the web app. Icon: `assets/`.
- API client: `src/api/client.ts` (timeouts, clear network errors). App config: `app.json`.
- Offline: `src/vault.ts` (encryption), `src/outboxStore.ts` and `src/draftStore.ts` (files), `src/outbox.ts` (when to send).
- Covering the app: `src/lock.ts` and `src/components/LockScreen.tsx`. Voice: `src/useVoice.ts`.
- Uses the native modules `expo-audio`, `expo-crypto`, `expo-file-system`, `expo-local-authentication`, `expo-network` and `expo-screen-capture`: rebuild custom development builds after updating. Expo Go has them.
- Shared with the web app: `../frontend/src/shared` (API endpoints and types, categories, translation modes), imported as `@shared/*`. It is wired up in `tsconfig.json` and `metro.config.js`, so this folder must stay next to `frontend/`.
- Reusable UI and common styles: `src/components/ui.tsx`. Load/refresh logic: `src/hooks/useFocusLoader.ts`.

## Known `npm audit` findings (25 December 2026)
`cross-spawn` (critical), `node-forge` and `terser` were updated within their major versions. The remaining 9 findings need changes that can break the app, so do not run `npm audit fix --force`: it would install Expo 52, six versions back.

| Finding | Severity | Fix | Risk until then |
|---|---|---|---|
| `decode-uri-component`, through `query-string` and `@react-navigation/*` 6 | High (6 entries) | Move to React Navigation 7 and test all tabs and the login on a phone | A crafted link could freeze the app. The app sets up no deep links (no `linking` in `App.tsx`), so links are not parsed |
| `minimatch`, through `@expo/fingerprint` and `expo` | Moderate (3 entries) | Update Expo when a version with the fix is out (58.1.5 does not have it) | Used by the build tools on the developer's computer, not in the app |
