# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Array is a Chrome extension (Manifest V3) that groups a window's (or all windows') open tabs into native Chrome tab groups by website origin, category, or user-defined rule (e.g. all `youtube.com` tabs into a "Youtube" group). It has three surfaces: the popup (toolbar icon click), an options page (`chrome://extensions` → Details → Extension options), and a background service worker that runs automation (auto-grouping, keyboard commands, context menus, alarms) even when neither UI is open.

## Commands

- `npm run dev` — Vite dev server (useful for iterating on popup/options UI in a normal browser tab; `chrome.*` APIs are unavailable there, see below)
- `npm run build` — type-checks via `tsc -b` then builds with Vite into `dist/`
- `npm run lint` — ESLint over the whole repo
- `npm run test` — runs the Vitest suite once (pure-logic unit tests only; nothing exercises real `chrome.*` APIs)
- `npm run preview` — preview the production build

Run a single test file with `npx vitest run src/utils/domain.test.ts`, or `npx vitest` (watch mode) while iterating.

### Loading and testing the extension in Chrome

1. `npm run build`
2. In Chrome, go to `chrome://extensions`, enable Developer mode, "Load unpacked", select the `dist/` folder.
3. After code changes: re-run `npm run build`, then click the reload icon for the extension on `chrome://extensions`. Reopen the popup to see popup changes; for background-worker changes (`src/background.ts`), the reload icon is what actually restarts the service worker — just reopening the popup is not enough.

`public/manifest.json` and `public/logo.png` are copied verbatim into `dist/` by Vite's static `public/` handling — edit `public/manifest.json` directly for manifest changes (permissions, icons, commands, version, etc.).

### Build entry points

