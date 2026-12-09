import { useState } from 'react';
import './ExistingGroupCard.css';
import type { GroupColor } from '../../types';
import { isGroupColor } from '../../utils/parse';

const COLORS: GroupColor[] = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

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

const ExistingGroupCard: React.FC<ExistingGroupCardProps> = ({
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
}) => {
  const [editingName, setEditingName] = useState(group.title ?? '');
  const [expanded, setExpanded] = useState(false);
  const tabIds = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);

  return (
    <div className="existing-group-card">
      <div className="existing-group-header">
        <span className={`color-dot color-${group.color}`} />
        <input
          className="existing-group-name-input"
          value={editingName}
          onChange={(e) => setEditingName(e.target.value)}
          onBlur={() => editingName.trim() && editingName !== group.title && onRename(group.id, editingName.trim())}
          aria-label="Group name"
        />
        <span className="existing-group-count">{tabs.length}</span>
        <button className="existing-group-toggle" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}>
          {expanded ? '▾' : '▸'}
        </button>
      </div>

      {expanded && (
        <div className="existing-group-body">
          <div className="existing-group-row">
            <label>
              Color
              <select value={group.color} onChange={(e) => {
                  const color = e.target.value;
                  if (isGroupColor(color)) onRecolor(group.id, color);
                }}>
                {COLORS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={group.collapsed}
                onChange={(e) => onToggleCollapsed(group.id, e.target.checked)}
              />
              Collapsed
            </label>
          </div>

          {otherGroups.length > 0 && (
            <div className="existing-group-row">
              <label>
                Merge into
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const targetId = Number(e.target.value);
                    if (targetId) onMerge(targetId, group.id);
                  }}
                >
                  <option value="" disabled>
                    Choose group…
                  </option>
                  {otherGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title || 'Untitled'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="existing-group-actions">
            <button onClick={() => onBookmarkAll(group.id)}>Bookmark all</button>
            <button onClick={() => onMoveToNewWindow(group.id)}>Move to new window</button>
            <button onClick={() => onDiscardAll(tabIds)}>Suspend tabs</button>
            <button className="danger" onClick={() => onClose(group.id)}>
              Close group
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExistingGroupCard;
