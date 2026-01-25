import { useEffect, useState } from 'react'
import './App.css'
import ConfirmationPopup from './components/ConformationPopUp/ConfirmationPopup'
import type { GroupedTabs } from './types'
import { getOpenTabs, groupTabsByOrigin, createTabGroup, ungroupTabs } from './utils/utils'

function App() {
  const [groupedTabs, setGroupedTabs] = useState<GroupedTabs>({});
  const [lastGroupedTabIds, setLastGroupedTabIds] = useState<number[] | null>(null);
  const [confirmingGroup, setConfirmingGroup] = useState<{ origin: string, tabs: chrome.tabs.Tab[] } | null>(null);
  const [confirmingGroupAll, setConfirmingGroupAll] = useState<boolean>(false);

  
  const loadTabs = async () => {
    const tabs = await getOpenTabs();
    const groups = groupTabsByOrigin(tabs);
    // Filter out groups with only 1 tab if desired, or keep all.
    // Let's keep specific filtering logic: Only show groups with >= 1 tab (which is all of them)
    setGroupedTabs(groups);
  };

  useEffect(() => {
    loadTabs();
  }, []);

  const handleGroupClick = (origin: string, tabs: chrome.tabs.Tab[]) => {
    setConfirmingGroup({ origin, tabs });
  };

  const handleConfirmGroup = async (name: string) => {
    if (!confirmingGroup) return;

    const { tabs } = confirmingGroup;
    const tabIds = tabs.map(t => t.id).filter((id): id is number => id !== undefined);
    
    if (tabIds.length > 0) {
      await createTabGroup(name, tabIds);
      setLastGroupedTabIds(tabIds);
      loadTabs(); 
    }
    setConfirmingGroup(null);
  };

  const handleCancelGroup = () => {
    setConfirmingGroup(null);
  };

  const handleGroupAllClick = () => {
    setConfirmingGroupAll(true);
  };

  const handleConfirmGroupAll = async () => {
    let allTabIds: number[] = [];
    const promises = Object.entries(groupedTabs).map(async ([origin, tabs]) => {
      const tabIds = tabs.map(t => t.id).filter((id): id is number => id !== undefined);
      if (tabIds.length > 0) {
        allTabIds = [...allTabIds, ...tabIds];
        await createTabGroup(origin, tabIds);
      }
    });

    await Promise.all(promises);
    if (allTabIds.length > 0) {
      setLastGroupedTabIds(allTabIds);
    }
    loadTabs();
    setConfirmingGroupAll(false);
  };

  const handleCancelGroupAll = () => {
    setConfirmingGroupAll(false);
  };

  const handleUndo = async () => {
    if (lastGroupedTabIds && lastGroupedTabIds.length > 0) {
      await ungroupTabs(lastGroupedTabIds);
      setLastGroupedTabIds(null);
      loadTabs();
    }
  };

  const hasGroups = Object.keys(groupedTabs).length > 0;

  return (
    <div className="app-container">
      <header className="header">
        <div className="logo-container">
           {/* Using logo.png from public dir */}
          <img src="logo.png" alt="Array Logo" className="logo-img" />
          <div className="logo-text">ARRAY</div>
        </div>
        <div className="subtitle">Tab Organizer</div>
      </header>

      <main className="main-content">
        {!hasGroups && (
          <div className="empty-state">
            <p>No tabs found to group.</p>
          </div>
        )}

        {hasGroups && (
          <div className="section-container">
            <h2 className="section-title">Can be grouped</h2>
            
            <div className="action-buttons">
              <button 
                className="group-all-button"
                onClick={handleGroupAllClick}
              >
                Group All
              </button>
              
              {lastGroupedTabIds && (
                <button 
                  className="undo-button"
                  onClick={handleUndo}
                >
                  Undo Last Group
                </button>
              )}
            </div>

            <div className="groups-list">
              {Object.entries(groupedTabs).map(([origin, tabs]) => (
                <div key={origin} className="group-card">
                  <div className="group-info">
                    <span className="group-name">{origin}</span>
                    <span className="tab-count">{tabs.length} Tabs</span>
                  </div>
                  
                  <button 
                    className="group-button"
                    onClick={() => handleGroupClick(origin, tabs)}
                  >
                    Group
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        {confirmingGroup && (
          <ConfirmationPopup
            defaultName={confirmingGroup.origin}
            onConfirm={handleConfirmGroup}
            onCancel={handleCancelGroup}
          />
        )}
        {confirmingGroupAll && (
          <ConfirmationPopup
            onConfirm={handleConfirmGroupAll}
            onCancel={handleCancelGroupAll}
            showInput={false}
            title="Group All Tabs?"
            subtitle="Are you sure you want to group all tabs by their origin?"
          />
        )}
      </main>
    </div>
  )
}

export default App
