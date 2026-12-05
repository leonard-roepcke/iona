# Android app

The Android app is a thin native shell around the Iona web UI. It stores the address of your Iona server, checks that the server is reachable, and then shows the same web UI you get in the browser, with microphone access handled by Android.

> [!WARNING]
> Like the rest of Iona, the Android app was largely written by AI (Claude Code by Anthropic). Review it before you rely on it.

## What it does

- First start: asks for the server URL (for example `https://laptop.your-tailnet.ts.net`). Only `https://` is accepted, except `http://localhost`, `http://127.0.0.1` and `http://10.0.2.2` for development.
- Before loading the UI it calls `<server>/api/health`. If that fails you get an error screen with a hint and a **Try again** button.
- Microphone access is granted only to pages from the configured server origin, and only for audio.
- The screen stays on while a conversation is active and turns off normally when Iona is idle.
- The menu (top right) has **Reconnect** and **Server settings**.
- Follows the system light/dark theme. Links to other sites open in your browser.

Requirements: Android 8.0 (API 26) or newer, Android System WebView kept up to date through the Play Store.

## Install

### Option 1: download the APK

- **Release:** every `v*` tag attaches `iona-debug.apk` to the matching [GitHub release](https://github.com/leonard-roepcke/iona/releases).
- **Latest build:** open the [Android workflow](https://github.com/leonard-roepcke/iona/actions/workflows/android.yml), pick a successful run and download the `iona-debug-apk` artifact (a zip containing the APK). You need to be signed in to GitHub.

Copy the APK to the phone and open it. Android asks you to allow installs from that source (your browser or file manager) the first time.

The APK is a debug build signed with a throwaway debug key. Builds from different machines have different keys, so Android refuses to update one with the other: uninstall the old app first in that case.

### Option 2: build it yourself

You need JDK 17 or newer and the Android SDK (command line tools are enough).

```bash
cd android
export ANDROID_HOME="$HOME/Android/Sdk"
./gradlew testDebugUnitTest lint assembleDebug
```

The APK ends up in `android/app/build/outputs/apk/debug/app-debug.apk`. With USB debugging on, install it with `adb install -r app/build/outputs/apk/debug/app-debug.apk`.

## Setup with Tailscale

The Iona server binds to `127.0.0.1:7860` and has no authentication, so do not expose it to your LAN or the internet. [Tailscale](https://tailscale.com/) gives you a private HTTPS URL that only your own devices can reach.

1. Install Tailscale on the laptop and the phone, and sign in to the same tailnet on both.
2. In the Tailscale admin console, enable **MagicDNS** and **HTTPS certificates** (DNS page).
3. On the laptop, build the web UI once and start Iona:

   ```bash
   cd web && npm ci && npm run build && cd ..
   uv run iona
   ```

4. In another terminal on the laptop, share the server inside your tailnet:

   ```bash
   tailscale serve --bg 7860
   tailscale serve status
   ```

   `status` prints the URL, for example `https://laptop.your-tailnet.ts.net`. Do not use `tailscale funnel`, which would make Iona public.

5. Open the URL in the laptop browser once to check that the UI loads.
6. On the phone, make sure Tailscale is connected, open the Iona app and enter the URL.
7. Tap **Connect** in the web UI and allow the microphone when asked.

The UI and the API come from the same origin, so no CORS settings are needed.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| "Can't reach Iona", name could not be resolved | Tailscale is off on the phone, or MagicDNS is disabled. Open the Tailscale app and connect. |
| "Can't reach Iona", connection refused or timed out | `uv run iona` is not running, or `tailscale serve status` shows nothing. The laptop may be asleep. |
| Secure connection failed | HTTPS certificates are not enabled for the tailnet, or the first certificate is still being issued. Open the URL in the laptop browser and wait a minute. |
| "Something answered, but it is not the Iona web UI" | Wrong URL or port, or another service is behind `tailscale serve`. |
| Page says "Iona server is running" but no UI | The web UI is not built. Run `cd web && npm ci && npm run build` and restart the server. |
| Microphone denied | Allow the microphone for Iona in Android settings (Apps, Iona, Permissions), or tap **Settings** in the message that appears. |
| Connected but no audio either way | WebRTC media flows directly between phone and laptop over Tailscale. Check that both show as connected in `tailscale status`, and try **Reconnect** from the menu. |
| App asks for a URL every time | The app data was cleared. Enter the URL again. |

Changing the server: menu, **Server settings**. The address is stored only on the phone and is excluded from backups.

## Development

- Code lives in `android/`. Pure logic (URL validation, origin checks, health response parsing) is in plain Kotlin files with JUnit tests in `android/app/src/test`.
- Emulator: the host machine is `10.0.2.2`, so `http://10.0.2.2:7860` works for loading the UI. Browsers only allow the microphone on secure origins, and `http://localhost` is the only secure plain-http origin. To test voice in the emulator, run `adb reverse tcp:7860 tcp:7860` and use `http://localhost:7860` instead.
- Debug builds allow remote debugging of the WebView via `chrome://inspect` in desktop Chrome.
- CI: `.github/workflows/android.yml` runs unit tests, lint and the debug build on pushes and pull requests that touch `android/`, uploads the APK as an artifact, and attaches it to the GitHub release for `v*` tags.
