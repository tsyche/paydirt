# Project task runner. Run `just --list` to see all available commands.

# PocketBase binary location (downloaded separately, gitignored)
pb := "pocketbase/pocketbase"
pb-serve-args := "serve --dir pocketbase/pb_data --hooksDir pocketbase/pb_hooks --migrationsDir pocketbase/pb_migrations --http 0.0.0.0:3111"

# Show available commands (the shell `just` wrapper renders this as a table)
default:
    @just --list

# Scenario cheat sheet: "what do I want to do" mapped to the recipe to run
guide:
    #!/usr/bin/env bash
    printf '\n\033[1mPayDirt — pick your scenario:\033[0m\n'
    printf '\n\033[1mFirst time on this machine\033[0m\n'
    printf '  just setup          install dependencies\n'
    printf '  just pb-download    download the PocketBase binary\n'
    printf '  just fresh          reset DB, seed data, start everything (needs an Android emulator running)\n'
    printf '\n\033[1mDevelop with Expo + an Android emulator (day to day)\033[0m\n'
    printf '  just fresh          reset DB + start PocketBase, web, and Expo together\n'
    printf '  just stop           stop everything '\''fresh'\'' started\n'
    printf '\n\033[1mTest on a real phone — live Expo dev mode (JS hot reload, scan a QR code)\033[0m\n'
    printf '  just dev-device     start PocketBase (LAN-bound) + Expo for a physical device\n'
    printf '\n\033[1mTest on a real phone — APK already installed, just need the backend + web UI\033[0m\n'
    printf '  just dev-backend    start PocketBase (LAN-bound) + the web dashboard\n'
    printf '  just install-apk    build + install a debug APK on a connected device/emulator\n'
    printf '\n\033[1mShip a release build to family devices\033[0m\n'
    printf '  just deploy-start          step-by-step pairing + install instructions\n'
    printf '  just ship                  EVERYTHING: backend + build + publish for in-app update + adb install where reachable (warns if uncommitted)\n'
    printf '  just push-remote           connect tablets from deploy-devices + push release APK (Wi-Fi, no cable)\n'
    printf '  just push                  alias of ship: server + published APK + reachable devices (warns if uncommitted)\n'
    printf '  just install-apk-release-all   build a signed release APK, install on every connected device\n'
    printf '\n\033[1mAlways-on server on bb\033[0m (docs/DEPLOYMENT.md)\n'
    printf '  just install-service       first install (imports local pb_data once)\n'
    printf '  just update-service        deploy hooks/migrations/dashboard + restart\n'
    printf '  just backup-pull           copy the host nightly backups here   (push-updates: ship APK/OTA)\n'
    printf '  just restore-drill         test a pulled backup locally, then remove the temporary copy\n'
    printf '  just host-reset / go-live  wipe host DB, then onboard the real household\n'
    printf '  just service-status        also: service-logs [N], service-restart\n'
    printf '  just fl-host-setup         Family Link grants: Node, browsers, session (re-run after fl-login)\n'
    printf '  just fl-host-grant 60      test grant on bb\n'
    printf '\n\033[1mIndividual services\033[0m (if you do not want a combined recipe above)\n'
    printf '  just dev-pb   just dev-web   just dev-mobile\n'
    printf '\n\033[1mEverything else\033[0m (tests, lint, db reset, cleanup, ...)\n'
    printf '  just --list\n\n'

# --- Quick Start ---

# Install workspace dependencies (one-time, or after pulling new deps)
[group('development')]
setup:
    @pnpm install
    @[ -f apps/mobile/android/app/debug.keystore ] || ! command -v keytool >/dev/null || keytool -genkeypair -storetype PKCS12 -keystore apps/mobile/android/app/debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Android Debug,O=Android,C=US' >/dev/null 2>&1

# Print release APK deployment steps for real devices
deploy-start:
    @printf '\n\033[1mDeploy release APK to real devices:\033[0m\n'
    @printf '  1. On each device: Settings → Developer Options → Wireless Debugging → enable\n'
    @printf '     then tap "Pair device with pairing code" and run:\n'
    @printf '       adb pair <ip>:<pair-port>    (enter pairing code)\n'
    @printf '       adb connect <ip>:<port>       (the main debug port shown on device)\n'
    @printf '  2. Save each device to deploy-devices (repo root), one per line:\n'
    @printf '       192.168.20.152:46057\n'
    @printf '  3. Verify: adb devices             (should list each device)\n'
    @printf '  4. Pin a fixed port (survives sleep, until reboot): adb -s <serial> tcpip 5555\n'
    @printf '  5. Install: just push-remote   (connects tablets + builds + installs; APK only)\n'
    @printf '     or: just conn               (connect only, no build)\n'
    @printf '     or: just install-apk-release-all (every already-connected device)\n\n'

# --- Development ---

