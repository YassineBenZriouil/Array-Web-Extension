# Array — New Features & Improvement Ideas

This document catalogs every improvement worth considering for Array, organized by theme. For each idea: what it is, why it matters, and how it would likely be built on top of the current codebase (`src/App.tsx`, `src/utils/utils.ts`, `src/types.ts`, `public/manifest.json`).

---

## 1. Smarter grouping logic

### 1.1 Fix multi-part TLD domain parsing (bug, not just a feature)
`getDomainFromUrl` in `utils.ts` splits the hostname on `.` and grabs `parts[length - 2]` whenever there are more than two parts. This works for `mail.google.com` (→ "google") but breaks for two-part public suffixes: `bbc.co.uk` → parts `[bbc, co, uk]` → returns `"co"`, and `foo.github.io` → returns `"github"` when the real distinguishing part is `foo`. The correct fix is to use a public-suffix-list-aware parser (e.g. the `tldts` or `psl` npm package) to compute the true eTLD+1 registrable domain instead of a positional guess. This is the single highest-value correctness fix in the extension.

### 1.2 User-defined grouping rules
Let users define rules mapping URL patterns (glob or regex) to a group name and color, independent of domain — e.g. `*.atlassian.net` + `*.notion.so` → "Work Docs". This needs a rules editor (likely in an options page, see §4.1), rule storage in `chrome.storage.sync`, and a rule-matching step inserted before the domain fallback in `groupTabsByOrigin`.

### 1.3 Category-based grouping (beyond raw domain)
Ship a built-in mapping of common domains to categories ("Social", "Dev Tools", "Shopping", "Video") so `youtube.com` and `netflix.com` both land in "Entertainment" instead of two separate single-site groups. This is a config table (domain → category) consulted before falling back to the current per-domain bucketing, and should be overridable by the user rules from §1.2.

