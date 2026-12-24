import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { ActivityLogEntry, GroupColor, GroupingRule, SavedSession, Settings, Stats } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import {
  getSettings,
  trySaveSettings,
  validateSettingsSize,
  onSettingsChanged,
  exportAllData,
  importAllData,
  getStats,
  getSessions,
  getActivityLog,
} from '../utils/storage';
import { sendToBackground } from '../utils/messaging';
import { applyTheme } from '../utils/theme';
import { restoreSessionDetailed, deleteSession } from '../utils/sessions';
import { plural } from '../utils/format';
import Segmented from '../components/Segmented/Segmented';
import GroupSwatch from '../components/GroupSwatch/GroupSwatch';
import {
  ArrayMark,
  ArrowRightIcon,
  BackupIcon,
  BlockIcon,
  BoltIcon,
  CloseIcon,
  DownloadIcon,
  LayersIcon,
  OverviewIcon,
  PlusIcon,
  RestoreIcon,
  RulesIcon,
  SettingsIcon,
  TrashIcon,
  UploadIcon,
} from '../components/icons/Icons';
import { EmptyRow, InlineError, Row, SettingsCard } from './ui';

// React Bits CountUp pulls in `motion`; load it only when Overview renders.
const StatCount = lazy(() => import('../components/reactbits/StatCount'));

const COLORS: GroupColor[] = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

type SectionId = 'overview' | 'general' | 'automation' | 'rules' | 'blocklist' | 'sessions' | 'backup';

type IconComponent = ComponentType<{ size?: number }>;
const OVERVIEW = { id: 'overview', label: 'Overview', icon: OverviewIcon, intro: 'What Array has done for you so far.' } as const;

const SECTIONS: readonly { id: SectionId; label: string; icon: IconComponent; intro: string }[] = [
  OVERVIEW,
  { id: 'general', label: 'General', icon: SettingsIcon, intro: 'How Array looks and how it names and colours groups.' },
  { id: 'automation', label: 'Automation', icon: BoltIcon, intro: 'What Array does on its own, without opening the popup.' },
  { id: 'rules', label: 'Rules', icon: RulesIcon, intro: 'Send matching sites to a group you name. The first enabled match wins.' },
  { id: 'blocklist', label: 'Blocklist', icon: BlockIcon, intro: 'Sites Array never groups.' },
  { id: 'sessions', label: 'Sessions', icon: LayersIcon, intro: 'Windows you saved from the popup, ready to reopen.' },
  { id: 'backup', label: 'Backup', icon: BackupIcon, intro: 'Move your settings and sessions to another browser.' },
];

const isSectionId = (value: string): value is SectionId => SECTIONS.some((s) => s.id === value);
const sectionFromHash = (): SectionId => {
  const id = window.location.hash.slice(1);
  return isSectionId(id) ? id : 'overview';
};

const THEME_OPTIONS = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Auto' },
] as const;
const COLOR_MODE_OPTIONS = [
  { value: 'auto', label: 'Per site' },
  { value: 'none', label: 'Chrome' },
] as const;
const ON_OFF = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
] as const;
const WINDOW_OPTIONS = [
  { value: 'current', label: 'This window' },
  { value: 'all', label: 'All windows' },
] as const;

const onOff = (b: boolean) => (b ? 'on' : 'off');
const formatWhen = (ts: number) =>
  new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const StatTile = ({ value, label }: { value: number; label: string }) => (
  <div className="card flex flex-col gap-1 p-5 max-md:rounded-card-mobile max-md:p-4">
    <span className="text-display text-text-primary tabular-nums">
      <Suspense fallback={<span className="invisible tabular-nums">{value.toLocaleString()}</span>}>
        <StatCount value={value} />
      </Suspense>
    </span>
    <span className="text-caption text-text-muted">{label}</span>
  </div>
);