# Reset DB + seed + start everything. Pass nuke=1 to also wipe node_modules and reinstall deps first.
[group('development')]
fresh nuke="0":
    #!/usr/bin/env bash
    set -euo pipefail
    CLEAR_FLAG=""
    if [ "{{nuke}}" = "1" ]; then
        printf '\033[0;34mNuking caches and node_modules...\033[0m\n'
        just clean
        printf '\033[0;34mReinstalling dependencies...\033[0m\n'
        pnpm install
        CLEAR_FLAG="--clear"   # force Metro to rebuild its transform cache on a nuke
    fi
    printf '\033[0;34mResetting database...\033[0m\n'
    if curl -sf -o /dev/null http://127.0.0.1:3111/api/health; then
        printf '\033[0;33mPocketBase is running — stop it first (just stop).\033[0m\n'
        exit 1
    fi
    just reset-db
    if ! adb devices 2>/dev/null | grep -q "emulator.*device"; then
        printf '\033[0;33mNo Android emulator detected. Start one first (AVD Manager or '\''emulator -avd Pixel_7_API_33 &'\'').\033[0m\n'
        exit 1
    fi
    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found — run '\''just pb-download'\''.\033[0m\n'
        exit 1
    fi
    mkdir -p /tmp/paydirt-logs
    printf '\033[0;34mStarting PocketBase...\033[0m\n'
    {{pb}} {{pb-serve-args}} > /tmp/paydirt-logs/pb.log 2>&1 & echo $! > /tmp/paydirt-pb.pid
    echo "  Waiting for PocketBase to be ready..."
    for i in $(seq 1 20); do
        if curl -sf -o /dev/null http://127.0.0.1:3111/api/health; then break; fi
        if [ "$i" = "20" ]; then
            printf '\033[0;33mPocketBase did not start in time — check /tmp/paydirt-logs/pb.log\033[0m\n'
            exit 1
        fi
        sleep 1
    done
    printf '\033[0;34mSeeding test data...\033[0m\n'
    node pocketbase/seed.mjs
    printf '\033[0;34mStarting Next.js dashboard...\033[0m\n'
    pnpm run dev:web > /tmp/paydirt-logs/web.log 2>&1 & echo $! > /tmp/paydirt-web.pid
    sleep 3
    printf '\033[0;34mStarting Metro bundler...\033[0m\n'
    # Start Metro only — do NOT pass --android (that opens Expo Go, which can't
    # run this app's native modules: expo-notifications remote push, background
    # actions, UnifiedPush). We launch the installed dev build instead.
    pnpm --filter mobile start -- $CLEAR_FLAG > /tmp/paydirt-logs/mobile.log 2>&1 & echo $! > /tmp/paydirt-mobile.pid
    sleep 4
    if adb shell pm list packages 2>/dev/null | grep -q "io.paydirt.app"; then
        printf '\033[0;34mLaunching PayDirt dev build on the emulator...\033[0m\n'
        adb shell monkey -p io.paydirt.app -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
    else
        printf '\033[0;33mDev build (io.paydirt.app) not installed — run "just install-apk", then open PayDirt on the emulator. (Expo Go will NOT work for this app.)\033[0m\n'
    fi
    printf '\n\033[0;32mAll services running. Logs:\033[0m\n'
    echo "  PocketBase:  /tmp/paydirt-logs/pb.log"
    echo "  Dashboard:   /tmp/paydirt-logs/web.log  (http://localhost:3110)"
    echo "  Mobile/Expo: /tmp/paydirt-logs/mobile.log"
    echo "  PocketBase admin: http://localhost:3111/_/"
    echo ""
    echo "Press Ctrl+C to stop all services (or run 'just stop' from another terminal)."
    trap 'just stop' INT; wait

# Install release build on all real devices + start backend + web (one command)
[group('development')]
release-all:
    #!/usr/bin/env bash
    set -euo pipefail
    printf '\033[0;34mBuilding and installing release APK on all devices...\033[0m\n'
    just install-apk-release-all
    printf '\n\033[0;34mStarting PocketBase...\033[0m\n'
    mkdir -p /tmp/paydirt-logs
    NTFY_DISABLED=1 {{pb}} {{pb-serve-args}} > /tmp/paydirt-logs/pb.log 2>&1 & echo $! > /tmp/paydirt-pb.pid
    sleep 3
    printf '\033[0;34mSeeding test data...\033[0m\n'
    node pocketbase/seed.mjs
    printf '\033[0;34mStarting web dashboard...\033[0m\n'
    pnpm run dev:web > /tmp/paydirt-logs/web.log 2>&1 & echo $! > /tmp/paydirt-web.pid
    printf '\n\033[0;32m✓ All set!\033[0m\n'
    echo ""
    echo "  Mobile app: Open PayDirt on your real device"
    echo "  Parent UI:  http://localhost:3110 (parent@test.local / password123)"
    echo "  Admin UI:   http://localhost:3111/_ (admin@paydirt.local / password123)"
    echo ""
    echo "All services running in background. Logs:"
    echo "  PocketBase: /tmp/paydirt-logs/pb.log"
    echo "  Dashboard:  /tmp/paydirt-logs/web.log"
    echo ""
    echo "Stop with: just stop"

# Stop all PayDirt dev services
[group('development')]
stop:
    #!/usr/bin/env bash
    printf '\033[0;34mStopping PayDirt services...\033[0m\n'
    for pid_file in /tmp/paydirt-pb.pid /tmp/paydirt-web.pid /tmp/paydirt-mobile.pid; do
        if [ -f "$pid_file" ]; then
            pid=$(cat "$pid_file")
            if kill -0 "$pid" 2>/dev/null; then kill "$pid"; fi
            rm -f "$pid_file"
        fi
    done
    pkill -f "pocketbase serve" 2>/dev/null || true
    pkill -f "next dev" 2>/dev/null || true
    pkill -f "expo start" 2>/dev/null || true
    if adb devices 2>/dev/null | grep -q "emulator.*device"; then
        adb shell am force-stop host.exp.exponent 2>/dev/null || true
    fi
    printf '\033[0;32mDone.\033[0m\n'

# Start PocketBase only (use NTFY_DISABLED=1 just dev-pb for test runs)
[group('development')]
dev-pb:
    #!/usr/bin/env bash
    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found at {{pb}}\033[0m\n'
        echo "Run 'just pb-download' first."
        exit 1
    fi
    {{pb}} {{pb-serve-args}}

# Start Next.js parent dashboard only
[group('development')]
dev-web:
    @pnpm run dev:web

# Start Expo React Native app only
[group('development')]
dev-mobile:
    @pnpm run dev:mobile

# Start PB + Expo pointed at a physical Android device over LAN
[group('development')]
dev-device:
    #!/usr/bin/env bash
    set -euo pipefail
    LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ip route get 1 2>/dev/null | awk '{print $7; exit}' || echo "")
    if [ -z "${LAN_IP}" ]; then
        printf '\033[0;33mCould not detect LAN IP. Set EXPO_PUBLIC_POCKETBASE_URL manually.\033[0m\n'
        exit 1
    fi
    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found — run '\''just pb-download'\''.\033[0m\n'
        exit 1
    fi
    printf '\033[0;32mLAN IP: %s\033[0m\n' "${LAN_IP}"
    printf '\033[0;34mStarting PocketBase (listening on all interfaces)...\033[0m\n'
    mkdir -p /tmp/paydirt-logs
    {{pb}} {{pb-serve-args}} > /tmp/paydirt-logs/pb.log 2>&1 & echo $! > /tmp/paydirt-pb.pid
    sleep 2
    printf '\033[0;34mStarting Expo (scan QR on device)...\033[0m\n'
    printf '\n  Device PB URL: http://%s:3111\n' "${LAN_IP}"
    printf '  Set in .env:   EXPO_PUBLIC_POCKETBASE_URL=http://%s:3111\n\n' "${LAN_IP}"
    EXPO_PUBLIC_POCKETBASE_URL="http://${LAN_IP}:3111" pnpm --filter mobile start

# Start PocketBase (LAN-bound) + web dashboard only — for a real device with the APK already installed
[group('development')]
dev-backend:
    #!/usr/bin/env bash
    set -euo pipefail
    LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ip route get 1 2>/dev/null | awk '{print $7; exit}' || echo "")
    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found — run '\''just pb-download'\''.\033[0m\n'
        exit 1
    fi
    mkdir -p /tmp/paydirt-logs
    printf '\033[0;34mStarting PocketBase (listening on all interfaces)...\033[0m\n'
    {{pb}} {{pb-serve-args}} > /tmp/paydirt-logs/pb.log 2>&1 & echo $! > /tmp/paydirt-pb.pid
    sleep 1
    printf '\033[0;34mStarting Next.js dashboard...\033[0m\n'
    pnpm run dev:web > /tmp/paydirt-logs/web.log 2>&1 & echo $! > /tmp/paydirt-web.pid
    printf '\n\033[0;32mRunning:\033[0m\n'
    if [ -n "${LAN_IP}" ]; then
        printf '  Device PB URL:    http://%s:3111  (must match EXPO_PUBLIC_POCKETBASE_URL baked into the APK)\n' "${LAN_IP}"
    fi
    printf '  PocketBase admin: http://localhost:3111/_/\n'
    printf '  Web dashboard:    http://localhost:3110\n'
    printf '\nPress Ctrl+C to stop (or run '\''just stop'\'' from another terminal).\n\n'
    trap 'just stop' INT; wait

# Tunnel device USB traffic → host port 3111 (run once after plugging in; lets device use 127.0.0.1)
[group('development')]
adb-tunnel:
    @adb reverse tcp:3111 tcp:3111
    @printf '\033[0;32mTunnel set: device:3111 → host:3111. Use EXPO_PUBLIC_POCKETBASE_URL=http://127.0.0.1:3111\033[0m\n'

# Download the PocketBase binary (latest, or PB_VERSION=x.y.z)
[group('development')]
pb-download:
    #!/usr/bin/env bash
    os=$(uname -s | tr '[:upper:]' '[:lower:]')
    arch=$(uname -m | sed 's/x86_64/amd64/; s/aarch64/arm64/')
    ver="${PB_VERSION:-}"
    token="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
    if [ -z "$token" ] && command -v gh >/dev/null 2>&1; then
        token=$(gh auth token 2>/dev/null || true)
    fi
    auth_header=()
    if [ -n "$token" ]; then
        auth_header=(-H "Authorization: Bearer ${token}")
    fi
    if [ -z "$ver" ]; then
        ver=$(curl -sL "${auth_header[@]}" https://api.github.com/repos/pocketbase/pocketbase/releases/latest | jq -r '.tag_name' | sed 's/^v//')
    fi
    if [ -z "$ver" ] || [ "$ver" = "null" ]; then
        # pocketbase/pocketbase has had stretches with zero GitHub Releases (tags only) —
        # releases/latest returns nothing in that case. Fall back to Homebrew on macOS,
        # since its formula builds from the tag's source tarball and isn't affected.
        if [ "$os" = "darwin" ] && command -v brew >/dev/null 2>&1; then
            printf '\033[0;33mNo GitHub Release found for pocketbase/pocketbase; falling back to Homebrew...\033[0m\n'
            brew install pocketbase
            ln -sf "$(brew --prefix)/bin/pocketbase" {{pb}}
            printf '\033[0;32mInstalled %s (via Homebrew)\033[0m\n' "$({{pb}} --version)"
            exit 0
        fi
        printf '\033[0;31mCould not resolve a PocketBase release (pocketbase/pocketbase currently has no GitHub Releases, tags only).\033[0m\n'
        printf 'Options:\n'
        printf '  - macOS: brew install pocketbase && ln -sf "$(brew --prefix)/bin/pocketbase" pocketbase/pocketbase\n'
        printf '  - Set PB_VERSION=x.y.z manually if a release reappears\n'
        printf '  - Build from source: git clone --branch v<ver> --depth 1 https://github.com/pocketbase/pocketbase && cd pocketbase && go build\n'
        exit 1
    fi
    url="https://github.com/pocketbase/pocketbase/releases/download/v${ver}/pocketbase_${ver}_${os}_${arch}.zip"
    printf '\033[0;34mDownloading PocketBase %s (%s/%s)...\033[0m\n' "$ver" "$os" "$arch"
    curl -sL "$url" -o /tmp/pocketbase.zip && \
    unzip -o /tmp/pocketbase.zip pocketbase -d pocketbase/ && \
    chmod +x {{pb}} && rm -f /tmp/pocketbase.zip
    printf '\033[0;32mInstalled %s\033[0m\n' "$({{pb}} --version)"

# --- Android ---

# Regenerate android/ from app.json. android/ is committed and hand-edited (custom Kotlin), so a fresh clone does NOT need this and it refuses to run over an existing android/ unless FORCE=1 (it WIPES custom native code; restore with git).
[group('android')]
prebuild:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -d apps/mobile/android ] && [ "${FORCE:-}" != "1" ]; then
        printf '\033[0;31mapps/mobile/android/ exists (committed, with custom Kotlin) — prebuild would wipe it.\033[0m\n'
        printf 'A fresh clone needs only `just setup`/`pnpm install`. To regenerate anyway: FORCE=1 just prebuild, then `git checkout`/`git clean` the custom files (see apps/mobile/scripts/gen-icons.mjs).\n'
        exit 1
    fi
    if [ ! -f apps/mobile/.env ] && [ -z "${EXPO_PUBLIC_POCKETBASE_URL:-}" ]; then
        printf '\033[0;33mSet EXPO_PUBLIC_POCKETBASE_URL before prebuilding.\033[0m\n'
        printf '\033[0;33mExample: echo "EXPO_PUBLIC_POCKETBASE_URL=http://192.168.1.50:3111" > apps/mobile/.env\033[0m\n'
        exit 1
    fi
    printf '\033[0;34mInstalling mobile dependencies...\033[0m\n'
    pnpm --filter mobile install
    printf '\033[0;34mGenerating native Android project...\033[0m\n'
    cd apps/mobile && npx expo prebuild --platform android --no-install
    printf '\033[0;32mDone. Run '\''just build-apk-release'\'' to produce the APK.\033[0m\n'

# Build a release APK — signed, minified, upgrades in-place on device (versionCode = git commit count, automatic)
[group('android')]
build-apk-release:
    #!/usr/bin/env bash
    set -euo pipefail
    # JDK 24+ prints a JNI "restricted method" warning from the prefab CLI child
    # process, and AGP treats any WARNING line in that process's stderr as a
    # build failure (GeneratePrefabPackages.kt). Suppress the warning so builds
    # pass on modern JDKs (mise's default moved to Temurin 26).
    export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:+${JAVA_TOOL_OPTIONS} }--enable-native-access=ALL-UNNAMED"
    # Gradle doesn't track .env as a task input — a changed EXPO_PUBLIC_* URL
    # would silently keep the stale bundle. Drop the bundle if .env is newer.
    BUNDLE="apps/mobile/android/app/build/generated/assets/react/release/index.android.bundle"
    if [ -f apps/mobile/.env ] && { [ ! -f "${BUNDLE}" ] || [ apps/mobile/.env -nt "${BUNDLE}" ]; }; then
        printf '\033[0;34m.env changed since last bundle — forcing JS rebundle...\033[0m\n'
        rm -rf apps/mobile/android/app/build/generated/assets/react
    fi
    if [ ! -d "apps/mobile/android" ]; then
        printf '\033[0;33mandroid/ not found — run '\''just prebuild'\'' first.\033[0m\n'
        exit 1
    fi
    printf '\033[0;34mBuilding release APK...\033[0m\n'
    cd apps/mobile/android && ./gradlew assembleRelease
    APK="apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
    printf '\033[0;32mAPK ready: %s\033[0m\n' "${APK}"
    printf 'Install on every connected device: just install-apk-release-all\n'

# Build release APK + install on every adb-connected device (USB or wireless adb connect)
[group('android')]
install-apk-release-all: build-apk-release
    #!/usr/bin/env bash
    set -euo pipefail
    APK="apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
    # Extract device serials: match lines ending with "device", remove "device" and
    # trailing whitespace, filter out emulator. Use while-read to preserve spaces in serials.
    adb devices | grep -E 'device$' | grep -v emulator | sed 's/[[:space:]]*device$//' | while read d; do
        if [ -n "$d" ]; then
            printf '\033[0;34mInstalling on %s...\033[0m\n' "$d"
            adb -s "$d" install -r "$APK"
        fi
    done
    printf '\033[0;32mDone.\033[0m\n'

# Connect to all tablets in deploy-devices (no build/install)
[group('android')]
conn:
    @bash scripts/tablet-connect.sh
    @adb devices | awk '$2=="device" && $1 !~ /^emulator/ {printf "  ready: %s\n", $1}'

# Full release: update server, publish APK, install on reachable tablets (alias of ship).
[group('android')]
push: ship

# Connect to all tablets + build + install the DEBUG APK (console → logcat)
[group('android')]
push-debug:
    #!/usr/bin/env bash
    set -euo pipefail
    APK="apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk"
    if ! bash scripts/tablet-connect.sh; then
        if ! adb devices 2>/dev/null | awk '$2=="device" && $1 !~ /^emulator/' | grep -q .; then
            printf '\033[0;33mNo devices configured or connected.\033[0m\n'
            printf 'Create deploy-devices (repo root), one "ip:port" or bare IP per line —\n'
            printf 'pair first per just deploy-start, then adb -s <serial> tcpip 5555.\n'
            exit 1
        fi
        printf '\033[0;33mConnect script found no configured devices — using already-connected ones.\033[0m\n'
    fi
    if ! adb devices 2>/dev/null | awk '$2=="device" && $1 !~ /^emulator/' | grep -q .; then
        printf '\033[0;31mNo physical devices connected — nothing to install.\033[0m\n'
        exit 1
    fi
    just build-apk
    adb devices | awk '$2=="device" && $1 !~ /^emulator/ {print $1}' | while read -r d; do
        printf '\033[0;34mInstalling debug on %s...\033[0m\n' "${d}"
        adb -s "${d}" install -r "${APK}"
    done
    printf '\033[0;32mDone. Watch app logs with: adb logcat -s ReactNativeJS:*\033[0m\n'

# Reconnect tablets from deploy-devices over Wi-Fi, then build + push the release APK (no USB)
[group('android')]
push-remote:
    #!/usr/bin/env bash
    set -euo pipefail
    APK="apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
    if ! bash scripts/tablet-connect.sh; then
        if ! adb devices 2>/dev/null | awk '$2=="device" && $1 !~ /^emulator/' | grep -q .; then
            printf '\033[0;33mNo physical devices reachable — skipping direct APK install.\033[0m\n'
            exit 0
        fi
        printf '\033[0;33mConnect script found no configured devices — using already-connected ones.\033[0m\n'
    fi
    if ! adb devices 2>/dev/null | awk '$2=="device" && $1 !~ /^emulator/' | grep -q .; then
        printf '\033[0;33mNo physical devices connected — skipping direct APK install.\033[0m\n'
        exit 0
    fi
    just build-apk-release
    adb devices | awk '$2=="device" && $1 !~ /^emulator/ {print $1}' | while read -r d; do
        printf '\033[0;34mInstalling on %s...\033[0m\n' "${d}"
        adb -s "${d}" install -r "${APK}"
    done
    printf '\033[0;32mDone.\033[0m\n'

# Build a debug APK (faster, no signing — for emulator/dev use only)
[group('android')]
build-apk:
    #!/usr/bin/env bash
    set -euo pipefail
    # See build-apk-release: JDK 24+ JNI warning trips AGP's prefab stderr check.
    export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:+${JAVA_TOOL_OPTIONS} }--enable-native-access=ALL-UNNAMED"
    # Same .env staleness guard as build-apk-release (release bundle path).
    BUNDLE="apps/mobile/android/app/build/generated/assets/react/debug/index.android.bundle"
    if [ -f apps/mobile/.env ] && { [ ! -f "${BUNDLE}" ] || [ apps/mobile/.env -nt "${BUNDLE}" ]; }; then
        printf '\033[0;34m.env changed since last bundle — forcing JS rebundle...\033[0m\n'
        rm -rf apps/mobile/android/app/build/generated/assets/react
    fi
    if [ ! -d "apps/mobile/android" ]; then
        printf '\033[0;33mandroid/ not found — run '\''just prebuild'\'' first.\033[0m\n'
        exit 1
    fi
    printf '\033[0;34mBuilding debug APK...\033[0m\n'
    cd apps/mobile/android && ./gradlew assembleDebug
    APK="apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk"
    printf '\033[0;32mAPK ready: %s\033[0m\n' "${APK}"
    printf 'Install with: adb install -r %s\n' "${APK}"

# Build debug APK + install on the connected emulator/device
[group('android')]
install-apk: build-apk
    @adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
    @printf '\033[0;32mInstalled.\033[0m\n'

# --- Test data ---

# Seed test household/users/chores (PocketBase must be running)
[group('test data')]
seed:
    @printf '\033[0;34mSeeding test data (PocketBase must be running)...\033[0m\n'
    @node pocketbase/seed.mjs

# Wipe the PocketBase DB and rebuild empty (PocketBase must be stopped)
[group('test data')]
reset-db:
    #!/usr/bin/env bash
    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found — run '\''just pb-download'\''.\033[0m\n'
        exit 1
    fi
    if curl -sf -o /dev/null http://127.0.0.1:3111/api/health; then
        printf '\033[0;33mPocketBase is running. Stop '\''just dev-pb'\'' first, then re-run '\''just reset-db'\''.\033[0m\n'
        exit 1
    fi
    printf '\033[0;34mWiping PocketBase data and rebuilding empty DB...\033[0m\n'
    rm -rf pocketbase/pb_data
    {{pb}} migrate up --dir pocketbase/pb_data --migrationsDir pocketbase/pb_migrations
    {{pb}} superuser upsert admin@paydirt.local password123 --dir pocketbase/pb_data
    printf '\033[0;32mDB reset. Run '\''just fresh'\'' to seed and start, or '\''just seed'\'' after starting dev-pb manually.\033[0m\n'

# --- Quality ---

# Run all workspace tests (JS/TS + Android unit tests when JDK/gradle available)
[group('quality')]
test: test-android
    @pnpm -r test

# Android unit tests (ForegroundTrackerTest.kt) via Gradle
[group('quality')]
test-android:
    #!/usr/bin/env bash
    if [ ! -f apps/mobile/android/gradlew ]; then
        printf '\033[0;33mNo android/ project — skipping Android unit tests.\033[0m\n'
        exit 0
    fi
    if ! command -v java >/dev/null 2>&1; then
        printf '\033[0;33mNo JDK on PATH — skipping Android unit tests.\033[0m\n'
        exit 0
    fi
    printf '\033[0;34mRunning Android unit tests...\033[0m\n'
    cd apps/mobile/android && ./gradlew :app:testDebugUnitTest

# Live API/hook tests — needs running, seeded PocketBase (use NTFY_DISABLED=1 just dev-pb)
[group('quality')]
test-integration:
    #!/usr/bin/env bash
    if ! curl -sf -o /dev/null http://127.0.0.1:3111/api/health; then
        printf '\033[0;33mPocketBase is not running. Start it ('\''just dev-pb'\'', ideally with NTFY_DISABLED=1) and '\''just seed'\'' first.\033[0m\n'
        exit 1
    fi
    pnpm --filter @paydirt/shared test:integration
    pnpm --filter mobile test:integration

# Playwright dashboard tests — needs running, seeded PocketBase
[group('quality')]
test-e2e:
    #!/usr/bin/env bash
    if ! curl -sf -o /dev/null http://127.0.0.1:3111/api/health; then
        printf '\033[0;33mPocketBase is not running. Start it ('\''just dev-pb'\'', ideally with NTFY_DISABLED=1) and '\''just seed'\'' first.\033[0m\n'
        exit 1
    fi
    pnpm --filter web test:e2e

# Self-contained test run: ephemeral PB on :3112, migrate, seed, integration + e2e, teardown
[group('quality')]
test-all:
    #!/usr/bin/env bash
    set -euo pipefail
    TEST_PORT=3112
    TEST_URL="http://127.0.0.1:${TEST_PORT}"
    # Ephemeral fixtures must not inherit production/dev credentials.
    export PB_ADMIN_EMAIL=admin@paydirt.local
    export PB_ADMIN_PASSWORD=password123
    export SEED_PASSWORD=password123
    EDIR=$(mktemp -d)

    cleanup() {
        rc=$?
        if [ "${rc}" -ne 0 ] && [ -f "${EDIR}/pb.log" ]; then
            printf '\033[0;33m--- PocketBase log (last 40 lines) ---\033[0m\n'
            tail -40 "${EDIR}/pb.log"
        fi
        if [ -f "${EDIR}/pb.pid" ]; then
            kill "$(cat "${EDIR}/pb.pid")" 2>/dev/null || true
        fi
        rm -rf "${EDIR}"
        printf '\033[0;34mEphemeral PB torn down.\033[0m\n'
    }
    trap cleanup EXIT INT TERM

    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found — run '\''just pb-download'\''.\033[0m\n'
        exit 1
    fi
    if lsof -ti :"${TEST_PORT}" &>/dev/null; then
        printf '\033[0;33mPort %s is already in use. Stop that process first.\033[0m\n' "${TEST_PORT}"
        exit 1
    fi

    printf '\033[0;34mBootstrapping ephemeral PocketBase on :%s...\033[0m\n' "${TEST_PORT}"
    {{pb}} migrate up --dir "${EDIR}/pb_data" --migrationsDir pocketbase/pb_migrations 2>&1 | grep -v '^$' || true
    {{pb}} superuser upsert "${PB_ADMIN_EMAIL}" "${PB_ADMIN_PASSWORD}" --dir "${EDIR}/pb_data"

    # Dummy APK so the in-app-update download endpoint can be exercised (3 MB).
    mkdir -p "${EDIR}/pb_data/updates"
    head -c 3145728 /dev/urandom > "${EDIR}/pb_data/updates/app-release.apk"
    printf '{"versionCode":1,"versionName":"test","downloadUrl":"/api/updates/apk"}' > "${EDIR}/pb_data/updates/version.json"

    bash scripts/prepare-test-hooks.sh "${EDIR}/pb_hooks"
    NTFY_DISABLED=1 FL_AUTOMATION_ENABLED=1 FL_QUEUE_DIR="${EDIR}/familylink" {{pb}} serve --dev --hooksWatch=false \
        --dir "${EDIR}/pb_data" \
        --hooksDir "${EDIR}/pb_hooks" \
        --migrationsDir pocketbase/pb_migrations \
        --http "127.0.0.1:${TEST_PORT}" \
        > "${EDIR}/pb.log" 2>&1 &
    echo $! > "${EDIR}/pb.pid"

    printf 'Waiting for PocketBase...'
    for i in $(seq 1 30); do
        if curl -sf -o /dev/null "${TEST_URL}/api/health"; then printf ' ready.\n'; break; fi
        [ "${i}" = "30" ] && { printf '\nFailed to start — see %s\n' "${EDIR}/pb.log"; cat "${EDIR}/pb.log"; exit 1; }
        sleep 1
    done

    printf '\033[0;34mSeeding...\033[0m\n'
    PB_URL="${TEST_URL}" node pocketbase/seed.mjs

    printf '\033[0;34mRunning integration tests...\033[0m\n'
    PB_URL="${TEST_URL}" PB_TEST_DB="${EDIR}/pb_data/data.db" pnpm --filter @paydirt/shared test:integration
    pnpm --filter mobile test:integration

    printf '\033[0;34mVerifying ledger integrity...\033[0m\n'
    PB_URL="${TEST_URL}" node pocketbase/verify-ledger.mjs

    if lsof -ti :3110 &>/dev/null; then
        printf '\033[0;33mPort 3110 is in use (dev server?). Stop it first (just stop).\033[0m\n'
        exit 1
    fi
    printf '\033[0;34mRunning e2e tests...\033[0m\n'
    PB_URL="${TEST_URL}" NEXT_PUBLIC_POCKETBASE_URL="${TEST_URL}" pnpm --filter web test:e2e

    printf '\033[0;32mAll tests passed.\033[0m\n'

# Recompute every user's balance from currency_transactions and diff against the
# cached value — needs running, seeded PocketBase (use NTFY_DISABLED=1 just dev-pb)
[group('quality')]
verify-ledger:
    #!/usr/bin/env bash
    if ! curl -sf -o /dev/null http://127.0.0.1:3111/api/health; then
        printf '\033[0;33mPocketBase is not running. Start it ('\''just dev-pb'\'') first.\033[0m\n'
        exit 1
    fi
    node pocketbase/verify-ledger.mjs

# Type-check all workspaces (tsc --noEmit)
[group('quality')]
typecheck:
    @printf '\033[0;34mType-checking all workspaces...\033[0m\n'
    @pnpm -r typecheck
    @pnpm exec tsc --noEmit --allowImportingTsExtensions --module nodenext --target es2022 --types node --skipLibCheck --strict scripts/familylink-worker.mts

# Lint all workspaces
[group('quality')]
lint:
    @pnpm -r lint

# Auto-fix lint issues
[group('quality')]
lintfix:
    @pnpm -r lint:fix

# --- Service on bb (always-on host; see docs/DEPLOYMENT.md) ---

# First install on the host in deploy.local.env: user, dirs, binary, unit; imports local pb_data once.
[group('service')]
install-service:
    ./scripts/update-service.sh --install

# Ship hooks, migrations, dashboard and unit to the host; restart and health-check (data untouched).
[group('service')]
update-service:
    ./scripts/update-service.sh

# Restart the PayDirt service on the host.
[group('service')]
service-restart:
    ./scripts/service-remote.sh restart

# Show the PayDirt service status on the host.
[group('service')]
service-status:
    ./scripts/service-remote.sh status

# Tail the last N service log lines on the host (default 50).
[group('service')]
service-logs n="50":
    ./scripts/service-remote.sh logs {{n}}

# --- Family Link (Phase 2 bonus-time grant; IDs/key in ~/.config/paydirt/familylink.env) ---

# One-time headed sign-in to the co-parent Google account; saves the session (chmod 600).
[group('familylink')]
fl-login:
    node --experimental-strip-types scripts/familylink-grant.mjs login

# Grant bonus screen time via the Family Link web API. Exit 2 = session expired, run fl-login.
[group('familylink')]
fl-grant seconds:
    #!/usr/bin/env bash
    set -euo pipefail
    ENV_FILE="$HOME/.config/paydirt/familylink.env"
    if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
    node --experimental-strip-types scripts/familylink-grant.mjs grant "{{seconds}}" "${FL_CHILD_ID:-}" "${FL_DEVICE_ID:-}"

# One-time/idempotent: Node, Playwright browsers, grant script, session, API key on the deploy host.
[group('familylink')]
fl-host-setup browsers="firefox":
    ./scripts/fl-host.sh setup "{{browsers}}"

# Test grant on the deploy host (its own systemd-run scope), using the IDs in familylink.env.
[group('familylink')]
fl-host-grant seconds browser="firefox":
    ./scripts/fl-host.sh grant "{{seconds}}" "{{browser}}"

# Back up PocketBase data (SQLite + storage) to a timestamped directory
[group('maintenance')]
backup:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -f "{{pb}}" ]; then
        printf '\033[0;33mPocketBase binary not found.\033[0m\n'
        exit 1
    fi
    STAMP=$(date +%Y%m%d-%H%M%S)
    OUT="backups/paydirt-${STAMP}"
    mkdir -p "$OUT"
    if curl -sf -o /dev/null http://127.0.0.1:3111/api/health 2>/dev/null; then
        printf '\033[0;33mPocketBase is running — backup may be inconsistent; stop it for a clean snapshot.\033[0m\n'
    fi
    cp -R pocketbase/pb_data "${OUT}/pb_data"
    printf '\033[0;32mBackup written to %s\033[0m\n' "$OUT"

# Copy the host's nightly backup zips (PocketBase built-in, 02:30) to ./backups/host/
[group('service')]
backup-pull:
    ./scripts/service-remote.sh backup-pull

# Restore a pulled ZIP into a disposable local server and verify its ledger.
[group('maintenance')]
[positional-arguments]
restore-drill *args:
    #!/usr/bin/env bash
    set -euo pipefail
    node --experimental-strip-types scripts/restore-drill.mts "$@"

# Go-live step 1: back up, then WIPE the host DB (confirms first); prints a new superuser password
[group('service')]
host-reset:
    ./scripts/service-remote.sh reset-data

# Go-live step 2: create the real household, parents and kids on an empty DB (target: host | local)
[group('service')]
go-live target="host":
    #!/usr/bin/env bash
    set -euo pipefail
    if [ "{{target}}" = "local" ]; then
        export PB_URL=http://127.0.0.1:3111
    else
        source scripts/deploy-host.sh
        remote=$(read_deploy_host "$PWD")
        export PB_URL="http://$(ssh -G "$remote" | awk '$1 == "hostname" {print $2; exit}'):3111"
    fi
    node pocketbase/go-live.mjs

# Mirror local pb_data/updates (APK + OTA from publish-apk/update-publish) to the host
[group('service')]
push-updates:
    ./scripts/service-remote.sh push-updates

# Publish a native APK for Tier 2 auto-update (drop version.json + APK into pb_data/updates).
# Usage: just publish-apk versionCode=2 versionName=1.0.1 apk=apps/mobile/android/app/build/outputs/apk/release/app-release.apk
[group('android')]
publish-apk versionCode versionName apk:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ ! -f "{{apk}}" ]; then
        printf '\033[0;31mAPK not found: {{apk}}\033[0m\n'
        exit 1
    fi
    mkdir -p pocketbase/pb_data/updates
    cp "{{apk}}" pocketbase/pb_data/updates/app-release.apk
    node -e "const fs=require('fs');fs.writeFileSync('pocketbase/pb_data/updates/version.json',JSON.stringify({versionCode:{{versionCode}},versionName:'{{versionName}}',downloadUrl:'/api/updates/apk',publishedAt:new Date().toISOString()},null,2));"
    printf '\033[0;32mPublished APK v{{versionName}} (code {{versionCode}}) → pocketbase/pb_data/updates/\033[0m\n'

# Prepare the next APK version (defaults to patch; use minor or major when appropriate)
[group('android')]
[positional-arguments]
bump-apk-version bump="patch":
    @node --experimental-strip-types apps/mobile/scripts/bump-apk-version.mts "$1"

# Build the release APK, publish it for in-app update (versionCode = git commit count), mirror to the host. Tablets then prompt themselves.
[group('android')]
release-apk:
    #!/usr/bin/env bash
    set -euo pipefail
    just build-apk-release
    code=$(git rev-list --count HEAD)
    name=$(node -p "require('./apps/mobile/app.json').expo.version")
    just publish-apk "${code}" "${name}" apps/mobile/android/app/build/outputs/apk/release/app-release.apk
    just push-updates

# Deploy backend, build + publish APK, and adb-install where reachable; dirty trees warn.
[group('android')]
ship:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -n "$(git status --porcelain)" ]; then
        printf '\033[0;33mUncommitted changes: continuing with the current working tree.\033[0m\n'
        printf '\033[0;33mAPK versions still use the commit count; devices already on this version will not see a new in-app update prompt.\033[0m\n'
    fi
    just update-service
    just release-apk
    APK="apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
    bash scripts/tablet-connect.sh || true
    devices=$(adb devices | awk '$2=="device" && $1 !~ /^emulator/ {print $1}')
    if [ -z "${devices}" ]; then
        printf '\033[0;33mServer updated and APK published. No APKs installed directly: no devices reachable. Tablets can update in-app.\033[0m\n'
        exit 0
    fi
    for d in ${devices}; do
        printf '\033[0;34mInstalling on %s...\033[0m\n' "${d}"
        adb -s "${d}" install -r "${APK}" || printf '\033[0;33m  install failed on %s (will self-update in-app)\033[0m\n' "${d}"
    done
    printf '\033[0;32mShipped.\033[0m\n'

# --- Maintenance ---

# Publish a JS-only OTA update (expo export → pb_data/updates/<ver>/<epoch>/).
# Native/Kotlin changes still need a new APK — this only ships JS/TS/assets.
[group('android')]
update-publish:
    #!/usr/bin/env bash
    set -euo pipefail
    printf '\033[0;34mPublishing OTA update (expo export --platform android)...\033[0m\n'
    node --experimental-strip-types scripts/publish-update.mjs

# Mark the newest published update as rolled back (protocol v1 clients → embedded bundle).
# Pass clear=1 to remove the marker instead: just update-rollback clear=1
[group('android')]
update-rollback clear="0":
    #!/usr/bin/env bash
    set -euo pipefail
    if [ "{{clear}}" = "1" ]; then
        node scripts/rollback-update.mjs --clear
    else
        node scripts/rollback-update.mjs
    fi

# Remove build artifacts, caches, node_modules
[group('maintenance')]
clean: cache-clean
    @printf '\033[0;34mRemoving node_modules and build outputs...\033[0m\n'
    @rm -rf node_modules apps/*/node_modules packages/*/node_modules
    @rm -rf apps/web/out apps/*/dist packages/*/dist
    @find . -name "*.tsbuildinfo" -delete 2>/dev/null || true

# Clear Next.js/.expo/Metro caches
[group('maintenance')]
cache-clean:
    @printf '\033[0;34mClearing build/bundler caches...\033[0m\n'
    @rm -rf apps/web/.next
    @rm -rf apps/mobile/.expo
    # Metro caches live in $TMPDIR on macOS (/var/folders/.../T), /tmp on Linux — clear both.
    @rm -rf "${TMPDIR:-/tmp}"/metro-* "${TMPDIR:-/tmp}"/haste-* /tmp/metro-* /tmp/haste-* 2>/dev/null || true
    @rm -rf /tmp/paydirt-logs
    @printf '\033[0;32mCaches cleared.\033[0m\n'

# Build web app for production (mobile production build requires EAS: eas build)
[group('maintenance')]
build:
    @printf '\033[0;34mBuilding web app...\033[0m\n'
    @pnpm --filter web build

# Sync AGENTS.md ↔ CLAUDE.md
[group('maintenance')]
sync-docs:
    #!/usr/bin/env bash
    if [ -f AGENTS.md ] && [ -f CLAUDE.md ]; then
        if [ AGENTS.md -nt CLAUDE.md ]; then
            cp AGENTS.md CLAUDE.md
            printf '\033[0;32mSynced AGENTS.md -> CLAUDE.md\033[0m\n'
        elif [ CLAUDE.md -nt AGENTS.md ]; then
            cp CLAUDE.md AGENTS.md
            printf '\033[0;32mSynced CLAUDE.md -> AGENTS.md\033[0m\n'
        else
            printf '\033[0;34mBoth docs in sync\033[0m\n'
        fi
    else
        printf '\033[0;33mAGENTS.md and/or CLAUDE.md missing — nothing to sync\033[0m\n'
    fi
