import { useEffect, useState } from 'react'
import './App.css'
import type { GroupedTabs } from './types'
import { getOpenTabs, groupTabsByOrigin, createTabGroup } from './utils'

function App() {
  const [groupedTabs, setGroupedTabs] = useState<GroupedTabs>({});
  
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

  const handleGroup = async (origin: string, tabs: chrome.tabs.Tab[]) => {
    const tabIds = tabs.map(t => t.id).filter((id): id is number => id !== undefined);
    if (tabIds.length > 0) {
      await createTabGroup(origin, tabIds);
      // Reload tabs to reflect changes (though extension popup might close on interaction sometimes)
      loadTabs(); 
    }
  };

  const handleGroupAll = async () => {
    const promises = Object.entries(groupedTabs).map(async ([origin, tabs]) => {
      const tabIds = tabs.map(t => t.id).filter((id): id is number => id !== undefined);
      if (tabIds.length > 0) {
        await createTabGroup(origin, tabIds);
      }
    });

    await Promise.all(promises);
    loadTabs();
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
            
            <button 
              className="group-all-button"
              onClick={handleGroupAll}
            >
              Group All
            </button>

            <div className="groups-list">
              {Object.entries(groupedTabs).map(([origin, tabs]) => (
                <div key={origin} className="group-card">
                  <div className="group-info">
                    <span className="group-name">{origin}</span>
                    <span className="tab-count">{tabs.length} Tabs</span>
                  </div>
                  
                  <button 
                    className="group-button"
                    onClick={() => handleGroup(origin, tabs)}
                  >
                    Group
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default App