### 1.4 Cross-window grouping
`getOpenTabs` currently queries `{ currentWindow: true }`, so Array only sees the active window. Add a toggle to scope grouping to "This window" vs "All windows" — `chrome.tabs.query({})` returns tabs across every window, and `chrome.tabs.group` accepts tabs from different windows (Chrome will move them into a single target window's group). This matters a lot for users who work with many windows open at once.

### 1.5 Minimum-tab threshold before suggesting a group
Right now every origin bucket is shown, even a group of exactly one tab, which adds noise for little benefit. Add a configurable threshold (default 2) so singleton origins are hidden from "Can be grouped" — filtered in `groupTabsByOrigin` or with a `.filter` in `App.tsx` before rendering.

### 1.6 Include/exclude list for grouping
Some sites (banking, internal tools) a user may never want auto-grouped or grouped at all. Add a domain blocklist checked in `groupTabsByOrigin`, and separately a way to pin/exclude individual tabs from the current suggestion list without permanently blocklisting the domain.

### 1.7 Merge into an existing Chrome group of the same name
Today, grouping always calls `chrome.tabs.group({ tabIds })` fresh — if a "Youtube" group already exists from a previous session, a new one is created alongside it. Before calling `chrome.tabs.group`, check `chrome.tabGroups.query({ title: name })` and, if found, pass `{ groupId: existingGroup.id, tabIds }` to add into it instead of creating a duplicate.

---

## 2. Automation (background service worker)

Everything below requires adding a background service worker (`background.ts` + `"background": { "service_worker": "background.js" }` in `manifest.json`), since the popup only runs while it's open and can't react to events.

### 2.1 Real-time auto-grouping as tabs open
Listen to `chrome.tabs.onCreated` / `chrome.tabs.onUpdated` (on `status === 'complete'`) in the background worker, compute the tab's origin, and either silently group it or badge the extension icon to prompt the user. This turns Array from a manual cleanup tool into an always-on organizer.

### 2.2 Auto-append new tabs to an already-existing group
If the user already grouped "Github" and opens a new GitHub tab, automatically add it to the existing group (`chrome.tabs.group({ groupId, tabIds: [newTabId] })`) rather than leaving it stray until the next manual "Group" pass.

### 2.3 Keyboard shortcuts
Use the `commands` API in `manifest.json` (e.g. `Ctrl+Shift+G` for "Group All", `Ctrl+Shift+U` for "Undo") so power users never need to open the popup. Requires a `chrome.commands.onCommand` listener in the background worker that calls the same logic currently triggered by the popup buttons.

### 2.4 Right-click context menu integration
Register `chrome.contextMenus` items on tabs/pages — "Group all tabs from this site", "Add this tab to [existing group]" — giving access to grouping without opening the popup at all.

### 2.5 Scheduled/idle-triggered grouping
Use `chrome.alarms` (or `chrome.idle.onStateChanged`) to run grouping automatically every N minutes or when the user goes idle, so tab sprawl gets cleaned up passively during the day rather than requiring the user to remember to click "Group All".

### 2.6 Threshold-triggered nudge
When open (ungrouped) tab count crosses a user-set number (e.g. 15), show a badge count on the toolbar icon or a `chrome.notifications` prompt suggesting "You have 23 ungrouped tabs — clean up now?".

---

## 3. History, undo & sessions

### 3.1 Multi-step undo/redo stack
`lastGroupedTabIds` in `App.tsx` is a single slot — a new grouping action overwrites the previous undo target. Replace it with a stack of `{ action: 'group' | 'ungroup', tabIds, groupId, name }[]` persisted in `chrome.storage.local`, with "Undo" popping the stack and a symmetric "Redo" pushing back onto a redo stack. This also survives the popup closing, unlike current in-memory state.

### 3.2 Named session save/restore
Let a user snapshot the current tab+group layout (URLs, titles, group names/colors) as a named session, stored in `chrome.storage.local`, and restore it later — closing current tabs and reopening the saved set with groups recreated. Useful for "save this research session, close everything, come back to it tomorrow."

### 3.3 Persistent activity log
Keep a small rolling log of grouping actions ("Grouped 5 tabs into 'Reddit' — 2:14pm") shown in a "History" tab of the popup or options page, independent of the undo stack — useful for audit/curiosity rather than reversal.

---

## 4. Settings & personalization

### 4.1 Options page
Add an `options_page` (or `options_ui`) entry in `manifest.json` backed by a second small React root (e.g. `options.html` + `src/options/Options.tsx`) for everything that shouldn't live in the cramped popup: rules editor (§1.2), blocklist (§1.6), auto-group toggle (§2.1), theme, and data export/import (§7.2). All settings persist via `chrome.storage.sync` so they follow the user's Chrome profile across machines.

### 4.2 Custom group colors
`chrome.tabGroups.update` accepts a `color` field (`"grey" | "blue" | "red" | "yellow" | "green" | "pink" | "purple" | "cyan" | "orange"`) that `createTabGroup` in `utils.ts` never sets today, so Chrome just assigns an arbitrary color. Let the user pick a color per rule/category, or auto-assign a stable color per domain (hash the domain name to one of the 9 available colors) so the same site always gets the same color across sessions.

### 4.3 Light mode / theme toggle
The README already brands Array as having "a sleek, dark-mode interface" with no alternative — add a light theme and a toggle, using CSS variables in `App.css`/`index.css` switched via a `data-theme` attribute, persisted in `chrome.storage.local`.

### 4.4 Localization (i18n)
All strings are hardcoded English JSX text. Move them into `_locales/<lang>/messages.json` using Chrome's built-in `chrome.i18n` + `__MSG_key__` manifest substitution, unlocking non-English users without a UI rewrite.

### 4.5 Group naming preferences
Options to control default group names: raw domain ("youtube"), capitalized ("Youtube", current behavior), full hostname, or a user template with an emoji prefix (e.g. "📺 Youtube").

---

## 5. Popup UI/UX enhancements

### 5.1 Show tab favicons and titles in each group card
`groupedTabs` already carries full `chrome.tabs.Tab` objects (with `.favIconUrl` and `.title`), but the UI only ever renders the origin name and a count. Expanding each `group-card` to a collapsible list of its tabs (favicon + title) lets users verify what's about to be grouped and deselect individual tabs before confirming.

### 5.2 Per-tab opt-out before confirming a group
Extend `ConfirmationPopup` (or the expanded card from §5.1) with checkboxes so a user can uncheck one or two tabs from a suggested group before hitting Confirm, instead of all-or-nothing per origin.

### 5.3 Search/filter across open tabs
A small search box at the top of the popup that filters `groupedTabs` by title/URL substring — handy once someone has 15+ origin buckets and just wants to jump to/act on one.

### 5.4 Manage existing groups, not just create new ones
Currently the popup only ever shows *ungroupable* tabs (`tab.groupId === -1`). Add a second section listing existing tab groups in the window with inline actions: rename, recolor, collapse/expand, close entire group, or merge two groups — using `chrome.tabGroups.query`/`.update` and `chrome.tabs.query({ groupId })`.

### 5.5 Toast notifications instead of blocking modals for "Group All"
The "Group All Tabs?" confirmation is a full blocking overlay for what's often a low-risk, easily-undoable action. Consider a lighter-weight inline confirm (button becomes "Click again to confirm" for 3 seconds) or a dismissible toast with an "Undo" action baked in, reducing clicks for the common case while keeping the modal for the rename flow where typing matters.

### 5.6 Accessibility pass
`ConfirmationPopup` traps no focus, sets no `role="dialog"`/`aria-modal`, and buttons have no `aria-label` beyond visible text. Add proper focus trapping, `Escape`-to-close (already partially done via manual listeners — could be replaced by the native `<dialog>` element), and ARIA roles throughout so screen reader users can drive the extension.

### 5.7 First-run onboarding
A one-time lightweight walkthrough (3 short slides or a highlighted tooltip) on first install explaining what "Group" vs "Group All" do and that Undo exists, stored via a `hasSeenOnboarding` flag in `chrome.storage.local`.

### 5.8 Loading and empty/error states
`loadTabs` has no loading indicator, and failures inside `chrome.tabs.query`/`chrome.tabs.group` are either silently swallowed or only `console.error`'d (see `ungroupTabs`). Add a small spinner while tabs load and a visible inline error state (with retry) instead of a console-only failure when a grouping/ungrouping call rejects.

---

## 6. Extended tab management (beyond grouping)

### 6.1 Duplicate tab detection and cleanup
Scan `getOpenTabs()` results for repeated URLs and offer a one-click "Close 4 duplicate tabs" action — a natural companion feature since it's the same tab-scanning code path as grouping.

### 6.2 Bulk actions on a group
Once tabs are grouped, offer: close all tabs in a group, bookmark all tabs in a group as a folder (`chrome.bookmarks.create` per tab under a new folder named after the group), or move an entire group to a new window (`chrome.tabs.move` with `windowId: chrome.windows.WINDOW_ID_NONE`-style "new window" semantics, or `chrome.tabGroups.move`).

### 6.3 Tab discarding for memory savings
For groups the user collapses/doesn't touch for a while, offer "Suspend inactive tabs in this group" using `chrome.tabs.discard(tabId)` — frees memory without closing the tab, and Chrome reloads it on next focus. Pairs naturally with §3.3's activity log to know what's "inactive."

### 6.4 Stale-tab surfacing
Tabs untouched for a long time (`tab.lastAccessed` age) could be surfaced in their own "Stale — consider closing" section, separate from the origin-based groups, using the same `getOpenTabs` data already being fetched.

---

## 7. Sync, backup & portability

### 7.1 Cross-device settings sync
Move rules (§1.2), blocklist (§1.6), color preferences (§4.2), and theme (§4.3) into `chrome.storage.sync` (already partially scaffolded — `storage` permission is already declared in `manifest.json` but nothing uses it yet) so they follow the signed-in Chrome user across machines.

### 7.2 Export/import configuration and sessions as JSON
A button in the options page to export all Array settings + saved sessions (§3.2) as a downloadable JSON file, and import it back in — useful for backup, or moving to a new machine before sync kicks in.

---

## 8. Insights & stats

### 8.1 Lightweight usage stats
Track and display simple counters — total tabs grouped, groups created, tabs closed via dedup — stored in `chrome.storage.local` and shown in a small "Stats" section of the popup or options page. Purely local, no telemetry leaves the device (keeps with the README's "Privacy First" claim).

### 8.2 "Tab health" summary
On popup open, show a one-line summary like "42 open tabs · 6 origins · 3 duplicates" above the group list, giving an at-a-glance read before deciding whether to act.

---

## 9. Technical/code-quality improvements

### 9.1 Automated tests for the pure logic
`groupTabsByOrigin` and `getDomainFromUrl` in `utils.ts` are pure functions with no `chrome.*` dependency in their core logic and are currently untested (no test runner is configured at all). Adding Vitest and unit-testing domain parsing edge cases (multi-part TLDs, IP-address URLs, `chrome://` and `file://` URLs, ports, punycode) would catch bugs like §1.1 before they ship.

### 9.2 Type-safe message passing if a background worker is added
Once §2's background service worker exists, popup ↔ background communication (`chrome.runtime.sendMessage`) should use a small discriminated-union message type defined once in `src/types.ts` and shared by both sides, rather than untyped string/object messages.

### 9.3 Permission review
`manifest.json` requests `"tabs"` (broad access, needed for URLs across all tabs to compute origins) alongside `"activeTab"` (redundant once `"tabs"` is granted). Worth documenting *why* `"tabs"` is required (a `Group` button needs every open tab's URL up front, not just the active one) since it's the kind of broad permission that Chrome Web Store review and privacy-conscious users will question — this is a docs/justification task, not a code change, but worth doing before wider distribution.

### 9.4 Error boundaries and defensive rendering
`App.tsx` has no React error boundary — an unexpected exception during `loadTabs` or a `chrome.*` call would blank the popup with no feedback. Wrapping the app in a minimal error boundary that shows "Something went wrong, click to retry" avoids a silently dead popup.

---

## 10. Distribution & reach

### 10.1 Cross-browser support (Firefox, Edge)
The manifest already targets MV3, which Firefox now also supports (with some API differences, notably `browser.*` vs `chrome.*` namespacing and slightly different `tabGroups` support). Using `webextension-polyfill` and gating tab-group-specific code (Firefox lacks native tab groups as of MV3 parity) would let Array ship as a Firefox add-on with graceful degradation (e.g. fall back to just reordering/highlighting tabs by origin instead of native grouping).

### 10.2 Chrome Web Store listing readiness
Beyond code: a privacy policy page (required by the Store once any permission beyond the bare minimum is used), promotional screenshots showing the grouping flow, and a changelog convention (`CHANGELOG.md` + version bump discipline in `public/manifest.json`) for update review notes.

---

## Suggested prioritization

If picking a next batch of work, the highest leverage/lowest effort items are:

1. **§1.1** domain-parsing bug fix — correctness, tiny diff.
2. **§4.2** group colors — `chrome.tabGroups.update` already accepts `color`, just unused.
3. **§3.1** multi-step undo — closes an obvious gap in existing undo UX.
4. **§4.1** options page + `chrome.storage.sync` — unlocks nearly every other settings-dependent feature (§1.2, §1.6, §2.1, §4.3) as follow-ups.
5. **§2.1/§2.3** background worker + keyboard shortcut — turns Array from "manual cleanup tool" into "ambient organizer," the biggest product-level leap on this list.