const NumberField = ({
  id,
  value,
  min,
  max,
  placeholder,
  suffix,
  onChange,
}: {
  id: string;
  value: number | '';
  min: number;
  max?: number;
  placeholder?: string;
  suffix?: string;
  onChange: (raw: string) => void;
}) => (
  <div className="flex items-center gap-2">
    <input
      id={id}
      type="number"
      inputMode="numeric"
      className="field field-sm w-20 text-right tabular-nums"
      min={min}
      max={max}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
    {suffix && <span className="text-caption text-text-muted">{suffix}</span>}
  </div>
);

const Options = () => {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [log, setLog] = useState<ActivityLogEntry[]>([]);
  const [section, setSection] = useState<SectionId>(sectionFromHash);
  const [newBlocklistEntry, setNewBlocklistEntry] = useState('');
  const [newRule, setNewRule] = useState<{ pattern: string; name: string; color: GroupColor }>({
    pattern: '',
    name: '',
    color: 'blue',
  });
  const [importError, setImportError] = useState<string | null>(null);
  const [importDone, setImportDone] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [blocklistError, setBlocklistError] = useState<string | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [restoreNotice, setRestoreNotice] = useState<{ id: string; text: string } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const life = { cancelled: false };
    const refreshLocal = async () => {
      const [st, sess, activity] = await Promise.all([getStats(), getSessions(), getActivityLog()]);
      if (life.cancelled) return;
      setStats(st);
      setSessions(sess);
      setLog(activity);
    };

    void (async () => {
      const s = await getSettings();
      if (life.cancelled) return;
      settingsRef.current = s;
      setSettings(s);
      applyTheme(s.theme);
      await refreshLocal();
      setLoaded(true);
    })();

    // Settings changed elsewhere (the popup's theme toggle, another device) apply live, and
    // replace our copy so the next edit here doesn't write a stale value back.
    const offSettings = onSettingsChanged((s) => {
      settingsRef.current = s;
      setSettings(s);
      applyTheme(s.theme);
    });
    // Stats, sessions and activity change while the popup is used; refresh on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshLocal();
    };
    const onHash = () => {
      setSection(sectionFromHash());
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('hashchange', onHash);
    return () => {
      life.cancelled = true;
      offSettings();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('hashchange', onHash);
      clearTimeout(flashTimer.current);
    };
  }, []);

  const update = async (patch: Partial<Settings>) => {
    const prev = settingsRef.current;
    const next = { ...prev, ...patch };
    settingsRef.current = next;
    setSettings(next);
    applyTheme(next.theme);
    const saved = await trySaveSettings(next);
    if (!saved.ok) {
      // Nothing was written: put the old values back, unless a newer edit already replaced ours.
      if (settingsRef.current === next) {
        settingsRef.current = prev;
        setSettings(prev);
        applyTheme(prev.theme);
      }
      setSavedFlash(false);
      setSaveError(saved.error);
      return;
    }
    setSaveError(null);
    await sendToBackground({ type: 'SETTINGS_UPDATED', settings: next });
    setSavedFlash(true);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => {
      setSavedFlash(false);
    }, 1500);
  };
  const set = (patch: Partial<Settings>) => {
    void update(patch);
  };

  const go = (id: SectionId) => {
    setSection(id);
    window.history.replaceState(null, '', `#${id}`);
  };

  const addBlocklistEntry = () => {
    const value = newBlocklistEntry.trim();
    if (!value) return;
    if (!settings.blocklist.includes(value)) {
      const blocklist = [...settings.blocklist, value];
      const tooBig = validateSettingsSize({ ...settingsRef.current, blocklist });
      if (tooBig) {
        setBlocklistError(tooBig);
        return;
      }
      set({ blocklist });
    }
    setBlocklistError(null);
    setNewBlocklistEntry('');
  };

  const removeBlocklistEntry = (entry: string) => {
    set({ blocklist: settings.blocklist.filter((e) => e !== entry) });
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
    const rules = [...settings.rules, rule];
    const tooBig = validateSettingsSize({ ...settingsRef.current, rules });
    if (tooBig) {
      setRuleError(tooBig);
      return;
    }
    setRuleError(null);
    set({ rules });
    setNewRule({ pattern: '', name: '', color: newRule.color });
  };

  const removeRule = (id: string) => {
    set({ rules: settings.rules.filter((r) => r.id !== id) });
  };

  const toggleRule = (id: string) => {
    set({ rules: settings.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)) });
  };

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
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importAllData(text);
      const [s, st, sess] = await Promise.all([getSettings(), getStats(), getSessions()]);
      settingsRef.current = s;
      setSettings(s);
      applyTheme(s.theme);
      setStats(st);
      setSessions(sess);
      setImportError(null);
      setImportDone(true);
    } catch (err) {
      setImportDone(false);
      setImportError(err instanceof Error ? err.message : 'That file could not be read.');
    }
    input.value = '';
  };

  const handleRestore = async (session: SavedSession) => {
    setRestoreNotice(null);
    try {
      const { failed } = await restoreSessionDetailed(session);
      if (failed.length > 0) {
        const text = `${plural(failed.length, 'tab')} couldn't be reopened`;
        setRestoreNotice({ id: session.id, text: failed.length === session.tabs.length ? `None of the ${plural(failed.length, 'tab')} could be reopened` : text });
      }
    } catch (e) {
      setRestoreNotice({ id: session.id, text: e instanceof Error ? e.message : 'The session could not be restored.' });
    }
  };

  const handleDeleteSession = async (id: string) => {
    await deleteSession(id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  const current = SECTIONS.find((s) => s.id === section) ?? OVERVIEW;

  const nullableNumber = (raw: string): number | null => {
    const n = Number(raw);
    return raw === '' || !Number.isFinite(n) || n < 1 ? null : Math.round(n);
  };

  const sectionBody: Record<SectionId, () => ReactNode> = {
    overview: () => (
      <div className="flex flex-col gap-8">
        <div className="grid grid-cols-3 gap-3 max-[560px]:grid-cols-1">
          <StatTile value={stats?.tabsGrouped ?? 0} label="Tabs grouped" />
          <StatTile value={stats?.groupsCreated ?? 0} label="Groups made" />
          <StatTile value={stats?.duplicatesClosed ?? 0} label="Duplicates closed" />
        </div>
        <SettingsCard title="Recent activity">
          {log.length === 0 ? (
            <EmptyRow>Nothing yet. Group some tabs from the popup and it shows up here.</EmptyRow>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {log.slice(0, 15).map((entry) => (
                <li key={entry.id} className="flex items-baseline justify-between gap-4 py-3">
                  <span className="min-w-0 text-body text-text-primary">{entry.message}</span>
                  <span className="flex-none text-caption tabular-nums text-text-muted">{formatWhen(entry.timestamp)}</span>
                </li>
              ))}
            </ul>
          )}
        </SettingsCard>
      </div>
    ),

    general: () => (
      <SettingsCard>
        <Row label="Theme" help="Auto follows your system. Syncs with the popup and with Chrome on your other devices.">
          <Segmented label="Theme" value={settings.theme} options={THEME_OPTIONS} onChange={(theme) => set({ theme })} />
        </Row>
        <Row label="Group colours" help="Per site keeps the same colour for a site every time. Chrome picks its own otherwise.">
          <Segmented
            label="Group colours"
            value={settings.colorMode}
            options={COLOR_MODE_OPTIONS}
            onChange={(colorMode) => set({ colorMode })}
          />
        </Row>
        <Row label="Categories" help="Put similar sites together, such as Social or Dev tools, instead of one group per site.">
          <Segmented
            label="Categories"
            value={onOff(settings.useCategories)}
            options={ON_OFF}
            onChange={(v) => set({ useCategories: v === 'on' })}
          />
        </Row>
      </SettingsCard>
    ),

    automation: () => (
      <SettingsCard>
        <Row label="Auto-group" help="Group new tabs as soon as they finish loading.">
          <Segmented
            label="Auto-group"
            value={onOff(settings.autoGroupEnabled)}
            options={ON_OFF}
            onChange={(v) => set({ autoGroupEnabled: v === 'on' })}
          />
        </Row>
        <Row label="Join existing groups" help="Add a new tab to a group that already has its name.">
          <Segmented
            label="Join existing groups"
            value={onOff(settings.autoAppendEnabled)}
            options={ON_OFF}
            onChange={(v) => set({ autoAppendEnabled: v === 'on' })}
          />
        </Row>
        <Row label="Windows" help="Which tabs the popup and Group all look at.">
          <Segmented
            label="Windows"
            value={settings.crossWindow ? 'all' : 'current'}
            options={WINDOW_OPTIONS}
            onChange={(v) => set({ crossWindow: v === 'all' })}
          />
        </Row>
        <Row label="Smallest group" htmlFor="min-group" help="How many tabs a site needs before Array suggests a group.">
          <NumberField
            id="min-group"
            value={settings.minGroupSize}
            min={1}
            max={10}
            suffix="tabs"
            onChange={(raw) => set({ minGroupSize: Math.min(10, Math.max(1, Math.round(Number(raw)) || 1)) })}
          />
        </Row>
        <Row label="Regroup every" htmlFor="periodic" help="Run Group all on a timer. Leave empty to turn it off.">
          <NumberField
            id="periodic"
            value={settings.periodicGroupingMinutes ?? ''}
            min={1}
            placeholder="Off"
            suffix="minutes"
            onChange={(raw) => set({ periodicGroupingMinutes: nullableNumber(raw) })}
          />
        </Row>
        <Row label="Badge after" htmlFor="nudge" help="Show a count on the toolbar icon once this many tabs are ungrouped. Empty turns it off.">
          <NumberField
            id="nudge"
            value={settings.tabThresholdNudge ?? ''}
            min={1}
            placeholder="Off"
            suffix="tabs"
            onChange={(raw) => set({ tabThresholdNudge: nullableNumber(raw) })}
          />
        </Row>
      </SettingsCard>
    ),

    rules: () => (
      <div className="flex flex-col gap-8">
        <SettingsCard title="New rule">
          <form
            className="flex flex-col gap-4 py-5"
            onSubmit={(e) => {
              e.preventDefault();
              addRule();
            }}
          >
            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 max-[560px]:grid-cols-1">
              <label className="flex flex-col gap-2">
                <span className="micro-label">Sites</span>
                <input
                  className="field field-sm font-mono"
                  placeholder="*.atlassian.net"
                  value={newRule.pattern}
                  onChange={(e) => {
                  setRuleError(null);
                  setNewRule({ ...newRule, pattern: e.target.value });
                }}
                />
              </label>
              <span className="flex h-9 items-center text-icon-inactive max-[560px]:hidden">
                <ArrowRightIcon size={14} />
              </span>
              <label className="flex flex-col gap-2">
                <span className="micro-label">Group</span>
                <input
                  className="field field-sm"
                  placeholder="Work"
                  value={newRule.name}
                  onChange={(e) => {
                  setRuleError(null);
                  setNewRule({ ...newRule, name: e.target.value });
                }}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="radiogroup" aria-label="Group colour" className="flex flex-wrap gap-1">
                {COLORS.map((c) => {
                  const selected = newRule.color === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={c}
                      title={c}
                      onClick={() => setNewRule({ ...newRule, color: c })}
                      className={`flex size-7 items-center justify-center rounded-pill border transition-colors duration-150 ${
                        selected ? 'border-text-primary' : 'border-transparent hover:border-border-input'
                      }`}
                    >
                      <GroupSwatch color={c} size="pick" />
                    </button>
                  );
                })}
              </div>
              <button
                type="submit"
                className="btn-primary"
                disabled={!newRule.pattern.trim() || !newRule.name.trim()}
              >
                <PlusIcon size={14} />
                Add rule
              </button>
            </div>
            {ruleError && <InlineError>{ruleError}</InlineError>}
          </form>
        </SettingsCard>

        <SettingsCard title={`Rules · ${settings.rules.length}`}>
          {settings.rules.length === 0 ? (
            <EmptyRow>No rules yet. Without rules, Array groups by site.</EmptyRow>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {settings.rules.map((rule) => (
                <li key={rule.id} className={`flex items-center gap-3 py-3 ${rule.enabled ? '' : 'text-text-muted'}`}>
                  <input
                    type="checkbox"
                    className="check"
                    checked={rule.enabled}
                    onChange={() => toggleRule(rule.id)}
                    aria-label={`${rule.enabled ? 'Turn off' : 'Turn on'} rule for ${rule.pattern}`}
                  />
                  {rule.color ? <GroupSwatch color={rule.color} /> : <span className="swatch border border-border-input" />}
                  <span
                    className={`w-44 flex-none truncate font-mono text-code max-[560px]:w-auto max-[560px]:min-w-0 max-[560px]:flex-initial ${rule.enabled ? 'text-text-secondary' : 'text-text-muted'}`}
                  >
                    {rule.pattern}
                  </span>
                  <ArrowRightIcon size={14} className="flex-none text-icon-inactive" />
                  <span className={`min-w-0 flex-1 truncate text-body ${rule.enabled ? 'text-text-primary' : 'text-text-muted'}`}>
                    {rule.name}
                  </span>
                  <button
                    type="button"
                    className="btn-icon is-danger"
                    onClick={() => removeRule(rule.id)}
                    aria-label={`Delete rule for ${rule.pattern}`}
                    title="Delete rule"
                  >
                    <TrashIcon size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SettingsCard>
      </div>
    ),

    blocklist: () => (
      <SettingsCard>
        <form
          className="flex gap-2 py-5"
          onSubmit={(e) => {
            e.preventDefault();
            addBlocklistEntry();
          }}
        >
          <input
            className="field field-sm flex-1 font-mono"
            placeholder="*.bank.com"
            value={newBlocklistEntry}
            onChange={(e) => {
              setBlocklistError(null);
              setNewBlocklistEntry(e.target.value);
            }}
            aria-label="Site to block"
            aria-invalid={blocklistError ? true : undefined}
          />
          <button type="submit" className="btn-ghost" disabled={!newBlocklistEntry.trim()}>
            <PlusIcon size={14} />
            Add
          </button>
        </form>
        {blocklistError ? (
          <InlineError className="-mt-2 pb-4">{blocklistError}</InlineError>
        ) : (
          <p className="-mt-2 pb-4 text-caption text-text-muted">Hostnames or patterns. A * matches any subdomain.</p>
        )}
        {settings.blocklist.length > 0 ? (
          <ul className="divide-y divide-border-subtle border-t border-border-subtle">
            {settings.blocklist.map((entry) => (
              <li key={entry} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate font-mono text-code text-text-secondary">{entry}</span>
                <button
                  type="button"
                  className="btn-icon is-danger"
                  onClick={() => removeBlocklistEntry(entry)}
                  aria-label={`Remove ${entry}`}
                  title="Remove"
                >
                  <CloseIcon size={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="border-t border-border-subtle">
            <EmptyRow>No blocked sites. Every site can be grouped.</EmptyRow>
          </div>
        )}
      </SettingsCard>
    ),

    sessions: () => (
      <SettingsCard>
        {sessions.length === 0 ? (
          <EmptyRow>No saved sessions. Use Save session in the popup to keep a window for later.</EmptyRow>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {sessions.map((session) => {
              const groupNames = [...new Set(session.tabs.map((t) => t.groupName).filter(Boolean))];
              return (
                <li key={session.id} className="flex items-center gap-3 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-value text-text-primary">{session.name}</p>
                    <p className="truncate text-caption text-text-muted">
                      {plural(session.tabs.length, 'tab')}
                      {groupNames.length > 0 ? ` in ${plural(groupNames.length, 'group')}` : ''} ·{' '}
                      {formatWhen(session.createdAt)}
                    </p>
                    {restoreNotice?.id === session.id && <InlineError>{restoreNotice.text}</InlineError>}
                  </div>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => void handleRestore(session)}>
                    <RestoreIcon size={14} />
                    Restore
                  </button>
                  <button
                    type="button"
                    className="btn-icon is-danger"
                    onClick={() => void handleDeleteSession(session.id)}
                    aria-label={`Delete ${session.name}`}
                    title="Delete session"
                  >
                    <TrashIcon size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SettingsCard>
    ),

    backup: () => (
      <SettingsCard>
        <Row label="Export" help="Settings, rules, blocklist, sessions and stats as one JSON file.">
          <button type="button" className="btn-primary" onClick={() => void handleExport()}>
            <DownloadIcon size={14} />
            Export
          </button>
        </Row>
        <Row
          label="Import"
          help={
            importError ? (
              <span className="text-error-text">Import failed: {importError}</span>
            ) : importDone ? (
              'Imported. Your settings and sessions are updated.'
            ) : (
              'Replaces your settings and sessions with the ones in an Array backup file.'
            )
          }
        >
          <button type="button" className={`btn-ghost ${importError ? 'btn-danger' : ''}`} onClick={() => importRef.current?.click()}>
            <UploadIcon size={14} />
            Import
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImport(e)}
            hidden
          />
        </Row>
      </SettingsCard>
    ),
  };

  return (
    <div className="min-h-dvh bg-bg-page md:pl-(--ybz-size-sidebar)">
      {/* Desktop: fixed 200px sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-(--ybz-size-sidebar) flex-col border-r border-border-default bg-surface-chrome px-3 py-8 md:flex">
        <div className="mb-6 flex items-center gap-2 px-3 text-text-primary">
          <ArrayMark size={16} />
          <span className="text-app-title uppercase text-text-muted">Array</span>
        </div>
        <nav aria-label="Settings sections" className="flex flex-col gap-0.5">
          {SECTIONS.map(({ id, label, icon: Icon }) => {
            const active = id === section;
            return (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-2.5 rounded-tab px-3 py-2 text-left text-body tracking-ui transition-colors duration-150 ${
                  active
                    ? 'bg-state-active font-medium text-text-primary'
                    : 'text-text-muted hover:bg-state-hover hover:text-text-secondary'
                }`}
              >
                <span className={active ? 'text-icon-active' : 'text-icon-inactive'}>
                  <Icon size={14} />
                </span>
                {label}
              </button>
            );
          })}
        </nav>
        <a
          href="https://yassine.benzriouil.com"
          target="_blank"
          rel="noreferrer"
          className="mt-auto px-3 text-caption text-text-muted transition-colors duration-150 hover:text-text-primary"
        >
          Made by YBZ
        </a>
      </aside>

      {/* Narrow: sticky top bar with the brand and a scrolling row of sections */}
      <div className="sticky top-0 z-(--ybz-z-raised) border-b border-border-default bg-surface-chrome md:hidden">
        <div className="flex items-center gap-2 px-5 pt-4 text-text-primary">
          <ArrayMark size={16} />
          <span className="text-app-title uppercase text-text-muted">Array</span>
        </div>
        <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto px-4 py-3 [scrollbar-width:none]">
          {SECTIONS.map(({ id, label }) => {
            const active = id === section;
            return (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={active ? 'page' : undefined}
                className={`flex-none rounded-tab px-3 py-1.5 text-tab transition-colors duration-150 ${
                  active ? 'bg-state-active text-text-primary' : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>
      </div>

      <main className="px-panel-x-mobile pb-panel-bottom-mobile pt-panel-top-mobile md:px-panel-x md:pb-12 md:pt-panel-top">
        <div className="max-w-(--ybz-size-panel-wide)">
          <header className="mb-8">
            <h1 className="text-headline-mobile text-text-primary md:text-headline">{current.label}</h1>
            <p className="mt-2 text-body text-text-muted">
              {current.intro}{' '}
              <span aria-live="polite" className="text-text-secondary">
                {savedFlash && !saveError ? 'Saved.' : ''}
              </span>
            </p>
            {saveError && <InlineError className="mt-2">Not saved. {saveError}</InlineError>}
          </header>
          {loaded ? sectionBody[section]() : <p className="text-body text-text-muted">Loading your settings…</p>}
          {loaded && ['general', 'automation', 'rules', 'blocklist'].includes(section) && (
            <p className="mt-6 px-1 text-caption text-text-muted">Changes save automatically.</p>
          )}
        </div>
      </main>
    </div>
  );
};

export default Options;
