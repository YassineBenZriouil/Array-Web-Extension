<div align="center">

<img src="docs/media/icon.png" alt="Array icon" width="112" height="112" />

# Array

**Sort a window full of tabs into tidy tab groups in one click.**

A Chrome extension that groups your open tabs by site, by category or by rules you write, and can keep doing it on its own in the background.

<p>
  <img alt="React 19 and TypeScript" src="https://img.shields.io/badge/React_19-TypeScript-111111?style=flat-square" />
  <img alt="Vite 8" src="https://img.shields.io/badge/build-Vite_8-111111?style=flat-square" />
  <img alt="Chrome Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest_V3-111111?style=flat-square" />
  <img alt="No backend" src="https://img.shields.io/badge/backend-none-111111?style=flat-square" />
  <img alt="Dark and light" src="https://img.shields.io/badge/dark_%26_light-themes-111111?style=flat-square" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/style-Tailwind_4-1d1d1f?style=flat-square" />
</p>

**[Website](https://array.benzriouil.com)** · [Highlights](#highlights) · [Features](#features) · [See it in action](#see-it-in-action) · [Install](#install) · [Privacy](#privacy) · [Development](#development) · [Architecture](#architecture) · [Tech stack](#tech-stack)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/media/hero-light.png" />
  <img src="docs/media/hero-dark.png" alt="Array's options page on the Overview section, with 1,284 tabs grouped, 312 groups made and recent activity, next to the popup showing 18 open tabs, a Group all 4 sites button and the sites ready to group" width="100%" />
</picture>

</div>

<br />

Array is a Manifest V3 extension for Chrome, Brave, Edge and Arc. Open the popup and it shows how many tabs you have, which sites have enough tabs to group, and the groups you already have. Group one site at a time and pick exactly which tabs go in, or press **Group all** and every site gets its own named, coloured Chrome tab group. Every action can be undone. Turn on automation and new tabs join their group as they load, without opening the popup at all. Everything runs on your device.

<br />

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>One click, every site</h3>
      <b>Group all</b> puts every site with two or more tabs into its own native tab group, named after the site and given a stable colour. Pinned tabs and tabs already in a group are left alone.
    </td>
    <td width="50%" valign="top">
      <h3>Undo anything</h3>
      Undo and Redo keep the last 20 actions. A whole Group all is one step, so one Undo puts every tab back where it was.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Your own rules</h3>
      Send <code>*.atlassian.net</code> to a group called Work, or let built-in categories (Social, Dev Tools, Shopping, Work Docs, Email, Entertainment) bundle related sites together.
    </td>
    <td valign="top">
      <h3>Works on its own</h3>
      Auto-group new tabs as they finish loading, add them to a group that already has their name, regroup on a timer, or use the keyboard shortcuts and right-click menu.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Manage the groups you have</h3>
      Rename, recolour, collapse, merge, bookmark, suspend, close or move a group to a new window, right from the popup.
    </td>
    <td valign="top">
      <h3>Sessions and cleanup</h3>
      Save a window's tabs and groups by name and restore them later. Close duplicate tabs and suspend tabs you haven't touched in a day to free memory.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <h3>Calm in dark and light</h3>
      Built on the YBZ Design System: black, white and greys, Apple-HIG spacing and the system typeface. Tab-group colours only appear as small dots next to a group. The tab count flips into place like a split-flap board (React Bits SplitFlapText) and the overview numbers count up (React Bits CountUp). Choose Dark, Light or Auto.
    </td>
  </tr>
</table>

<br />

## Features

### The popup

- **Tab count** for the current window (or all windows), with how many sites are ready to group, how many groups you have and how many duplicates there are.
- **Group all N sites** in one click, with **Undo** and **Redo** beside it.
- **Ready to group**: each site with enough tabs, its tab count and a **Group** button. Grouping one site opens a dialog where you name the group and untick any tabs you want to leave out.
- **Your groups**: every group in the window with its colour and tab count. Open one to pick a colour, collapse it in the tab strip, merge it into another group, bookmark all its tabs into a folder, move it to a new window, suspend its tabs or close them.
- **Close duplicates** and **Suspend stale** (tabs not used for 24 hours) when there are any.
- **Search** across sites and groups, **save the window as a session**, and switch between dark and light from the header.
- A short welcome banner the first time you open it.

### Automation

- **Auto-group** new tabs as soon as they finish loading, once a site reaches your minimum group size.
- **Join existing groups**: a new tab goes straight into the group that already has its name (on by default).
- **Regroup every N minutes** with a timer, for every normal window.
- **Badge after N tabs**: the toolbar icon shows how many tabs are ungrouped once there are this many.
- **Right-click menu**: *Group all tabs in this window* on the toolbar icon, *Group tabs from this site* on any web page.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+G` (`Cmd+Shift+G` on Mac) | Group all tabs in the current window |
| `Ctrl+Shift+U` (`Cmd+Shift+U` on Mac) | Undo the last grouping action |

Change them at `chrome://extensions/shortcuts`.

### Settings page

- **Overview**: tabs grouped, groups made and duplicates closed so far, plus recent activity.
- **General**: theme (Dark, Light, Auto), colour mode (a colour per site, or none), built-in categories, smallest group size, this window or all windows.
- **Automation**: the switches above.
- **Rules**: map a site pattern (`*.atlassian.net`, `notion.so`) to a group name and colour. Rules can be turned off without deleting them; the first enabled match wins.
- **Blocklist**: sites Array never groups.
- **Sessions**: restore or delete saved sessions. A restore opens a new window and rebuilds the groups.
- **Backup**: export your settings, sessions and stats to a JSON file and import them again. Imports are checked in full before anything is written.

<br />

## See it in action

<div align="center">
  <a href="docs/media/demo.mp4"><img src="docs/media/demo.gif" alt="A walkthrough of the popup: the tab count flips to 18, Github is grouped through the Name this group dialog, Group all makes 3 more groups, Undo puts them back, and the Docs group opens to show its colour, merge and tab actions" width="380" /></a>

  <sub>About 17 seconds: the split-flap count, grouping one site, Group all, Undo and a group's controls. Also available as <a href="docs/media/demo.mp4">MP4</a>.</sub>
</div>

<br />

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/popup-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/media/popup-light.png" />
        <img src="docs/media/popup-dark.png" alt="The popup: 18 open tabs, 4 sites to group, 3 groups and 1 duplicate, a Group all 4 sites button, then Github, Youtube, Stackoverflow and Notion ready to group" width="100%" />
      </picture>
      <br /><b>Popup.</b> What can be grouped, and one button to do it.
    </td>
    <td width="33%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/popup-dialog-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/media/popup-dialog-light.png" />
        <img src="docs/media/popup-dialog-dark.png" alt="The Name this group dialog for Github, with the name field and a checklist of its 3 tabs, and Cancel and Group buttons" width="100%" />
      </picture>
      <br /><b>Group one site.</b> Name it and choose the tabs.
    </td>
    <td width="33%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/popup-group-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/media/popup-group-light.png" />
        <img src="docs/media/popup-group-dark.png" alt="The Docs group opened in the popup: a colour picker, Open or Collapsed in the tab strip, Merge into, and Bookmark all, New window, Suspend tabs and Close tabs buttons" width="100%" />
      </picture>
      <br /><b>A group.</b> Colour, collapse, merge and more.
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/options-rules-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/media/options-rules-light.png" />
        <img src="docs/media/options-rules-dark.png" alt="The Rules section: a New rule form with a site pattern, group name and colour, then three rules sending *.atlassian.net to Work, notion.so to Notes and *.youtube.com to Watch later, the last one turned off" width="100%" />
      </picture>
      <br /><b>Rules.</b> Send any site to the group you name.
    </td>
    <td width="50%" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/options-automation-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/media/options-automation-light.png" />
        <img src="docs/media/options-automation-dark.png" alt="The Automation section: Auto-group off, Join existing groups on, This window, smallest group 2 tabs, regroup every 30 minutes and badge after 15 tabs" width="100%" />
      </picture>
      <br /><b>Automation.</b> What Array does without the popup.
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/media/options-overview-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="docs/media/options-overview-light.png" />
        <img src="docs/media/options-overview-dark.png" alt="The Overview section: 1,284 tabs grouped, 312 groups made, 87 duplicates closed, and a list of recent activity with dates" width="100%" />
      </picture>
      <br /><b>Overview.</b> What Array has done for you so far.
    </td>
  </tr>
</table>

<sub>Screenshots and the demo use sample tabs and stats, with the extension APIs faked on the Vite dev server.</sub>

<br />

## Install

1. **[Download Array.zip](https://github.com/YassineBenZriouil/Array-Web-Extension/releases/latest/download/Array.zip)** and unzip it.
2. Open `chrome://extensions` (works in Chrome, Brave, Edge and Arc; Brave and Edge also accept `brave://extensions` and `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder.

Array's icon appears in the toolbar (pin it from the puzzle-piece menu). Or get it from the website: **[array.benzriouil.com](https://array.benzriouil.com)**.

Requires Chrome 111 or later (or a browser built on it).

<br />

## Privacy

- Array runs entirely on your device. It makes no network requests, has no accounts, no analytics and no telemetry.
- Settings (theme, rules, blocklist, automation) are kept in the browser's sync storage, so they follow your browser profile to other devices if browser sync is on. Undo history, sessions, stats and activity stay in local storage on this device.
- Permissions: `tabs` and `tabGroups` to read and group tabs, `storage`, `contextMenus` for the right-click items, `alarms` for the regroup timer. `bookmarks` is optional and only requested the first time you use **Bookmark all**. No host permissions, and no remote code (the extension pages forbid inline scripts and `eval`).

<br />

## Development

### Requirements

- Node.js 20.19 or later (22.12+ recommended) and npm.
- A Chromium browser to load the build.

### Set up and run

```bash
git clone https://github.com/YassineBenZriouil/Array-Web-Extension.git
cd Array-Web-Extension
npm install
npm run dev
```

The dev server serves the popup at `/index.html` and the options page at `/options.html`. In a plain browser tab the `chrome.*` APIs don't exist, so the pages render with no tabs and default settings: use it for layout and styling. The background worker doesn't run in dev. There are no environment variables.

### Build and load

```bash
npm run build   # type check, then Vite build into dist/
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select `dist/`. After a change, rebuild and press the extension's reload icon.

### Check

```bash
npm run typecheck   # tsc -b, strict
npm run lint        # ESLint with type-aware typescript-eslint
npm test            # Vitest
```

### Release

A release ships one asset with a fixed name, `Array.zip`, holding the contents of `dist/` (manifest at the zip root), so the download link above never changes. Bump `version` in `public/manifest.json` and `package.json` first.

```bash
npm run build
rm -f Array.zip && (cd dist && zip -r ../Array.zip .)
gh release create vX.Y.Z Array.zip
```

<br />

## Architecture

Three surfaces share one codebase and talk only through `chrome.storage` and runtime messages:

- **Popup** (`index.html` → `src/App.tsx`): reads the window's tabs and groups, works out what can be grouped, duplicates and stale tabs, and reloads from Chrome after every action. Nothing grouped is kept in memory.
- **Options page** (`options.html` → `src/options/Options.tsx`): seven sections in the URL hash. Every edit saves straight to sync storage and tells the worker to resync.
- **Service worker** (`src/background.ts`): auto-group and auto-append on tab load, the regroup alarm, context menus, keyboard commands and messages. Every listener is registered at the top level, and nothing is expected to survive the worker being stopped.

Grouping goes through one resolver (blocklist, then your rules, then categories, then the site's own name), and every grouping pushes one entry on the undo stack. The popup, options page and worker write the same storage keys, so every read-modify-write runs under a Web Lock. Everything read from storage, backups or messages goes through a parser, so old or broken data is dropped instead of trusted.

### Data

| Where | What |
| --- | --- |
| `chrome.storage.sync` `array_settings` | Theme, rules, blocklist, automation and grouping options (8 KB limit, checked before saving) |
| `chrome.storage.local` `array_history` | Undo and redo stacks, 20 actions each, cleared on browser start |
| `chrome.storage.local` `array_sessions` | Saved sessions with tab URLs, titles and group names and colours |
| `chrome.storage.local` `array_stats`, `array_activity_log` | Lifetime counters and the last 50 actions |

### Project structure

```
index.html / options.html   popup and options entries
public/manifest.json        MV3 manifest, copied to dist/ as is
public/icons/               toolbar and store icons
src/
  App.tsx                   popup
  background.ts             service worker
  theme-init.ts             sets the theme before first paint
  options/                  options page and its shared rows and cards
  components/               dialog, group card, swatches, toast, segmented control, icons
  components/reactbits/     SplitFlapText and CountUp (vendored, with NOTICE.txt) and wrappers
  utils/                    tabs, grouping, storage, history, sessions, locks, parsers (+ tests)
  types/                    settings, tabs, history, sessions, stats, messages
  style/                    YBZ tokens and Array's additions
docs/media/                 README images and demo
```

<br />

## Tech stack

- **[React 19](https://react.dev/)** with **[TypeScript 6.0](https://www.typescriptlang.org/)** (strict) on **[Vite 8](https://vite.dev/)**.
- **[Tailwind CSS 4](https://tailwindcss.com/)** with the YBZ Design System tokens as its theme.
- **Chrome Extensions Manifest V3**: `tabs`, `tabGroups`, `storage`, `alarms`, `contextMenus`, `commands`.
- **[tldts](https://github.com/remusao/tldts)** to turn URLs into site names, including multi-part domains like `bbc.co.uk`.
- **[Motion](https://motion.dev/)** for the React Bits CountUp, loaded only by the options page.
- **[Vitest 5](https://vitest.dev/)** and **[ESLint 10](https://eslint.org/)** with typescript-eslint.

<br />

## Credits

- Design: the **YBZ Design System**, Yassine Ben Zriouil's black-and-white, Apple-HIG-derived system.
- The popup's tab count is [React Bits](https://reactbits.dev/)' SplitFlapText and the overview numbers use React Bits' CountUp, both by David Haz, under MIT + Commons Clause (see the `NOTICE.txt` next to each component).

<br />

## License

No open-source license has been chosen. **All rights reserved.** © Yassine Ben Zriouil. You're welcome to read the code; please ask before reusing it.

<br />

## Author

Made by **Yassine Ben Zriouil**: [yassine.benzriouil.com](https://yassine.benzriouil.com) · [GitHub @YassineBenZriouil](https://github.com/YassineBenZriouil)

<br />

---

<div align="center">
  <sub>Made with care by <a href="https://yassine.benzriouil.com">YBZ</a>.</sub>
</div>
