import { useEffect, useMemo, useState } from 'react';
import './App.css';
import ConfirmationPopup from './components/ConformationPopUp/ConfirmationPopup';
import Toast from './components/Toast/Toast';
import ExistingGroupCard from './components/ExistingGroupCard/ExistingGroupCard';
import OnboardingBanner from './components/Onboarding/OnboardingBanner';
import type { GroupColor, GroupedTabs, Settings } from './types';
import { DEFAULT_SETTINGS } from './types';
import {
  getOpenTabs,
  groupTabsByOrigin,
  createTabGroup,
  groupManyBuckets,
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
import { getSettings, saveSettings, onSettingsChanged, bumpStats, appendActivityLog } from './utils/storage';
import { captureCurrentSession } from './utils/sessions';
import { applyTheme } from './utils/theme';
import { hasChromeApi } from './utils/chromeApi';

interface ToastState {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ConfirmingGroup {
  origin: string;
  tabs: chrome.tabs.Tab[];
  excluded: Set<number>;
}

const tabId = (t: chrome.tabs.Tab): number | undefined => t.id;
const definedIds = (tabs: chrome.tabs.Tab[]): number[] =>
  tabs.map(tabId).filter((id): id is number => id !== undefined);

function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [tabs, setTabs] = useState<chrome.tabs.Tab[]>([]);
  const [groupedTabs, setGroupedTabs] = useState<GroupedTabs>({});
  const [existingGroups, setExistingGroups] = useState<chrome.tabGroups.TabGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [confirmingGroup, setConfirmingGroup] = useState<ConfirmingGroup | null>(null);
  const [savingSession, setSavingSession] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [redoAvailable, setRedoAvailable] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await getSettings();
      setSettings(s);
      applyTheme(s.theme);

      const allTabs = await getOpenTabs(s.crossWindow);
      setTabs(allTabs);
      setGroupedTabs(groupTabsByOrigin(allTabs, s));

      if (hasChromeApi('tabGroups', 'windows')) {
        const groups = s.crossWindow
          ? await chrome.tabGroups.query({})
          : await chrome.tabGroups.query({ windowId: (await chrome.windows.getCurrent()).id });
        setExistingGroups(groups);
      } else {
        setExistingGroups([]);
      }

      setUndoAvailable(await canUndo());
      setRedoAvailable(await canRedo());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load tabs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Initial async load on mount; setState runs after awaits, not synchronously in the effect body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
    return onSettingsChanged((s) => {
      setSettings(s);
      applyTheme(s.theme);
    });
  }, []);

  const tabsByGroupId = useMemo(() => {
    const map = new Map<number, chrome.tabs.Tab[]>();
    for (const tab of tabs) {
      if (tab.groupId === -1) continue;
      map.set(tab.groupId, [...(map.get(tab.groupId) ?? []), tab]);
    }
    return map;
  }, [tabs]);

  const duplicates = useMemo(() => findDuplicateTabs(tabs), [tabs]);
  // Staleness is intentionally measured against the time the tab list was last loaded.
  // eslint-disable-next-line react-hooks/purity
  const staleTabs = useMemo(() => findStaleTabs(tabs, Date.now()), [tabs]);

  const query = searchQuery.trim().toLowerCase();
  const visibleGroupedTabs = useMemo(() => {
    if (!query) return groupedTabs;
    return Object.fromEntries(Object.entries(groupedTabs).filter(([origin]) => origin.toLowerCase().includes(query)));
  }, [groupedTabs, query]);
  const visibleExistingGroups = useMemo(() => {
    if (!query) return existingGroups;
    return existingGroups.filter((g) => (g.title ?? '').toLowerCase().includes(query));
  }, [existingGroups, query]);

  const showToast = (message: string, actionLabel?: string, onAction?: () => void) =>
    setToast({ message, actionLabel, onAction });

  const handleGroupClick = (origin: string, tabs: chrome.tabs.Tab[]) => {
    setConfirmingGroup({ origin, tabs, excluded: new Set() });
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

  const handleConfirmGroup = async (name: string) => {
    if (!confirmingGroup) return;
    const tabIds = confirmingGroup.tabs.map(tabId).filter((id): id is number => id !== undefined && !confirmingGroup.excluded.has(id));

    if (tabIds.length > 0) {
      await createTabGroup(name, tabIds, settings);
      showToast(`Grouped ${tabIds.length} tab${tabIds.length === 1 ? '' : 's'} into "${name}"`, 'Undo', () => void handleUndo());
      await loadAll();
    }
    setConfirmingGroup(null);
  };

  const handleGroupAll = async () => {
    const buckets = Object.fromEntries(Object.entries(groupedTabs).map(([name, ts]) => [name, definedIds(ts)]));
    const count = await groupManyBuckets(buckets, settings);
    if (count > 0) {
      showToast(`Grouped into ${count} group${count === 1 ? '' : 's'}`, 'Undo', () => void handleUndo());
    }
    await loadAll();
  };

  const handleUndo = async () => {
    const action = await undoLast();
    if (action) showToast(`Undid: ${action.label}`, 'Redo', () => void handleRedo());
    await loadAll();
  };

  const handleRedo = async () => {
    const action = await redoLast();
    if (action) showToast(`Redid: ${action.label}`);
    await loadAll();
  };

  const handleCloseDuplicates = async () => {
    const ids = definedIds(duplicates);
    if (ids.length === 0) return;
    await closeTabs(ids);
    await bumpStats({ duplicatesClosed: ids.length });
    await appendActivityLog(`Closed ${ids.length} duplicate tab(s)`, crypto.randomUUID());
    showToast(`Closed ${ids.length} duplicate tab${ids.length === 1 ? '' : 's'}`);
    await loadAll();
  };

  const handleSuspendStale = async () => {
    const ids = definedIds(staleTabs);
    if (ids.length === 0) return;
    await discardTabs(ids);
    showToast(`Suspended ${ids.length} stale tab${ids.length === 1 ? '' : 's'}`);
    await loadAll();
  };

  const handleSaveSession = async (name: string) => {
    await captureCurrentSession(name, crypto.randomUUID());
    showToast(`Saved session "${name}"`);
    setSavingSession(false);
  };

  const openOptions = () => {
    if (hasChromeApi('runtime') && 'openOptionsPage' in chrome.runtime) {
      void chrome.runtime.openOptionsPage();
    } else {
      window.open('options.html', '_blank');
    }
  };

  const dismissOnboarding = async () => {
    const next = { ...settings, hasSeenOnboarding: true };
    setSettings(next);
    await saveSettings(next);
  };

  // --- existing group management -------------------------------------
  const handleRenameGroup = async (groupId: number, name: string) => {
    await renameGroup(groupId, name);
    await loadAll();
  };
  const handleRecolorGroup = async (groupId: number, color: GroupColor) => {
    await recolorGroup(groupId, color);
    await loadAll();
  };
  const handleToggleCollapsed = async (groupId: number, collapsed: boolean) => {
    await setGroupCollapsed(groupId, collapsed);
    await loadAll();
  };
  const handleCloseGroup = async (groupId: number) => {
    await closeGroup(groupId);
    await loadAll();
  };
  const handleMergeGroups = async (targetGroupId: number, sourceGroupId: number) => {
    await mergeGroups(targetGroupId, sourceGroupId);
    await loadAll();
  };
  const handleBookmarkAll = async (groupId: number) => {
    const group = existingGroups.find((g) => g.id === groupId);
    const groupTabs = tabsByGroupId.get(groupId) ?? [];
    await bookmarkTabsAsFolder(group?.title || 'Array Group', groupTabs);
    showToast(`Bookmarked ${groupTabs.length} tab${groupTabs.length === 1 ? '' : 's'}`);
  };
  const handleMoveToNewWindow = async (groupId: number) => {
    await moveGroupToNewWindow(groupId);
    await loadAll();
  };
  const handleDiscardAll = async (tabIds: number[]) => {
    await discardTabs(tabIds);
    showToast(`Suspended ${tabIds.length} tab${tabIds.length === 1 ? '' : 's'}`);
  };

  const hasGroups = Object.keys(visibleGroupedTabs).length > 0;
  const hasExisting = visibleExistingGroups.length > 0;

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-container">
          <img src="logo.png" alt="Array Logo" className="logo-img" />
          <div className="logo-text">ARRAY</div>
        </div>
        <div className="header-right">
          <div className="subtitle">Tab Organizer</div>
          <button className="icon-button" onClick={openOptions} aria-label="Open settings" title="Settings">
            ⚙
          </button>
        </div>
      </header>

      {!settings.hasSeenOnboarding && <OnboardingBanner onDismiss={dismissOnboarding} />}

      <p className="tab-health">
        {tabs.length} open tab{tabs.length === 1 ? '' : 's'} · {Object.keys(groupedTabs).length} groupable ·{' '}
        {duplicates.length} duplicate{duplicates.length === 1 ? '' : 's'}
      </p>

      <input
        type="text"
        className="search-input"
        placeholder="Search groups…"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        aria-label="Search groups"
      />

      <main className="main-content">
        {loading && <div className="empty-state">Loading tabs…</div>}

        {error && (
          <div className="error-state">
            <p>{error}</p>
            <button className="group-all-button" onClick={loadAll}>
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            <div className="action-buttons">
              {hasGroups && (
                <button className="group-all-button" onClick={handleGroupAll}>
                  Group All
                </button>
              )}
              <div className="secondary-actions">
                {undoAvailable && (
                  <button className="undo-button" onClick={handleUndo}>
                    Undo
                  </button>
                )}
                {redoAvailable && (
                  <button className="undo-button" onClick={handleRedo}>
                    Redo
                  </button>
                )}
                {duplicates.length > 0 && (
                  <button className="undo-button" onClick={handleCloseDuplicates}>
                    Close {duplicates.length} duplicate{duplicates.length === 1 ? '' : 's'}
                  </button>
                )}
                {staleTabs.length > 0 && (
                  <button className="undo-button" onClick={handleSuspendStale}>
                    Suspend {staleTabs.length} stale tab{staleTabs.length === 1 ? '' : 's'}
                  </button>
                )}
                <button className="undo-button" onClick={() => setSavingSession(true)}>
                  Save session
                </button>
              </div>
            </div>

            {hasExisting && (
              <div className="section-container">
                <h2 className="section-title">Existing groups</h2>
                <div className="groups-list">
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
                </div>
              </div>
            )}

            {!hasGroups && !hasExisting && (
              <div className="empty-state">
                <p>No tabs found to group.</p>
              </div>
            )}

            {hasGroups && (
              <div className="section-container">
                <h2 className="section-title">Can be grouped</h2>
                <div className="groups-list">
                  {Object.entries(visibleGroupedTabs).map(([origin, groupTabs]) => (
                    <div key={origin} className="group-card">
                      <div className="group-info">
                        <span className="group-name">{origin}</span>
                        <span className="tab-count">{groupTabs.length} Tabs</span>
                      </div>
                      <button className="group-button" onClick={() => handleGroupClick(origin, groupTabs)}>
                        Group
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {confirmingGroup && (
          <ConfirmationPopup
            defaultName={confirmingGroup.origin}
            tabs={confirmingGroup.tabs}
            excludedTabIds={confirmingGroup.excluded}
            onToggleTab={handleToggleExcludedTab}
            onConfirm={handleConfirmGroup}
            onCancel={() => setConfirmingGroup(null)}
          />
        )}

        {savingSession && (
          <ConfirmationPopup
            defaultName={`Session ${new Date().toLocaleDateString()}`}
            title="Save this session?"
            subtitle="Name this snapshot so you can restore it later from Settings."
            onConfirm={handleSaveSession}
            onCancel={() => setSavingSession(false)}
          />
        )}
      </main>

      {toast && (
        <Toast
          message={toast.message}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default App;
