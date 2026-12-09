import { useEffect, useState } from 'react';
import './Options.css';
import type { GroupColor, GroupingRule, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { getSettings, saveSettings, exportAllData, importAllData, getStats, getSessions } from '../utils/storage';
import { getActivityLog } from '../utils/storage';
import { isColorMode, isGroupColor, isTheme } from '../utils/parse';
import { sendToBackground } from '../utils/messaging';
import { applyTheme } from '../utils/theme';
import { restoreSession, deleteSession } from '../utils/sessions';
import type { ActivityLogEntry, SavedSession, Stats } from '../types';

const COLORS: GroupColor[] = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

const Options = () => {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [log, setLog] = useState<ActivityLogEntry[]>([]);
  const [newBlocklistEntry, setNewBlocklistEntry] = useState('');
  const [newRule, setNewRule] = useState<{ pattern: string; name: string; color: GroupColor }>({
    pattern: '',
    name: '',
    color: 'blue',
  });
  const [importError, setImportError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    void (async () => {
      const [s, st, sess, activity] = await Promise.all([getSettings(), getStats(), getSessions(), getActivityLog()]);
      setSettings(s);
      setStats(st);
      setSessions(sess);
      setLog(activity);
      setLoaded(true);
      applyTheme(s.theme);
    })();
  }, []);

  const persist = async (next: Settings) => {
    setSettings(next);
    await saveSettings(next);
    await sendToBackground({ type: 'SETTINGS_UPDATED', settings: next });
    applyTheme(next.theme);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1200);
  };

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    void persist({ ...settings, [key]: value });
  };

  const addBlocklistEntry = () => {
    const value = newBlocklistEntry.trim();
    if (!value) return;
    update('blocklist', [...settings.blocklist, value]);
    setNewBlocklistEntry('');
  };

  const removeBlocklistEntry = (entry: string) => {
    update('blocklist', settings.blocklist.filter((e) => e !== entry));
  };

  const addRule = () => {
    if (!newRule.pattern.trim() || !newRule.name.trim()) return;
    const rule: GroupingRule = {
      id: crypto.randomUUID(),
      pattern: newRule.pattern.trim(),
      name: newRule.name.trim(),
      color: newRule.color,
      enabled: true,
    };
    update('rules', [...settings.rules, rule]);
    setNewRule({ pattern: '', name: '', color: 'blue' });
  };

  const removeRule = (id: string) => update('rules', settings.rules.filter((r) => r.id !== id));

  const toggleRule = (id: string) =>
    update('rules', settings.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));

  const handleExport = async () => {
    const json = await exportAllData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'array-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importAllData(text);
      const [s, st, sess] = await Promise.all([getSettings(), getStats(), getSessions()]);
      setSettings(s);
      setStats(st);
      setSessions(sess);
      setImportError(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import file');
    }
    e.target.value = '';
  };

  const handleRestore = async (session: SavedSession) => {
    await restoreSession(session);
  };

  const handleDeleteSession = async (id: string) => {
    await deleteSession(id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  if (!loaded) return <div className="options-container">Loading...</div>;

  return (
    <div className="options-container">
      <header className="options-header">
        <h1>Array Settings</h1>
        {savedFlash && <span className="saved-flash">Saved</span>}
      </header>

      <section className="options-section">
        <h2>Automation</h2>
        <label className="option-row">
          <span>Auto-group new tabs as they load</span>
          <input
            type="checkbox"
            checked={settings.autoGroupEnabled}
            onChange={(e) => update('autoGroupEnabled', e.target.checked)}
          />
        </label>
        <label className="option-row">
          <span>Auto-append new tabs to an existing group of the same name</span>
          <input
            type="checkbox"
            checked={settings.autoAppendEnabled}
            onChange={(e) => update('autoAppendEnabled', e.target.checked)}
          />
        </label>
        <label className="option-row">
          <span>Group tabs across all windows, not just the current one</span>
          <input
            type="checkbox"
            checked={settings.crossWindow}
            onChange={(e) => update('crossWindow', e.target.checked)}
          />
        </label>
        <label className="option-row">
          <span>Minimum tabs before suggesting a group</span>
          <input
            type="number"
            min={1}
            max={10}
            value={settings.minGroupSize}
            onChange={(e) => update('minGroupSize', Math.max(1, Number(e.target.value) || 1))}
            className="option-number"
          />
        </label>
        <label className="option-row">
          <span>Auto-group everyone every N minutes (blank to disable)</span>
          <input
            type="number"
            min={1}
            value={settings.periodicGroupingMinutes ?? ''}
            placeholder="off"
            onChange={(e) => update('periodicGroupingMinutes', e.target.value ? Number(e.target.value) : null)}
            className="option-number"
          />
        </label>
        <label className="option-row">
          <span>Badge the toolbar icon once ungrouped tabs exceed (blank to disable)</span>
          <input
            type="number"
            min={1}
            value={settings.tabThresholdNudge ?? ''}
            placeholder="off"
            onChange={(e) => update('tabThresholdNudge', e.target.value ? Number(e.target.value) : null)}
            className="option-number"
          />
        </label>
      </section>

      <section className="options-section">
        <h2>Appearance</h2>
        <label className="option-row">
          <span>Theme</span>
          <select value={settings.theme} onChange={(e) => {
              const theme = e.target.value;
              if (isTheme(theme)) update('theme', theme);
            }}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">Match system</option>
          </select>
        </label>
        <label className="option-row">
          <span>Group colors</span>
          <select value={settings.colorMode} onChange={(e) => {
              const colorMode = e.target.value;
              if (isColorMode(colorMode)) update('colorMode', colorMode);
            }}>
            <option value="auto">Auto (stable per domain)</option>
            <option value="none">None (let Chrome pick)</option>
          </select>
        </label>
        <label className="option-row">
          <span>Group similar sites into built-in categories (Social, Dev Tools, ...)</span>
          <input
            type="checkbox"
            checked={settings.useCategories}
            onChange={(e) => update('useCategories', e.target.checked)}
          />
        </label>
      </section>

      <section className="options-section">
        <h2>Blocklist</h2>
        <p className="options-hint">Tabs on these hostnames (glob patterns like *.bank.com allowed) are never grouped.</p>
        <div className="add-row">
          <input
            type="text"
            placeholder="*.bank.com"
            value={newBlocklistEntry}
            onChange={(e) => setNewBlocklistEntry(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addBlocklistEntry()}
          />
          <button onClick={addBlocklistEntry}>Add</button>
        </div>
        <ul className="chip-list">
          {settings.blocklist.map((entry) => (
            <li key={entry} className="chip">
              {entry}
              <button className="chip-remove" onClick={() => removeBlocklistEntry(entry)} aria-label={`Remove ${entry}`}>
                ×
              </button>
            </li>
          ))}
          {settings.blocklist.length === 0 && <li className="empty-hint">No blocked domains.</li>}
        </ul>
      </section>

      <section className="options-section">
        <h2>Custom rules</h2>
        <p className="options-hint">Rules take priority over category and domain-based grouping. First enabled match wins.</p>
        <div className="rule-form">
          <input
            type="text"
            placeholder="Pattern (*.atlassian.net)"
            value={newRule.pattern}
            onChange={(e) => setNewRule({ ...newRule, pattern: e.target.value })}
          />
          <input
            type="text"
            placeholder="Group name"
            value={newRule.name}
            onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
          />
          <select value={newRule.color} onChange={(e) => {
              const color = e.target.value;
              if (isGroupColor(color)) setNewRule({ ...newRule, color });
            }}>
            {COLORS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button onClick={addRule}>Add rule</button>
        </div>
        <ul className="rules-list">
          {settings.rules.map((rule) => (
            <li key={rule.id} className={`rule-row ${rule.enabled ? '' : 'rule-disabled'}`}>
              <input type="checkbox" checked={rule.enabled} onChange={() => toggleRule(rule.id)} />
              <span className={`color-dot color-${rule.color}`} />
              <span className="rule-pattern">{rule.pattern}</span>
              <span className="rule-arrow">→</span>
              <span className="rule-name">{rule.name}</span>
              <button className="chip-remove" onClick={() => removeRule(rule.id)} aria-label={`Remove rule ${rule.pattern}`}>
                ×
              </button>
            </li>
          ))}
          {settings.rules.length === 0 && <li className="empty-hint">No custom rules yet.</li>}
        </ul>
      </section>

      <section className="options-section">
        <h2>Saved sessions</h2>
        <ul className="rules-list">
          {sessions.map((session) => (
            <li key={session.id} className="rule-row">
              <span className="rule-name">{session.name}</span>
              <span className="options-hint">{session.tabs.length} tabs · {new Date(session.createdAt).toLocaleString()}</span>
              <button onClick={() => handleRestore(session)}>Restore</button>
              <button className="chip-remove" onClick={() => handleDeleteSession(session.id)} aria-label={`Delete ${session.name}`}>
                ×
              </button>
            </li>
          ))}
          {sessions.length === 0 && <li className="empty-hint">No saved sessions. Save one from the popup.</li>}
        </ul>
      </section>

      <section className="options-section">
        <h2>Stats</h2>
        {stats && (
          <div className="stats-grid">
            <div className="stat-tile">
              <span className="stat-value">{stats.tabsGrouped}</span>
              <span className="stat-label">Tabs grouped</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{stats.groupsCreated}</span>
              <span className="stat-label">Groups created</span>
            </div>
            <div className="stat-tile">
              <span className="stat-value">{stats.duplicatesClosed}</span>
              <span className="stat-label">Duplicates closed</span>
            </div>
          </div>
        )}
      </section>

      <section className="options-section">
        <h2>Recent activity</h2>
        <ul className="activity-list">
          {log.slice(0, 15).map((entry) => (
            <li key={entry.id} className="activity-row">
              <span>{entry.message}</span>
              <span className="options-hint">{new Date(entry.timestamp).toLocaleTimeString()}</span>
            </li>
          ))}
          {log.length === 0 && <li className="empty-hint">No activity yet.</li>}
        </ul>
      </section>

      <section className="options-section">
        <h2>Backup</h2>
        <div className="backup-actions">
          <button onClick={handleExport}>Export settings &amp; sessions</button>
          <label className="import-label">
            Import backup
            <input type="file" accept="application/json" onChange={handleImport} hidden />
          </label>
        </div>
        {importError && <p className="import-error">{importError}</p>}
      </section>
    </div>
  );
};

export default Options;
