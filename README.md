# WorkHarder Local Tracker (MVP)

Local-only desktop app for personal workday tracking on **macOS Apple Silicon**.

## What This MVP Does

- Start/stop workday sessions manually.
- Restore interrupted sessions after restart with explicit recovery choice.
- Poll active window/app every 5 seconds while session is active.
- Capture screenshots every 3 minutes while session is active.
- Run a built-in Pomodoro timer (25/5/15, long break every 4 cycles).
- Show daily reports (today + previous dates):
  - total tracked / active / idle time
  - session start/end windows
  - screenshot count
  - top applications
  - top browser domains (`browser_unknown` fallback)
  - activity blocks timeline table
- Open today's screenshot folder from the app.
- Keep all data local only (no cloud, no auth, no telemetry).

## Stack

- Electron
- React
- TypeScript
- Vite
- `osascript` (AppleScript via macOS) for active window and browser URL detection
- `screencapture` (macOS native) for screenshot capture
- SQLite via `better-sqlite3` when available, with automatic JSON fallback
- `electron-builder` for macOS arm64 packaging

## Quick Start

### Prerequisites

- macOS on Apple Silicon (M-series)
- Node.js + npm installed

### Install

```bash
npm install
```

### Run in Development

```bash
npm run dev
```

or

```bash
npm run electron:dev
```

### Production Build

```bash
npm run build
```

### Package Local macOS App (Unsigned arm64 zip)

```bash
npm run dist
```

Build output:

- `release/WorkHarder Local Tracker-0.1.0-arm64.zip`

## macOS Permissions Required

The app will run without permissions, but tracking quality will degrade.

1. **Screen Recording** (required for screenshots)
- System Settings -> Privacy & Security -> Screen Recording
- Enable permission for this app/Electron runtime

2. **Accessibility** (needed for richer active-window metadata)
- System Settings -> Privacy & Security -> Accessibility
- Enable permission for this app/Electron runtime

If permissions are missing, the app shows warnings and continues running.

## Local Data Storage

All data is stored under Electron user data path in:

- `app-data/db/tracker.sqlite` (if SQLite available)
- `app-data/db/tracker.json` (fallback store)
- `app-data/screenshots/YYYY-MM-DD/session-<session-id>/HH-mm-ss.png`
- `app-data/logs/app.log`

The exact absolute base path is shown in the app UI under **Local Data Path**.

## Session Recovery Behavior

If the app closes while a workday is active, the session remains open.
On next launch, the app shows:

- **Resume Session** (continues tracking on existing session)
- **Stop Previous Session** (ends interrupted session)

## Known Limitations (macOS)

- Browser URL/domain detection is best-effort and permission/app-dependent.
- Some browsers/windows do not expose URL metadata; these are grouped as `browser_unknown`.
- Screenshot capture fails if Screen Recording permission is denied.
- Browser URL extraction may trigger browser-specific Automation prompts on first use.

## Local Testing Checklist

1. Launch app with `npm run electron:dev`.
2. Click **Start Workday**.
3. Verify status becomes active and elapsed timer increments.
4. Switch between a few apps/windows; verify current active window text updates.
5. Wait at least one screenshot cycle (3 minutes) and confirm files appear in today's session folder.
6. Use Pomodoro start/pause/reset and verify state transitions.
7. Let a Pomodoro segment end and verify desktop notification.
8. Click **Stop Workday** and verify status stops.
9. Verify today report shows tracked/active/idle time and activity blocks.
10. Quit while active, relaunch, and verify recovery prompt appears.
11. Use **Open Today Screenshots Folder** and verify Finder opens folder.

## Troubleshooting (macOS Apple Silicon)

### `npm install` succeeds but SQLite is unavailable

The app automatically falls back to JSON storage. Check logs in `app-data/logs/app.log`.

### Screenshots are not being saved

Grant Screen Recording permission and restart the app.

### Active window details are limited

Grant Accessibility permission and restart the app.

### Packaged app is unsigned and macOS warns on open

This build is intentionally unsigned for local personal usage.
If blocked by Gatekeeper:

1. In Finder, right-click the app and choose **Open**.
2. Confirm open in the security prompt.
3. Or allow it from System Settings -> Privacy & Security.

### `npm run dist` does not generate DMG

This MVP intentionally ships as arm64 zip artifact for simpler local packaging reliability.

## Scripts

- `npm install`
- `npm run dev`
- `npm run electron:dev`
- `npm run build`
- `npm run dist`
- `npm run typecheck`

## Project Structure

- `src/main` - Electron main process, services, trackers, reporting
- `src/preload` - secure IPC bridge
- `src/renderer` - React UI
- `src/shared` - shared IPC channel constants and TypeScript types
- `src/types` - declaration shims for optional/native modules
