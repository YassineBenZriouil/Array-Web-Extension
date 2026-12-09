import { useCallback, useEffect, useMemo, useState } from 'react';
import ConfirmationPopup from './components/ConfirmationPopup/ConfirmationPopup';
import Toast from './components/Toast/Toast';
import ExistingGroupCard from './components/ExistingGroupCard/ExistingGroupCard';
import OnboardingBanner from './components/Onboarding/OnboardingBanner';
import TabCounter from './components/reactbits/TabCounter';
import { useResolvedTheme } from './components/useResolvedTheme';
import {
  ArchiveIcon,
  ArrayMark,
  CheckIcon,
  CopyIcon,
  MoonIcon,
  PauseIcon,
  RedoIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
  UndoIcon,
} from './components/icons/Icons';
import type { GroupColor, GroupedTabs, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';
import {
  getOpenTabs,
  groupTabsByOrigin,
  createTabGroup,
  groupManyBucketsDetailed,
  findDuplicateTabs,
  findStaleTabs,
} from './utils/utils';
import {
  closeTabs,
  discardTabs,
  bookmarkTabsAsFolder,
  moveGroupToNewWindow,
  renameGroup,
  recolorGroup,
  setGroupCollapsed,
  closeGroup,
  mergeGroups,
} from './utils/tabActions';
import { undoLast, redoLast, canUndo, canRedo } from './utils/history';
import { getSettings, trySaveSettings, onSettingsChanged, bumpStats, appendActivityLog } from './utils/storage';
import { captureCurrentSession } from './utils/sessions';
import { applyTheme } from './utils/theme';
import { hasChromeApi } from './utils/chromeApi';
import { plural } from './utils/format';

interface ToastState {
  message: string;
  tone?: 'default' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface ConfirmingGroup {
  origin: string;
  tabs: chrome.tabs.Tab[];
  excluded: Set<number>;
}

/** Everything the popup derives from Chrome, fetched in one go. */
interface Snapshot {
  settings: Settings;
  tabs: chrome.tabs.Tab[];
  groupedTabs: GroupedTabs;
  existingGroups: chrome.tabGroups.TabGroup[];
  undoAvailable: boolean;
  redoAvailable: boolean;
  /** When the tab list was read; staleness is measured against this, not render time. */
  loadedAt: number;
}

const EMPTY_SNAPSHOT: Snapshot = {
  settings: DEFAULT_SETTINGS,
  tabs: [],
  groupedTabs: {},
  existingGroups: [],
  undoAvailable: false,
  redoAvailable: false,
  loadedAt: 0,
};

const fetchSnapshot = async (): Promise<Snapshot> => {
  const settings = await getSettings();
  const tabs = await getOpenTabs(settings.crossWindow);
  let existingGroups: chrome.tabGroups.TabGroup[] = [];
  if (hasChromeApi('tabGroups', 'windows')) {
    existingGroups = settings.crossWindow
      ? await chrome.tabGroups.query({})
      : await chrome.tabGroups.query({ windowId: (await chrome.windows.getCurrent()).id });
  }
  const [undoAvailable, redoAvailable] = await Promise.all([canUndo(), canRedo()]);
  return {
    settings,
    tabs,
    groupedTabs: groupTabsByOrigin(tabs, settings),
    existingGroups,
    undoAvailable,
    redoAvailable,
    loadedAt: Date.now(),
  };
};

const tabId = (t: chrome.tabs.Tab): number | undefined => t.id;
const definedIds = (tabs: chrome.tabs.Tab[]): number[] =>
  tabs.map(tabId).filter((id): id is number => id !== undefined);
const errorMessage = (e: unknown, fallback: string): string =>
  e instanceof Error && e.message ? e.message : fallback;

const SectionHeader = ({ title, count }: { title: string; count: number }) => (
  <div className="mb-2 flex items-baseline justify-between px-1">
    <h2 className="micro-label">{title}</h2>
    <span className="text-caption tabular-nums text-text-muted">{count}</span>
  </div>
);

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY_SNAPSHOT);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const [confirmingGroup, setConfirmingGroup] = useState<ConfirmingGroup | null>(null);
  const [savingSession, setSavingSession] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const resolvedTheme = useResolvedTheme();

  const { tabs, groupedTabs, existingGroups, undoAvailable, redoAvailable, loadedAt } = snapshot;

  const applySnapshot = useCallback((next: Snapshot) => {
    setSnapshot(next);
    setSettings(next.settings);
    applyTheme(next.settings.theme);
    setError(null);
    setLoading(false);
  }, []);

  const failLoad = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : 'Could not read your tabs.');
    setLoading(false);
  }, []);

  /** Re-reads everything from Chrome; state is only set once the read resolves. */
  const load = useCallback(() => fetchSnapshot().then(applySnapshot, failLoad), [applySnapshot, failLoad]);

  useEffect(() => {
    let active = true;
    void fetchSnapshot().then(
      (next) => {
        if (active) applySnapshot(next);
      },
      (e: unknown) => {
        if (active) failLoad(e);
      },
    );
    // Settings edited elsewhere (options page, another popup) apply live: theme at once,
    // and a reload so grouping options such as min group size or cross-window take effect.
    const off = onSettingsChanged((s) => {
      setSettings(s);
      applyTheme(s.theme);
      void load();
    });
    return () => {
      active = false;
      off();
    };
  }, [applySnapshot, failLoad, load]);

  const tabsByGroupId = useMemo(() => {
    const map = new Map<number, chrome.tabs.Tab[]>();
    for (const tab of tabs) {
      if (tab.groupId === -1) continue;
      map.set(tab.groupId, [...(map.get(tab.groupId) ?? []), tab]);
    }
    return map;
  }, [tabs]);

  const duplicates = useMemo(() => findDuplicateTabs(tabs), [tabs]);
  const staleTabs = useMemo(() => findStaleTabs(tabs, loadedAt), [tabs, loadedAt]);

  const query = searchQuery.trim().toLowerCase();
  const visibleGroupedTabs = useMemo(() => {
    if (!query) return groupedTabs;
    return Object.fromEntries(Object.entries(groupedTabs).filter(([origin]) => origin.toLowerCase().includes(query)));
  }, [groupedTabs, query]);
  const visibleExistingGroups = useMemo(() => {
    if (!query) return existingGroups;
    return existingGroups.filter((g) => (g.title ?? '').toLowerCase().includes(query));
  }, [existingGroups, query]);

  const showToast = (message: string, actionLabel?: string, onAction?: () => void) => {
    setToast({ message, actionLabel, onAction });
  };
  const showError = (message: string) => {
    setToast({ message, tone: 'error' });
  };
  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const handleGroupClick = (origin: string, originTabs: chrome.tabs.Tab[]) => {
    setConfirmingGroup({ origin, tabs: originTabs, excluded: new Set() });
  };

  const handleToggleExcludedTab = (id: number) => {
    setConfirmingGroup((prev) => {
      if (!prev) return prev;
      const next = new Set(prev.excluded);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...prev, excluded: next };
    });
  };

  const handleUndo = async () => {
    try {
      const action = await undoLast();
      if (action) showToast(`Undid: ${action.label}`, 'Redo', () => void handleRedo());
    } catch (e) {
      showError(`Couldn't undo: ${errorMessage(e, 'Chrome refused the change.')}`);
    }
    await load();
  };

  const handleRedo = async () => {
    try {
      const action = await redoLast();
      if (action) showToast(`Redid: ${action.label}`);
    } catch (e) {
      showError(`Couldn't redo: ${errorMessage(e, 'Chrome refused the change.')}`);
    }
    await load();
  };

  const handleConfirmGroup = async (name: string) => {
    if (!confirmingGroup) return;
    const tabIds = confirmingGroup.tabs
      .map(tabId)
      .filter((id): id is number => id !== undefined && !confirmingGroup.excluded.has(id));

    if (tabIds.length > 0) {
      try {
        await createTabGroup(name, tabIds, settings);
        // createTabGroup drops tabs that closed meanwhile or sit in a non-normal window, and
        // may group nothing at all: count what Chrome actually grouped before claiming success.
        const next = await fetchSnapshot();
        const wanted = new Set(tabIds);
        const grouped = next.tabs.filter((t) => t.id !== undefined && wanted.has(t.id) && t.groupId !== -1).length;
        applySnapshot(next);
        if (grouped > 0) {
          showToast(`Grouped ${plural(grouped, 'tab')} into “${name}”`, 'Undo', () => void handleUndo());
        } else {
          showError('Nothing was grouped. Those tabs were closed or can’t join a group.');
        }
      } catch (e) {
        showError(`Couldn't group: ${errorMessage(e, 'Chrome refused the change.')}`);
        await load();
      }
    }
    setConfirmingGroup(null);
  };

  const handleGroupAll = async () => {
    setBusy(true);
    try {
      const buckets = Object.fromEntries(Object.entries(groupedTabs).map(([name, ts]) => [name, definedIds(ts)]));
      const { count, errors } = await groupManyBucketsDetailed(buckets, settings);
      if (errors.length > 0) {
        const failed = plural(errors.length, 'site');
        showError(count > 0 ? `Made ${plural(count, 'group')}, but ${failed} couldn't be grouped.` : `Couldn't group ${failed}.`);
      } else if (count > 0) {
        showToast(`Made ${plural(count, 'group')}`, 'Undo', () => void handleUndo());
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleCloseDuplicates = async () => {
    const ids = definedIds(duplicates);
    if (ids.length === 0) return;
    await closeTabs(ids);
    await bumpStats({ duplicatesClosed: ids.length });
    await appendActivityLog(`Closed ${plural(ids.length, 'duplicate tab')}`, crypto.randomUUID());
    showToast(`Closed ${plural(ids.length, 'duplicate')}`);
    await load();
  };

  const handleSuspendStale = async () => {
    const ids = definedIds(staleTabs);
    if (ids.length === 0) return;
    await discardTabs(ids);
    showToast(`Suspended ${plural(ids.length, 'stale tab')}`);
    await load();
  };

  const handleSaveSession = async (name: string) => {
    await captureCurrentSession(name, crypto.randomUUID());
    showToast(`Saved session “${name}”`);
    setSavingSession(false);
  };

  const openOptions = () => {
    if (hasChromeApi('runtime') && 'openOptionsPage' in chrome.runtime) {
      void chrome.runtime.openOptionsPage();
    } else {
      window.open('options.html', '_blank');
    }
  };

  // Flips dark and light only (YBZ theme-switching): from Auto it stores the opposite of
  // what is on screen. Saved to chrome.storage.sync so the options page and other devices follow.
  const toggleTheme = async () => {
    const theme: Settings['theme'] = resolvedTheme === 'light' ? 'dark' : 'light';
    const next = { ...settings, theme };
    setSettings(next);
    applyTheme(theme);
    const saved = await trySaveSettings(next);
    if (!saved.ok) {
      setSettings(settings);
      applyTheme(settings.theme);
      showError(saved.error);
    }
  };

  const dismissOnboarding = async () => {
    const next = { ...settings, hasSeenOnboarding: true };
    setSettings(next);
    const saved = await trySaveSettings(next);
    if (!saved.ok) showError(saved.error);
  };

  // --- existing group management -------------------------------------
  const handleRenameGroup = async (groupId: number, name: string) => {
    await renameGroup(groupId, name);
    await load();
  };
  const handleRecolorGroup = async (groupId: number, color: GroupColor) => {
    await recolorGroup(groupId, color);
    await load();
  };
  const handleToggleCollapsed = async (groupId: number, collapsed: boolean) => {
    await setGroupCollapsed(groupId, collapsed);
    await load();
  };
  const handleCloseGroup = async (groupId: number) => {
    await closeGroup(groupId);
    await load();
  };
  const handleMergeGroups = async (targetGroupId: number, sourceGroupId: number) => {
    await mergeGroups(targetGroupId, sourceGroupId);
    await load();
  };
  const handleBookmarkAll = async (groupId: number) => {
    const group = existingGroups.find((g) => g.id === groupId);
    const groupTabs = tabsByGroupId.get(groupId) ?? [];
    // First await in the click handler: the optional bookmarks permission prompt needs the user gesture.
    try {
      await bookmarkTabsAsFolder(group?.title || 'Array group', groupTabs);
      showToast(`Bookmarked ${plural(groupTabs.length, 'tab')}`);
    } catch (e) {
      showError(errorMessage(e, 'Couldn’t bookmark these tabs.'));
    }
  };
  const handleMoveToNewWindow = async (groupId: number) => {
    await moveGroupToNewWindow(groupId);
    await load();
  };
  const handleDiscardAll = async (tabIds: number[]) => {
    await discardTabs(tabIds);
    showToast(`Suspended ${plural(tabIds.length, 'tab')}`);
  };

  const groupableCount = Object.keys(groupedTabs).length;
  const visibleSuggestions = Object.entries(visibleGroupedTabs);
  const hasGroups = visibleSuggestions.length > 0;
  const hasExisting = visibleExistingGroups.length > 0;
  const dialogOpen = confirmingGroup !== null || savingSession;
  const nothingAtAll = groupableCount === 0 && existingGroups.length === 0;

  return (
    <div
      className={`relative flex w-(--array-popup-width) max-h-(--array-popup-max-height) flex-col bg-bg-page ${
        dialogOpen ? 'min-h-120' : ''
      }`}
    >
      {/* Sticky top: brand, the tab count, and the actions that work on every tab */}
      <header className="flex-none border-b border-border-subtle bg-surface-chrome px-4 pb-4 pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-text-primary">
            <ArrayMark size={16} />
            <span className="text-app-title uppercase text-text-muted">Array</span>
          </div>
          <div className="-mr-2 flex items-center">
            <button
              type="button"
              className="btn-icon"
              onClick={() => void toggleTheme()}
              aria-label={resolvedTheme === 'light' ? 'Dark mode' : 'Light mode'}
              title={resolvedTheme === 'light' ? 'Dark mode' : 'Light mode'}
            >
              {resolvedTheme === 'light' ? <MoonIcon /> : <SunIcon />}
            </button>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setSavingSession(true)}
              aria-label="Save session"
              title="Save session"
            >
              <ArchiveIcon />
            </button>
            <button type="button" className="btn-icon" onClick={openOptions} aria-label="Settings" title="Settings">
              <SettingsIcon />
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-end gap-3">
          <div className="flex h-10 min-w-8 items-center">
            {!loading && <TabCounter count={tabs.length} />}
          </div>
          <div className="min-w-0 pb-0.5">
            <p className="text-value font-medium text-text-primary">{tabs.length === 1 ? 'open tab' : 'open tabs'}</p>
            <p className="truncate text-caption text-text-muted">
              {plural(groupableCount, 'site')} to group · {plural(existingGroups.length, 'group')} ·{' '}
              {plural(duplicates.length, 'duplicate')}
            </p>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          {groupableCount > 0 || loading ? (
            <button
              type="button"
              className="btn-primary flex-1"
              onClick={() => void handleGroupAll()}
              disabled={loading || busy}
            >
              {loading ? 'Group all' : `Group all ${plural(groupableCount, 'site')}`}
            </button>
          ) : (
            <p className="flex min-h-10 flex-1 items-center gap-2 rounded-control border border-border-subtle px-4 text-body text-text-secondary">
              <CheckIcon size={14} />
              Every site is grouped
            </p>
          )}
          <button
            type="button"
            className="btn-ghost w-10 px-0"
            onClick={() => void handleUndo()}
            disabled={!undoAvailable}
            aria-label="Undo"
            title="Undo"
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="btn-ghost w-10 px-0"
            onClick={() => void handleRedo()}
            disabled={!redoAvailable}
            aria-label="Redo"
            title="Redo"
          >
            <RedoIcon />
          </button>
        </div>

        {(duplicates.length > 0 || staleTabs.length > 0) && (
          <div className="mt-2 flex gap-2">
            {duplicates.length > 0 && (
              <button type="button" className="btn-ghost btn-sm flex-1" onClick={() => void handleCloseDuplicates()}>
                <CopyIcon size={14} />
                Close {plural(duplicates.length, 'duplicate')}
              </button>
            )}
            {staleTabs.length > 0 && (
              <button
                type="button"
                className="btn-ghost btn-sm flex-1"
                onClick={() => void handleSuspendStale()}
                title="Unload tabs you have not used for a day"
              >
                <PauseIcon size={14} />
                Suspend {staleTabs.length} stale
              </button>
            )}
          </div>
        )}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4">
        {!settings.hasSeenOnboarding && !loading && (
          <div className="mb-4">
            <OnboardingBanner onDismiss={() => void dismissOnboarding()} />
          </div>
        )}

        {!nothingAtAll && !error && (
          <label className="relative mb-4 block">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-icon-inactive">
              <SearchIcon size={14} />
            </span>
            <input
              type="search"
              className="field field-sm pl-8"
              placeholder="Search sites and groups"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search sites and groups"
            />
          </label>
        )}

        {loading && <p className="px-1 py-6 text-body text-text-muted">Reading your tabs…</p>}

        {error && (
          <div className="card border-error-border p-4">
            <p className="text-value text-text-primary">Array could not read your tabs.</p>
            <p className="mt-1 text-caption text-text-muted">{error}</p>
            <button
              type="button"
              className="btn-ghost btn-sm mt-3"
              onClick={() => {
                setLoading(true);
                void load();
              }}
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && (
          <div className="flex flex-col gap-5">
            {hasGroups && (
              <section>
                <SectionHeader title="Ready to group" count={visibleSuggestions.length} />
                <ul className="card divide-y divide-border-subtle overflow-hidden rounded-card-mobile">
                  {visibleSuggestions.map(([origin, groupTabs]) => (
                    <li key={origin} className="flex min-h-11 items-center gap-3 py-1 pl-4 pr-1.5">
                      <span className="min-w-0 flex-1 truncate text-value text-text-primary">{origin}</span>
                      <span className="text-caption tabular-nums text-text-muted">{plural(groupTabs.length, 'tab')}</span>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => handleGroupClick(origin, groupTabs)}
                        aria-label={`Group ${origin}`}
                      >
                        Group
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {hasExisting && (
              <section>
                <SectionHeader title="Your groups" count={visibleExistingGroups.length} />
                <ul className="card divide-y divide-border-subtle overflow-hidden rounded-card-mobile">
                  {visibleExistingGroups.map((group) => (
                    <ExistingGroupCard
                      key={group.id}
                      group={group}
                      tabs={tabsByGroupId.get(group.id) ?? []}
                      otherGroups={visibleExistingGroups.filter((g) => g.id !== group.id)}
                      onRename={handleRenameGroup}
                      onRecolor={handleRecolorGroup}
                      onToggleCollapsed={handleToggleCollapsed}
                      onClose={handleCloseGroup}
                      onMerge={handleMergeGroups}
                      onBookmarkAll={handleBookmarkAll}
                      onMoveToNewWindow={handleMoveToNewWindow}
                      onDiscardAll={handleDiscardAll}
                    />
                  ))}
                </ul>
              </section>
            )}

            {!hasGroups && !hasExisting && (
              <div className="px-1 py-6">
                <p className="text-value text-text-primary">{query ? 'No matches' : 'Nothing to group'}</p>
                <p className="mt-1 text-caption text-text-muted">
                  {query
                    ? `No site or group matches “${searchQuery.trim()}”.`
                    : `Sites need ${plural(settings.minGroupSize, 'ungrouped tab')} before Array suggests a group. Pinned tabs stay where they are.`}
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {confirmingGroup && (
        <ConfirmationPopup
          defaultName={confirmingGroup.origin}
          tabs={confirmingGroup.tabs}
          excludedTabIds={confirmingGroup.excluded}
          onToggleTab={handleToggleExcludedTab}
          onConfirm={(name) => void handleConfirmGroup(name)}
          onCancel={() => setConfirmingGroup(null)}
          confirmLabel="Group"
        />
      )}

      {savingSession && (
        <ConfirmationPopup
          defaultName={`Session ${new Date().toLocaleDateString()}`}
          title="Save session"
          subtitle="Keeps this window's tabs and groups. Restore it any time from Settings."
          onConfirm={(name) => void handleSaveSession(name)}
          onCancel={() => setSavingSession(false)}
          inputLabel="Session name"
          confirmLabel="Save"
        />
      )}

      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          durationMs={toast.tone === 'error' ? 8000 : undefined}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onDismiss={dismissToast}
        />
      )}
    </div>
  );
}

export default App;
