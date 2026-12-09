import { useId, useState } from 'react';
import type { GroupColor } from '../../types';
import { isGroupColor } from '../../utils/parse';
import GroupSwatch from '../GroupSwatch/GroupSwatch';
import Segmented from '../Segmented/Segmented';
import { BookmarkIcon, ChevronRightIcon, CloseIcon, PauseIcon, WindowIcon } from '../icons/Icons';

const COLORS: GroupColor[] = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
const COLLAPSE_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'collapsed', label: 'Collapsed' },
] as const;

interface ExistingGroupCardProps {
  group: chrome.tabGroups.TabGroup;
  tabs: chrome.tabs.Tab[];
  otherGroups: chrome.tabGroups.TabGroup[];
  onRename: (groupId: number, name: string) => void;
  onRecolor: (groupId: number, color: GroupColor) => void;
  onToggleCollapsed: (groupId: number, collapsed: boolean) => void;
  onClose: (groupId: number) => void;
  onMerge: (targetGroupId: number, sourceGroupId: number) => void;
  onBookmarkAll: (groupId: number) => void;
  onMoveToNewWindow: (groupId: number) => void;
  onDiscardAll: (tabIds: number[]) => void;
}

/** One Chrome tab group as a row; expands in place to manage it. Renders an <li>. */
const ExistingGroupCard = ({
  group,
  tabs,
  otherGroups,
  onRename,
  onRecolor,
  onToggleCollapsed,
  onClose,
  onMerge,
  onBookmarkAll,
  onMoveToNewWindow,
  onDiscardAll,
}: ExistingGroupCardProps) => {
  const [editingName, setEditingName] = useState(group.title ?? '');
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const tabIds = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);
  const label = group.title || 'Untitled group';

  const commitName = () => {
    const name = editingName.trim();
    if (name && name !== group.title) onRename(group.id, name);
  };

  return (
    <li>
      <div className="flex min-h-11 items-center gap-3 py-1 pl-4 pr-1.5">
        <GroupSwatch color={group.color} />
        <input
          className="-ml-1.5 h-7 min-w-0 flex-1 rounded-tab border border-transparent bg-transparent px-1.5 text-value text-text-primary outline-none transition-colors duration-150 placeholder:text-text-placeholder hover:border-border-input focus:border-focus-ring"
          value={editingName}
          placeholder="Untitled group"
          onChange={(e) => setEditingName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          aria-label={`Rename ${label}`}
        />
        <span className="text-caption tabular-nums text-text-muted">{tabs.length === 1 ? '1 tab' : `${tabs.length} tabs`}</span>
        <button
          type="button"
          className="btn-icon"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          aria-controls={bodyId}
          aria-label={expanded ? `Hide options for ${label}` : `Show options for ${label}`}
        >
          <ChevronRightIcon
            size={14}
            className={`transition-transform duration-200 ease-enter ${expanded ? 'rotate-90' : ''}`}
          />
        </button>
      </div>

      {expanded && (
        <div id={bodyId} className="flex flex-col gap-4 border-t border-border-subtle bg-bg-recessed px-4 pb-4 pt-3">
          <div className="flex flex-col gap-2">
            <span className="micro-label" id={`${bodyId}-color`}>
              Colour
            </span>
            <div role="radiogroup" aria-labelledby={`${bodyId}-color`} className="flex flex-wrap gap-1">
              {COLORS.map((c) => {
                const selected = group.color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={c}
                    title={c}
                    onClick={() => {
                      if (isGroupColor(c) && !selected) onRecolor(group.id, c);
                    }}
                    className={`flex size-7 items-center justify-center rounded-pill border transition-colors duration-150 ${
                      selected ? 'border-text-primary' : 'border-transparent hover:border-border-input'
                    }`}
                  >
                    <GroupSwatch color={c} size="pick" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="micro-label">In the tab strip</span>
            <Segmented
              label="Tab strip"
              size="sm"
              value={group.collapsed ? 'collapsed' : 'open'}
              options={COLLAPSE_OPTIONS}
              onChange={(v) => onToggleCollapsed(group.id, v === 'collapsed')}
            />
          </div>

          {otherGroups.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <label className="micro-label" htmlFor={`${bodyId}-merge`}>
                Merge into
              </label>
              <span className="relative w-44">
                <select
                  id={`${bodyId}-merge`}
                  className="field field-sm w-full"
                  defaultValue=""
                  onChange={(e) => {
                    const targetId = Number(e.target.value);
                    if (targetId) onMerge(targetId, group.id);
                  }}
                >
                  <option value="" disabled>
                    Choose a group
                  </option>
                  {otherGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title || 'Untitled group'}
                    </option>
                  ))}
                </select>
                <ChevronRightIcon
                  size={14}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-icon-inactive"
                />
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-ghost btn-sm justify-start" onClick={() => onBookmarkAll(group.id)}>
              <BookmarkIcon size={14} />
              Bookmark all
            </button>
            <button type="button" className="btn-ghost btn-sm justify-start" onClick={() => onMoveToNewWindow(group.id)}>
              <WindowIcon size={14} />
              New window
            </button>
            <button type="button" className="btn-ghost btn-sm justify-start" onClick={() => onDiscardAll(tabIds)}>
              <PauseIcon size={14} />
              Suspend tabs
            </button>
            <button type="button" className="btn-ghost btn-sm btn-danger justify-start" onClick={() => onClose(group.id)}>
              <CloseIcon size={14} />
              Close tabs
            </button>
          </div>
        </div>
      )}
    </li>
  );
};

export default ExistingGroupCard;
