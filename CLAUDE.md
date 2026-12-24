# CLAUDE.md

Guidance for Claude Code when working in this repository.

Array is a Chrome extension (Manifest V3, Chrome 111+) that sorts open tabs into native Chrome tab groups by site, built-in category or user rule, in one click from the popup or automatically from the background worker. Three surfaces: the popup (toolbar icon), the options page (`chrome://extensions` → Details → Extension options, or the popup's settings button) and the MV3 service worker. Vite 8 (Rolldown) + React 19 + strict TypeScript 6.0, Tailwind v4 via `@tailwindcss/vite`, `tldts` 7, `motion` 15 (only React Bits CountUp imports it), Vitest 5, ESLint 10 with typescript-eslint 8, `@types/chrome` 0.3. No backend, no network calls.

## Rules

- TypeScript only: no `.js`/`.jsx`/`.mjs`/`.cjs` files outside `node_modules/` and `dist/` (config files are `vite.config.ts`, `vitest.config.ts`, `eslint.config.ts`). Strict mode plus `noUncheckedIndexedAccess`, `noUnusedLocals`/`Parameters`, `noImplicitReturns`, `erasableSyntaxOnly`; no `any` (use `unknown` + the parsers in `src/utils/parse.ts`).
- All Markdown files use uppercase names (e.g. `CLAUDE.md`, `README.md`).
- The UI follows the **YBZ Design System**; source of truth is `/Users/ybz/Documents/Pro/YBZ-Design-System` (read its `DESIGN.md` before UI work).
- Work on `main` directly; never create branches.
- No GitHub or repo links anywhere in the extension UI. The only credit link is `https://yassine.benzriouil.com` ("Made by YBZ" at the bottom of the options sidebar).
- Never put the author's email address anywhere (code, manifest, docs, backups, commit messages).

## Commands

`verbatimModuleSyntax` is on: use `import type` for type-only imports. `package.json` is `"type": "module"`. There is no path alias; imports are relative.

- `npm run dev` — Vite dev server (default http://localhost:5173). `/` is the popup (`index.html`), `/options.html` the options page. `chrome.*` is missing there, so every util returns its empty/default value (`hasChromeApi`) and the UI renders with no tabs; use it only for layout and styling. A serve-only plugin in `vite.config.ts` answers `/theme-init.js` from `src/theme-init.ts`. The background worker does not run in dev.
- `npm run typecheck` — `tsc -b`: `tsconfig.app.json` (`src/`, types `vite/client` + `chrome`) and `tsconfig.node.json` (the three config files). No output.
- `npm run lint` — `eslint .`, flat config `eslint.config.ts` (loaded through `jiti`): `typescript-eslint` `strictTypeChecked` + `stylisticTypeChecked` (type-aware via `projectService`), React Hooks, react-refresh. Relaxed: numbers allowed in template literals, `||` allowed for strings, async handlers allowed in JSX attributes, arrow-shorthand void expressions allowed.
- `npm test` — `vitest run` (Node environment). Single file: `npx vitest run src/utils/history.test.ts`.
- `npm run build` — `npm run typecheck && vite build` into `dist/` (the build is gated on the type check).
- `npm run preview` — serves `dist/` as a web page (same limits as dev).

TypeScript is pinned to `~6.0.3` because typescript-eslint 8 supports `<6.1.0`; don't bump it past that until typescript-eslint does. `package.json` `allowScripts` denies the `fsevents` install script.

### Load the unpacked extension

1. `npm run build`.
2. `chrome://extensions` → Developer mode → **Load unpacked** → select `dist/`.
3. After a change, rebuild and press the extension's reload icon. Reopening the popup shows popup changes; worker changes (`src/background.ts`) need the reload icon. The worker's console is the "service worker" link on the extension card.

### Release

`dist/` and `*.zip` are git-ignored. A release ships one fixed-name asset, **`Array.zip`**, holding the contents of `dist/` (manifest at the zip root):

```
npm run build
rm -f Array.zip && (cd dist && zip -r ../Array.zip .)
gh release create vX.Y.Z Array.zip   # or: gh release upload vX.Y.Z Array.zip --clobber
```

Bump `version` in both `public/manifest.json` and `package.json` first. Keep the asset name `Array.zip` so download links don't change.

## Types

All in `src/types/`, re-exported from `src/types/index.ts` (import from `'../types'`).

- `settings.ts` — `Settings` (`autoGroupEnabled`, `autoAppendEnabled`, `crossWindow`, `minGroupSize`, `useCategories`, `colorMode: 'auto' | 'none'`, `theme: 'dark' | 'light' | 'system'`, `blocklist`, `rules`, `hasSeenOnboarding`, `periodicGroupingMinutes: number | null`, `tabThresholdNudge: number | null`) and `DEFAULT_SETTINGS` (dark theme, auto-append on, auto-group off, min size 2). `GroupingRule` (`id`, glob `pattern`, `name`, optional `color`, `enabled`). A new user setting goes here first, then into `parseSettings`.
- `tabs.ts` — `GroupColor` (Chrome's nine tab-group colours), `TabGroupData`, `GroupedTabs` (name → tabs), `CategoryDefinition`.
- `history.ts` — `HistoryAction` (`type: 'group' | 'group-all' | 'ungroup'`, `tabIds`, `groupName`/`groupColor`/`groupId` for a single group, `subGroups` for a batch), `HistorySubGroup` (with optional `groupId`), `HistoryState` (`undoStack`, `redoStack`).
- `sessions.ts` — `SessionTab` (`url`, `title`, `groupName`, `groupColor`), `SavedSession`.
- `stats.ts` — `Stats` (`tabsGrouped`, `groupsCreated`, `duplicatesClosed`), `DEFAULT_STATS`, `ActivityLogEntry`.
- `messages.ts` — `BackgroundMessage` (`GROUP_ALL`, `UNDO_LAST`, `SETTINGS_UPDATED` + settings) and `BackgroundResponse` (`{ ok: true } | { ok: false; error }`).
- `tldts-min.d.ts` — declares `tldts/dist/index.esm.min.js` with the package root's types (see Domain parsing).
- Component props are local interfaces or inline types.

## Architecture

### Popup (`index.html` → `src/main.tsx` → `src/App.tsx`)

`App.tsx` holds all popup state; no router or state library. On load it reads `Settings`, the window's tabs (or every normal window of the same incognito state when `crossWindow`), tab groups and undo/redo availability, and derives: groupable buckets (`groupTabsByOrigin`), existing groups with their tabs, duplicates (same URL) and stale tabs (`lastAccessed` over 24 h). It subscribes to `onSettingsChanged`. After every action it reloads from Chrome; nothing grouped is kept in memory. Single-site grouping goes through `ConfirmationPopup` (name + per-tab checklist) then `createTabGroup`; Group all calls `groupManyBuckets`. Group actions (rename, recolour, collapse, close, merge, bookmark all, move to new window, suspend) live in `ExistingGroupCard` and call `tabActions.ts`. Feedback is a `Toast` (`role="status"`) with an optional Undo/Redo action.

### Options page (`options.html` → `src/options/main.tsx` → `src/options/Options.tsx`)

Registered as `options_page` (opens in a full tab). Sections: Overview (lifetime stats + recent activity), General (theme, colour mode, categories, min group size, cross-window), Automation (auto-group, auto-append, periodic interval, tab-count nudge), Rules, Blocklist, Sessions (restore/delete), Backup (export/import JSON). The section is in the URL hash (`#rules` etc., `replaceState` + `hashchange`; unknown hash → Overview). Every edit merges into a ref-held copy of the settings, applies the theme, saves to `chrome.storage.sync`, then sends `SETTINGS_UPDATED` so the worker resyncs its alarm at once. Settings changed elsewhere (popup theme toggle, another device) replace the local copy live; stats/sessions/activity refresh when the tab becomes visible again. Shared row/card pieces are in `src/options/ui.tsx` (`SettingsCard`, `Row`, `EmptyRow`).

### Background service worker (`src/background.ts`)

Chrome stops it after ~30 s idle, so:
- Every listener is registered synchronously at top level; no state is expected to survive a restart (the only in-memory state is the auto-group queue, safe to lose). Listener bodies go through `run(label, task)`, which logs failures instead of swallowing them.
- **Auto-group / auto-append**: `tabs.onUpdated` (`status === 'complete'`) and `tabs.onRemoved` queue the tab per window; each window's batch is debounced 400 ms and processed strictly in order (so two tabs of one site loading together can't both create a group). Per tab, with a fresh snapshot: skip if closed, already grouped, pinned or not `http(s)` (`isAutoGroupableTab`), or the window isn't `normal`; append to an existing same-named group in that window when `autoAppendEnabled`; else, when `autoGroupEnabled`, group all matching ungrouped tabs once they reach `minGroupSize`. Then the threshold nudge badges the ungrouped count when it reaches `tabThresholdNudge`.
- **Context menus** (`array-group-all` on the action, `array-group-this-site` on http(s) pages) are created idempotently: `removeAll` then `create`, under a lock, from `onInstalled` and `onStartup`.
- **Periodic alarm** (`array-periodic-grouping`): `syncPeriodicAlarm` only clears/recreates when the alarm is missing or its period changed (recreating on every wake would keep pushing it back). Runs on install, startup, every worker start, `storage.onChanged` for the settings key, and `SETTINGS_UPDATED`. When it fires it groups every normal window, web pages only.
- **Commands** `group-all` and `undo-last` (declared in the manifest); **messages** are parsed with `parseBackgroundMessage` (unknown → `{ ok: false }`) and answered asynchronously.
- `onStartup` clears undo/redo history: tab ids are not stable across browser restarts.
- Group all from the worker uses `groupManyBucketsDetailed` and throws if any bucket failed (the others stay grouped and undoable).

### Utils layer (`src/utils/`)

- `chromeApi.ts` — `hasChromeApi(...namespaces)`: runtime check that each `chrome.*` namespace exists (`@types/chrome` claims they always do). Every util guards with it, so dev, preview and Vitest don't crash.
- `arrays.ts` — `NonEmptyArray`, `nonEmpty()` (chrome.tabs.group/ungroup need a non-empty tuple), `definedTabIds()`.
- `parse.ts` — narrowing parsers for everything crossing a trust boundary: storage written by any past version, imported backups and runtime messages (`parseSettings` merges field by field over the defaults, `parseStats`, `parseSessions`, `parseHistoryState`, `parseActivityLog`, `parseBackgroundMessage`, `parseBackgroundResponse`, `isRecord`, `isGroupColor`). Malformed entries are dropped, never cast.
- `tabActions.ts` — the raw `chrome.tabs`/`tabGroups`/`windows`/`bookmarks` calls. `createTabGroupDetailed(name, tabIds, color, windowId)` runs under the `tab-groups` lock, drops closed tabs and tabs of a different incognito state, refuses non-normal windows, merges into a same-titled group in the target window, and always passes `createProperties.windowId` (from the worker the "current" window is just the last focused one). Returns `{ groupId, tabIds, windowId }` or null. `bookmarkTabsAsFolder` requests the optional `bookmarks` permission on first use (`ensureBookmarksPermission`, call it straight from the click handler to keep the user gesture) and throws `PermissionDeniedError` if declined. `moveGroupToNewWindow` regroups explicitly in the new window.
- `utils.ts` — `resolveGroupFor(tab, settings)`: blocklist (null) → first enabled rule → built-in category (if `useCategories`) → per-domain group, coloured by `colorForKey` when `colorMode === 'auto'`. `groupTabsByOrigin` skips grouped and pinned tabs and drops buckets under `minGroupSize`. `createTabGroup` and `groupManyBucketsDetailed` (plus the logging wrapper `groupManyBuckets`) group, then push one history action (a batch is one composite action, so one Undo reverses it), bump stats and log activity. Also `findDuplicateTabs`, `findStaleTabs`, `isWebUrl`, `isAutoGroupableTab`.
- `domain.ts` — URL → display label / registrable domain / hostname with `tldts` (`allowPrivateDomains`, so `bbc.co.uk` → `bbc`, `foo.github.io` → `foo`). It deep-imports `tldts/dist/index.esm.min.js`, the prebuilt bundle with packed suffix data: bundling the package's `module` entry emits the suffix trie as huge array literals (utils chunk ~284 kB vs ~146 kB). `src/types/tldts-min.d.ts` types the path.
- `rules.ts` — glob (`*.atlassian.net`) → anchored regex on the hostname, for rules and the blocklist. `categories.ts` — built-in domain → category table. `colors.ts` — `GROUP_COLORS` and the stable `colorForKey` hash.
- `history.ts`, `sessions.ts`, `storage.ts`, `lock.ts` — below. `messaging.ts` — `sendToBackground` (never throws; parses the reply). `theme.ts` — see UI. `format.ts` — `plural(n, word, many?)` for UI copy.

### Storage model (`src/utils/storage.ts`)

- `chrome.storage.sync`: only `array_settings` (roams with the Chrome profile). `SETTINGS_KEY` is exported for `onChanged` listeners; `onSettingsChanged(cb)` returns an unsubscribe.
- `chrome.storage.local`: `array_history` (undo/redo), `array_sessions`, `array_stats`, `array_activity_log` (newest first, capped at 50).
- Every read goes through a parser from `parse.ts`; without `chrome.storage` reads return defaults and writes no-op.

### Locks (`src/utils/lock.ts`)

Popup, options page and worker are separate JS contexts writing the same keys. `withLock(name, fn)` uses the Web Locks API (`navigator.locks`, shared by every context of the `chrome-extension://<id>` origin, names prefixed `array:`), falling back to a per-context promise chain (Vitest/Node). Names in `LOCKS`: `history`, `stats`, `activity-log`, `sessions`, `tab-groups`, `alarms`, `context-menus`. Any read-modify-write of shared state must go through one: use `updateHistoryState`, `updateSessions`, `bumpStats`, `appendActivityLog` rather than get + save.

### History (`src/utils/history.ts`)

Undo and redo stacks of up to 20 actions each in `chrome.storage.local`; a new action clears redo. Entries record the Chrome `groupId` (older entries only have names). `undoLast` / `redoLast` run inside `updateHistoryState` and first prune against a live snapshot (`getLiveTabMap`): undo keeps only tabs still in the group the action made (matched by group id, so a rename doesn't break it; by title for old entries), redo only tabs that still exist and are ungrouped. Actions left with no tabs are discarded on the way, so Undo never silently does nothing. Undo ungroups with `ungroupTabsStrict` (rejects, so a failure isn't recorded as done); redo regroups in each tab's own window and records only what actually regrouped. History is cleared on browser startup.

### Sessions (`src/utils/sessions.ts`)

`captureCurrentSession(name, id)` saves the current window's tabs (falling back to `pendingUrl` for loading tabs) with group title/colour; untitled groups are kept as `""` so they regroup on restore; a group that vanishes mid-capture saves its tabs ungrouped. `restoreSessionDetailed` opens a new window, creates the remaining tabs one by one (a URL Chrome refuses is skipped and reported in `failed`; if the first URL fails a blank window is used and its placeholder tab removed), keeps tab ids index-aligned with the session (`planRestoreGroups`, pure), then recreates each group in that window. Returns `{ windowId, opened, failed }`; the options page uses it to report tabs that could not reopen; `restoreSession` is a wrapper that only logs failures.

### Quota and backups

- `chrome.storage.sync` allows 8 KB per item (`SYNC_QUOTA_BYTES_PER_ITEM`, or the runtime's `QUOTA_BYTES_PER_ITEM`), counted as key + JSON in UTF-8 bytes (`settingsSizeBytes`). `saveSettings` throws `StorageQuotaError` before writing anything oversized; `trySaveSettings` returns `{ ok: false, error }` instead; `validateSettingsSize` returns the user-facing message or null. Large rule lists and blocklists are what hit this.
- Backups: `exportAllData` writes `{ version: BACKUP_VERSION (1), settings, sessions, stats }` (history and activity log are not exported). `parseBackup` validates the whole file without writing: invalid JSON, a non-object, no known keys, a newer `version` and oversized settings all throw user-facing errors; entries are parsed and malformed ones dropped. `importAllData` only writes after it passes, under the sessions/stats locks.

## Manifest (`public/manifest.json`)

Copied verbatim to `dist/` with the rest of `public/`. Edit it directly.

- `action.default_popup` `index.html`; `options_page` `options.html`; `background.service_worker` `background.js` (`type: module`).
- Icons: `icons/icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png` in `public/icons/` (monochrome Array mark; `icon.svg` is the vector version), for both `icons` and `action.default_icon`. The HTML pages use `icon-32.png` as favicon.
- `permissions`: `storage`, `tabs`, `tabGroups`, `contextMenus`, `alarms`. `optional_permissions`: `bookmarks` (requested on first "Bookmark all"; `chrome.bookmarks` only exists once granted). No `activeTab` and no host permissions: `tabs` already exposes every tab's URL.
- `commands`: `group-all` (Ctrl/Cmd+Shift+G), `undo-last` (Ctrl/Cmd+Shift+U).
- `content_security_policy.extension_pages`: `script-src 'self'; object-src 'self'; base-uri 'self'`. No inline scripts, no `eval`, no remote code.
- `minimum_chrome_version` `111`.

### Build entries (`vite.config.ts`)

Four Rolldown inputs: `main` (`index.html`), `options` (`options.html`), `background` (`src/background.ts`) and `theme-init` (`src/theme-init.ts`). `entryFileNames` emits `background` and `theme-init` at the dist root with fixed names (`background.js`, `theme-init.js`), because the manifest and the HTML `<script src>` name those exact paths; everything else is `assets/[name]-[hash].js`. A new top-level page or worker needs an entry here.

## UI

- Design system: YBZ (black, white and greys; no accent colours, gradients, glows or shadows; Apple-HIG feel). Dark by default.
- Tokens: `src/style/ybz-tokens.css` (from `YBZ-Design-System/dist/css/tokens.css`) and `src/style/ybz-theme.css` (from `dist/tailwind/theme.css`) are copied unchanged; never edit them, re-copy to update. `src/style/array.css` holds Array's additions as `--array-*`: the nine `--array-group-<colour>` hues, swatch sizes (`--array-swatch-dot` 8px, `--array-swatch-pick` 20px), popup frame (`--array-popup-width` 380px, `--array-popup-max-height` 600px, Chrome's cap is 800×600), `--array-flap-size`, and the TabCounter tile fixes. `src/index.css` imports Tailwind, resets the default palette (`--color-*: initial`, so no raw Tailwind colours exist), imports the three files, then base styles and shared component classes.
- Tailwind v4 (`@tailwindcss/vite`, no config file; the theme is `ybz-theme.css`'s `@theme inline`, so `.light` switches every utility). Use role classes only: grounds `bg-bg-page`, `bg-surface-chrome`, `bg-surface-card`, `bg-state-hover|active`; edges `border-border-default|subtle|input`, `border-error-border`; text `text-text-primary|secondary|tertiary|muted|ghost|disabled`; `text-icon-active|inactive`; `bg-action-bg`/`text-action-text`, `text-error-text`, `bg-scrim`. Type roles `text-app-title`, `text-headline(-mobile)`, `text-heading`, `text-title`, `text-value`, `text-body`, `text-caption`, `text-label`, `text-micro`; radii `rounded-chip|tab|control|card|card-mobile|pill`; spacing roles (`px-panel-x(-mobile)`, `pt-panel-top(-mobile)`, `gap-stack-*`); one layout breakpoint `md` (768px). Variables via `w-(--array-popup-width)` syntax. No hex values, opacity modifiers or `dark:` variants.
- Shared classes (`index.css`): `btn-primary`, `btn-ghost`, `btn-danger` (outlined, never filled), `btn-sm`, `btn-icon`, `field` (+ `field-sm`), `card`, `micro-label`, `swatch`, `check`.
- Tab-group colours are data, not decoration: they appear only as the small `GroupSwatch` dot/picker next to a group or rule, never as text, button, border or background colour.
- Theme: `Settings.theme` (`dark | light | system`, in `chrome.storage.sync`) is the source of truth; `applyTheme` (`src/utils/theme.ts`) mirrors it to `localStorage.theme`, toggles the `light` class on `<html>`, sets `color-scheme`, and follows the OS live while on `system`. `src/theme-init.ts` reads `localStorage.theme` before first paint; it is a separate entry emitted as `dist/theme-init.js` and loaded by `<script src="/theme-init.js">` in both HTML heads, because the MV3 CSP forbids inline scripts. Keep it free of imports/exports (it must build as a classic script). The popup's sun/moon button flips dark/light (from Auto it picks the opposite of what is on screen); the options page has a Dark / Light / Auto `Segmented`. `useResolvedTheme` reads the class on `<html>`.
- Popup layout: a 380px column, max 600px tall. Fixed header on the chrome surface: mark + "ARRAY", theme / save session / settings icon buttons; the split-flap tab count with a summary line (sites to group, groups, duplicates); one primary **Group all N sites** button (or "Every site is grouped") beside Undo and Redo; Close duplicates / Suspend stale when there are any. Scrolling body: onboarding banner (first run), search, **Ready to group** list (site, tab count, Group), **Your groups** list (`ExistingGroupCard`, expands for actions and colour picker), empty and error states.
- Options layout: from `md` up, a fixed 200px sidebar (`--ybz-size-sidebar`) on the chrome surface with the mark, section nav (icon + label) and the yassine.benzriouil.com credit at the bottom; below `md`, a sticky top bar with a horizontally scrolling section tab row. Content is a section headline with its intro, then `SettingsCard`s of `Row`s (label and help left, control right; stacked under 560px). Controls are `Segmented` radiogroups (also used as On/Off toggles; the system has no switch).
- Icons: `src/components/icons/Icons.tsx`, hand-drawn outline SVGs on a 24px grid, stroke 1.6, round caps, `currentColor`, sizes 14/16/18. `ArrayMark` is the app mark (four tabs, one filled). No icon library, no emoji.
- Motion: only token durations (hover, focus, theme); no springs, lifts or route transitions. Under `prefers-reduced-motion` all transitions and animations drop to 0 and the React Bits pieces render static numbers.
- `ConfirmationPopup` (`src/components/ConfirmationPopup/`) is the one dialog (name a group with a per-tab checklist, name a session): real focus trap, `role="dialog"` + `aria-modal`, Enter confirms, Escape cancels. Reuse it for new confirmations. `ErrorBoundary` wraps the popup.

## React Bits exceptions

Two vendored React Bits components (TypeScript + Tailwind variant, commit `c58b18c`, by David Haz). Each folder has a `NOTICE.txt` with source and licence (MIT + Commons Clause: may be used in the app, not sold or redistributed on its own); keep it. The vendored files are verbatim apart from a header comment, an eslint-disable line and type-only fixes; adapt in the wrappers (and `array.css`), never in the vendored file. `useReducedMotion` (`src/components/reactbits/`) is the shared live media-query hook.

- **SplitFlapText** (popup tab count): `components/reactbits/SplitFlapText/SplitFlapText.tsx`, wrapped by `components/reactbits/TabCounter.tsx`. Numeric charset, `minimal` tiles (no board gradients or shadows), transparent tiles, text colour `var(--ybz-color-text-primary)` so the theme class switches it live, digit font from tokens. Flips on open and when the count changes, then stops. Reduced motion → plain number (`.array-flap-static`). The one popup exception to the motion rules, limited to this number.
- **CountUp** (options Overview stats): `components/reactbits/CountUp/CountUp.tsx` (imports `motion/react`), wrapped by `components/reactbits/StatCount.tsx`: count mode only, from 0 over 1.2 s, colour inherited. `Options.tsx` loads `StatCount` with `React.lazy` inside `Suspense` (fallback: the invisible final number, so layout doesn't shift), so it and `motion` sit in their own chunk and never reach the popup bundle. Reduced motion → plain `toLocaleString()` number.

## File map

```
index.html / options.html   popup and options entries; <script src="/theme-init.js"> in <head>
vite.config.ts              React + Tailwind plugins, 4 Rolldown inputs, fixed root names, dev theme-init plugin
vitest.config.ts            node environment
eslint.config.ts            type-aware flat config
public/manifest.json        MV3 manifest (copied verbatim)
public/icons/               icon-16/32/48/128.png, icon.svg (source mark)
src/
  main.tsx                  popup root (StrictMode + ErrorBoundary)
  App.tsx                   popup
  background.ts             service worker
  theme-init.ts             pre-paint theme (classic script, dist root)
  index.css                 Tailwind, token imports, base, shared classes, reduced motion
  style/                    ybz-tokens.css, ybz-theme.css (copied, never edited), array.css (--array-*)
  types/                    settings, tabs, history, sessions, stats, messages, index, tldts-min.d.ts
  options/                  main.tsx, Options.tsx (sections), ui.tsx (SettingsCard, Row, EmptyRow)
  components/               ConfirmationPopup/, ExistingGroupCard/, GroupSwatch/, Onboarding/,
                            Segmented/, Toast/, icons/Icons.tsx, ErrorBoundary, useResolvedTheme
  components/reactbits/     SplitFlapText/, CountUp/ (vendored + NOTICE.txt), TabCounter,
                            StatCount, useReducedMotion
  utils/                    chromeApi, arrays, parse, lock, storage, history, sessions, tabActions,
                            utils, domain, rules, categories, colors, messaging, theme, format
                            (+ *.test.ts)
```

## Testing

Vitest 5 in a Node environment; tests sit next to the code as `src/utils/*.test.ts`. They cover pure logic: `domain`, `rules`, `colors`, `utils` (bucketing, pinned/blocklist skips, duplicates, stale, `isAutoGroupableTab`), `parse`, `history` (`pruneForUndo`/`pruneForRedo`), `sessions` (`toSessionTabs`, `planRestoreGroups`), `lock` (serialisation and the no-Web-Locks fallback), `format`, `storage` (defaults when `chrome` is missing). Nothing drives a real browser or real `chrome.*`.

`storage.chrome.test.ts` stubs `chrome` with `vi.stubGlobal` using in-memory `sync`/`local` areas whose `get`/`set` each yield to the event loop and `structuredClone` the data, so unlocked read-modify-write sequences interleave and lose updates like the real API. It checks that concurrent `bumpStats`, `appendActivityLog` and `pushHistoryAction` lose nothing (and the 20-entry cap), the 8 KB sync quota (`StorageQuotaError`, nothing written, UTF-8 byte counting, `trySaveSettings`, `validateSettingsSize`), and the backup round trip (exact restore, rejection of bad/foreign/newer/oversized files without writing, malformed entries dropped). Reuse that fake for new storage tests; `vi.unstubAllGlobals()` runs after each test.
