# PayDirt

*Do. The. Thing.*

A self-hosted family chore tracking app. Parents assign chores; kids complete them on Android devices and mark them done; parents approve. Rewards are virtual currency (**parentBucks**) that kids spend on screen time (configured Family Link automation or manual grants), bank toward thresholds, or exchange for physical goods. Built for one household, published as a showcase — not a hosted service.

## Tech Stack

- **apps/web** — Next.js parent dashboard; follow the [generated Next.js guidance](apps/web/AGENTS.md) for this workspace
- **apps/mobile** — Expo (React Native) + react-native-paper (Material Design 3); single binary, role-gated parent/kid views; no Google Play Services dependency (runs on GrapheneOS / LineageOS)
- **packages/shared** — shared TypeScript types, API clients, business logic, validation
- **pocketbase/** — PocketBase backend (auth, SQLite, real-time, file storage, JS hooks for business logic). Binary downloaded separately; [pb_hooks/](pocketbase/pb_hooks) and [pb_migrations/](pocketbase/pb_migrations) are version-controlled. Setup details: [pocketbase/README.md](./pocketbase/README.md)
- **ntfy** — all push notifications (no FCM); public ntfy.sh for now, self-hosted on VPS later

## Project Structure

```
paydirt/
  apps/
    web/            # Next.js parent dashboard
    mobile/         # Expo RN — parent + kid views
  packages/
    shared/         # types, API clients, business logic
  pocketbase/
    pb_hooks/       # JS business logic (currency math, threshold checks)
    pb_migrations/  # schema as code
  docs/             # data model, deployment, device testing, ledger
```

## Development

Run `just` with no arguments for a scenario-based cheat sheet ("I want to do
X → run Y"). It covers: first-time setup, day-to-day Expo+emulator dev, live
Expo dev mode on a real phone, an already-installed APK that just needs the
backend + web dashboard reachable, and shipping a release build. `just --list`
shows every recipe (grouped); the commands below are the ones used outside
those scenarios:

```bash
just seed              # seed test household/users/chores (server must be RUNNING)
just reset-db          # wipe + rebuild empty DB (server must be STOPPED)
just test               # all workspace tests (unit; no server needed)
just test-integration  # live API/hook tests (needs running, seeded PB)
just test-e2e           # Playwright dashboard tests (needs running, seeded PB)
just verify-ledger      # recompute balances from currency_transactions, diff vs. cache (needs running PB)
just update-service     # deploy to the always-on host (bb); see docs/DEPLOYMENT.md
just ship               # deploy backend + build/publish APK + adb install where reachable; warns on uncommitted files
just release-apk        # just the APK build + publish for in-app update
just backup-pull       # copy the host's nightly backups here (also: push-updates, host-reset, go-live)
just lint               # lint all workspaces
just typecheck          # type-check all workspaces (tsc --noEmit)
```

Native bank and conversation component integration tests boot a separate disposable
PocketBase and run with both integration recipes. Ordinary `just test` needs no
running backend or PocketBase binary.

For the live test targets, start the backend with notifications muted so test
runs don't blast the real ntfy.sh topics: `NTFY_DISABLED=1 just dev-pb`, then
`just seed`.

Run `just test-all` in a normal terminal when a sandbox blocks browser launch,
ports, or file responses. For macOS watcher failures, use
`WATCHPACK_POLLING=true PAYDIRT_E2E_WEBPACK=1 just test-all`. Its
`PB_TEST_DB` fixture path is supplied only for the disposable database; never
point it at production. Household calendar behavior uses the timezone in
Household preferences (default `America/Los_Angeles`), not the host clock.

CI (GitHub Actions, [.github/workflows/ci.yml](.github/workflows/ci.yml)) runs `just lint`, `just
typecheck`, and `just test` on pushes to `main` and on PRs. Integration + e2e run via
`just test-all` (self-contained — boots its own ephemeral PocketBase) gated
behind `workflow_dispatch`, since they're slower and don't need to run on
every push. `just test-all` also runs `just verify-ledger` against the
ephemeral instance. Delivery-override browser checks use its queue-enabled
disposable backend; no Google worker runs. Standalone E2E setup must enable
`FL_AUTOMATION_ENABLED` with a private `FL_QUEUE_DIR` and leave the worker stopped.
Use `bash scripts/prepare-test-hooks.sh NEW_DIRECTORY` for the disposable hooks:
it adds the superuser-only receipt fixture and disables periodic receipt import
so the browser proves foreground refresh. Never load `pocketbase/test_hooks` in production.

Test data: `just seed` (idempotent) populates a "Test Family" household with two
parents, two kids, chores, and sample activity. It talks to the running server's
API. For a clean, ledger-consistent slate: stop the server, `just reset-db`,
start the server, then `just seed`. All seeded logins use password `password123`:
`parent1@test.local`, `parent2@test.local`, `child1@test.local`, `child2@test.local`.

PocketBase binary is not committed — run `just pb-download` (falls back to Homebrew on macOS if [GitHub Releases](https://github.com/pocketbase/pocketbase/releases) has none available — see [ROADMAP.md](ROADMAP.md)'s Known Issues) into [pocketbase/](pocketbase).

## Toolchain notes (non-obvious)

- **Node** via asdf (`.tool-versions` → nodejs 26.4.0). **pnpm** via corepack; if `pnpm` isn't found after enabling, run `asdf reshim nodejs`. Note: Node 26+ doesn't bundle corepack — run `npm install -g corepack && corepack enable && asdf reshim nodejs` once after installing a new Node version.
- **`node-linker=hoisted`** (in `.npmrc`) is required — React Native / Expo's Metro bundler assumes a flat `node_modules`, and pnpm's default symlinked layout breaks resolution of transitive deps (`@babel/runtime`, `expo-modules-core`).
- **React is pinned to 19.2.3 workspace-wide** via `pnpm.overrides` (root `package.json`). Expo SDK 57 needs that exact version; without the override, hoisting mixes React versions and Next's prerender fails with a null `useContext`.
- **`@paydirt/shared`** is consumed as TypeScript source (no build step). Imports are extensionless so vitest, Next/webpack, and Metro all resolve them. Next transpiles it via `transpilePackages`.
- The PostToolUse hook syncs `AGENTS.md` → [CLAUDE.md](CLAUDE.md); edit **AGENTS.md**, not CLAUDE.md.

## Key Concepts

- **Roles**: One mobile app binary; parent vs. child determined at login. Parents also use the web dashboard.
- **parentBucks**: Virtual currency earned on parent-approved chore completion. Configurable reward per chore. Spent via request → parent approval → deduction.
- **Race mechanic**: a chore assignable to multiple kids; first one approved wins the reward.
- **Simplified mode**: per-child UI toggle — larger tap targets, icon-heavy, minimal reading. Default on for the youngest (age 6); standard UI for the 11-year-old.
- **Inline edit panels (web + mobile)**: any edit-in-place form shows a header naming what is being edited (e.g. 'Editing Kid 1's settings') with Save/Cancel pinned at the top, never only at the bottom, so the controls don't move as the panel grows. Web: use `EditHeader` in [Dashboard.tsx](apps/web/app/components/Dashboard.tsx). Kid settings use `SettingsSection` (web and mobile), which shows the current value and allows one editor at a time.
- **Parent parity**: every parent-facing capability ships on both web and mobile in the same change, or the gap is logged in [ROADMAP.md](ROADMAP.md) (*Parent parity*). Kid surfaces are mobile-only by design.
- **No Google**: Stack deliberately avoids Play Services. ntfy over FCM, PocketBase over Firebase.
- **Family Link automation** (Phase 2, in progress): bonus time is granted through the Family Link web API from a copied Google session (`just fl-*` recipes; host setup in [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md#family-link-grants)). The Accessibility Service path is shelved; see [ROADMAP.md](ROADMAP.md).

When a roadmap item or parity gap is finished, move it to [docs/ledger/ROADMAP_SHIPPED.md](docs/ledger/ROADMAP_SHIPPED.md) (index line + full entry) in the same change; don't wait for an audit. [ROADMAP.md](ROADMAP.md) is the authoritative source for phase and status; [FEATURES.md](FEATURES.md) tracks scope. The original design scratchpad (rationale + alternatives, archived 2026-08-10) is at `~/.claude/plans/archive/paydirt-plan.md` — codename was "choregalore".