`vite.config.ts` defines three Rollup inputs: `index.html` (popup), `options.html` (options page), and `src/background.ts` (service worker, forced to output as `background.js` at the dist root via a custom `entryFileNames` fn, since Chrome expects the exact path named in `manifest.json`'s `background.service_worker`). If you add a fourth top-level HTML/worker entry point, it needs a new entry in that `input` map or Vite won't build it.

## Architecture

### Popup (`index.html` → `src/main.tsx` → `src/App.tsx`)

`App.tsx` holds all popup state and orchestrates the grouping flow — there is no routing or global state library. On mount it loads `Settings` (see below), queries tabs, and derives: groupable buckets, existing Chrome tab groups (with their member tabs), duplicate tabs (same URL), and stale tabs (untouched >24h). It renders, in order: an onboarding banner (first run only), a tab-health summary line, a search box that filters both the "existing groups" and "can be grouped" sections, action buttons (Group All / Undo / Redo / close-duplicates / suspend-stale / save-session), the existing-groups management list (`ExistingGroupCard` — rename/recolor/collapse/close/merge/bookmark-all/move-to-new-window/suspend), and the groupable-origin list (`group-card` → `Group` button → `ConfirmationPopup`).

Grouping a single origin or "Group All" both end up calling into `src/utils/utils.ts`, then `loadAll()` re-fetches everything from the live tab list — there is no separate "grouped state" kept in memory beyond what Chrome reports and what's in `chrome.storage`.

### Options page (`options.html` → `src/options/main.tsx` → `src/options/Options.tsx`)

Registered via `manifest.json`'s `options_page`. Edits the persisted `Settings` object (automation toggles, min group size, cross-window mode, theme, color mode, blocklist, custom rules, periodic-grouping interval, threshold nudge), manages saved sessions and shows stats/activity log, and exports/imports the whole `chrome.storage` payload as JSON. Every settings change is written via `saveSettings` and also pushed to the background worker with a `SETTINGS_UPDATED` message so it can resync its `chrome.alarms` schedule immediately rather than waiting for the next `storage.onChanged` tick.

### Background service worker (`src/background.ts`)

Runs independently of both UIs. Responsibilities: auto-group/auto-append tabs as they finish loading (`chrome.tabs.onUpdated`, gated by `Settings.autoGroupEnabled` / `autoAppendEnabled`), badge the toolbar icon once ungrouped tabs cross `Settings.tabThresholdNudge`, a `chrome.contextMenus` entry for "group all" (action context) and "group this site" (page context), `chrome.commands` keyboard shortcuts (`group-all`, `undo-last`, declared in `manifest.json`), and a `chrome.alarms`-driven periodic re-group (`Settings.periodicGroupingMinutes`). It also answers `chrome.runtime.sendMessage` calls from the popup/options page (`GROUP_ALL`, `UNDO_LAST`, `SETTINGS_UPDATED` — typed in `src/types.ts` as `BackgroundMessage`/`BackgroundResponse`, sent via `src/utils/messaging.ts`).

### Core logic layer (`src/utils/`)

- **`tabActions.ts`** — the only file that calls raw `chrome.tabs`/`chrome.tabGroups`/`chrome.bookmarks`/`chrome.windows` methods directly (query, group, ungroup, close, discard, bookmark-as-folder, move-to-new-window, rename/recolor/collapse/close/merge a group). `createTabGroupRaw` merges into an existing same-named group instead of creating a duplicate, by looking it up via `findExistingGroupByName` first.
- **`utils.ts`** — the orchestration layer built on top of `tabActions.ts`. `resolveGroupFor(tab, settings)` decides a tab's destination group name+color by checking, in order: blocklist (bail out), custom rules (`rules.ts`), built-in categories (`categories.ts`, if `Settings.useCategories`), then a plain per-domain bucket colored via a stable hash (`colors.ts`). `groupTabsByOrigin` buckets a tab list with that resolver and drops buckets under `Settings.minGroupSize`. `createTabGroup` (single bucket) and `groupManyBuckets` (multiple buckets, e.g. "Group All") both create/merge the group(s) *and* record one undo/redo-able `HistoryAction`, bump `Stats`, and append an activity-log entry — `groupManyBuckets` records the whole batch as **one** composite action so a single Undo reverses all of it.
- **`domain.ts`** — URL → domain-label parsing, built on `tldts` (`getDomain`, `getDomainWithoutSuffix`) rather than a naive `hostname.split('.')`, specifically so multi-part public suffixes (`bbc.co.uk`, `foo.github.io`) resolve correctly.
- **`rules.ts`** — glob-style pattern matching (`*.atlassian.net`) for both custom grouping rules and the blocklist.
- **`categories.ts`** / **`colors.ts`** — the built-in domain→category table and the deterministic domain→color hash (so the same domain always gets the same Chrome tab-group color across sessions).
- **`history.ts`** — the undo/redo stack (`chrome.storage.local`, capped at 20 entries each way). `undoLast` ungroups the action's tab IDs; `redoLast` recreates either the single group or every `HistorySubGroup` of a composite action.
- **`sessions.ts`** — capture the current window's tabs+groups as a named `SavedSession`, and restore one into a fresh window later.
- **`storage.ts`** — typed wrappers around `chrome.storage.sync` (settings, so they roam with the signed-in Chrome profile) and `chrome.storage.local` (undo/redo stack, sessions, stats, activity log — all local-device-sized data), plus JSON export/import of the lot.
- **`theme.ts`** — applies `Settings.theme` (`dark`/`light`/`system`) by setting `document.documentElement.dataset.theme`; CSS vars for both themes live in `src/index.css` under `:root[data-theme='dark'|'light']`.

All of the above guard on `typeof chrome === 'undefined'`/missing sub-APIs so nothing crashes when rendered outside the extension context (e.g. `npm run dev` in a plain browser tab, or Vitest under Node).

### Shared types (`src/types.ts`)

`Settings` (+ `DEFAULT_SETTINGS`) is the single persisted configuration object read/written by the popup, options page, and background worker alike — when adding a new user-facing toggle, it goes here first. `GroupingRule`, `CategoryDefinition`, `HistoryAction`/`HistorySubGroup`, `SavedSession`, `Stats`, and the `BackgroundMessage`/`BackgroundResponse` discriminated unions are also defined here so all three surfaces agree on shape.

### `ConfirmationPopup` (`src/components/ConformationPopUp/ConfirmationPopup.tsx`)

Shared modal used for: naming a new group (with an optional per-tab checklist to exclude specific tabs before confirming) and naming a saved session. Implements a real focus trap and `role="dialog"`/`aria-modal` — when adding new confirmation flows, reuse this component rather than another blocking overlay.

### Permissions

`public/manifest.json` requests `storage`, `tabs`, `tabGroups`, `contextMenus`, `alarms`, `bookmarks` — no `activeTab` (dropped as redundant once `tabs` is granted, since grouping needs every open tab's URL up front, not just the active one).
