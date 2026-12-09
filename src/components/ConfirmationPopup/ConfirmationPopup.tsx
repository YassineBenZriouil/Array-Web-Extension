import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CloseIcon } from '../icons/Icons';

interface ConfirmationPopupProps {
  defaultName?: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
  showInput?: boolean;
  title?: string;
  subtitle?: string;
  inputLabel?: string;
  confirmLabel?: string;
  /** Optional per-tab checklist so the user can deselect specific tabs before confirming. */
  tabs?: chrome.tabs.Tab[];
  excludedTabIds?: Set<number>;
  onToggleTab?: (tabId: number) => void;
}

const FOCUSABLE_SELECTOR = 'button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])';

/**
 * YBZ prompt dialog: a card on the scrim with one field, Cancel (ghost) then the primary.
 * Real focus trap, role="dialog" + aria-modal; Enter confirms, Escape cancels.
 */
const ConfirmationPopup = ({
  defaultName = '',
  onConfirm,
  onCancel,
  showInput = true,
  title = 'Name this group',
  subtitle = 'Pick the tabs to include and name the group.',
  inputLabel = 'Group name',
  confirmLabel = 'Confirm',
  tabs,
  excludedTabIds,
  onToggleTab,
}: ConfirmationPopupProps) => {
  const [groupName, setGroupName] = useState(defaultName);
  const containerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const subtitleId = useId();

  // Latest values for the document-level listeners, so they register once.
  const latest = useRef<{ onCancel: () => void; confirm: () => void }>({ onCancel, confirm: () => undefined });
  const handleConfirm = () => {
    onConfirm(groupName.trim() || defaultName);
  };
  useEffect(() => {
    latest.current = { onCancel, confirm: handleConfirm };
  });

  const includedCount = tabs ? tabs.filter((t) => t.id === undefined || !excludedTabIds?.has(t.id)).length : 0;
  const nothingSelected = tabs !== undefined && tabs.length > 0 && includedCount === 0;

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type === 'text') {
      e.preventDefault();
      if (!nothingSelected) handleConfirm();
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const input = container.querySelector<HTMLInputElement>('input[type="text"]');
    if (input) {
      input.focus();
      input.select();
    } else {
      (container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? container).focus();
    }

    const trapFocus = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        latest.current.onCancel();
        return;
      }
      if (e.key === 'Enter' && !showInput && !(e.target instanceof HTMLButtonElement)) {
        latest.current.confirm();
        return;
      }
      if (e.key !== 'Tab') return;

      const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const first = nodes[0];
      const last = nodes.at(-1);
      if (!first || !last) return;

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', trapFocus);
    return () => {
      document.removeEventListener('keydown', trapFocus);
    };
  }, [showInput]);

  return (
    <div
      className="fixed inset-0 z-(--ybz-z-palette) flex items-center justify-center bg-scrim p-4"
      onKeyDown={handleKeyDown}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        tabIndex={-1}
        className="card flex max-h-full w-full max-w-(--ybz-dialog-width) flex-col overflow-hidden rounded-card outline-none"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            <h3 id={titleId} className="text-title text-text-primary">
              {title}
            </h3>
            <p id={subtitleId} className="mt-1 text-caption text-text-muted">
              {subtitle}
            </p>
          </div>
          <button type="button" className="btn-icon -mr-1.5 -mt-1.5" onClick={onCancel} aria-label="Close">
            <CloseIcon size={14} />
          </button>
        </div>

        <div className="mt-4 flex min-h-0 flex-col gap-3 px-5">
          {showInput && (
            <input
              type="text"
              className="field flex-none"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={defaultName}
              aria-label={inputLabel}
            />
          )}

          {tabs && tabs.length > 0 && (
            <div className="flex min-h-0 flex-col">
              <div className="mb-1 flex flex-none items-baseline justify-between">
                <span className="micro-label">Tabs</span>
                <span className="text-caption tabular-nums text-text-muted">
                  {includedCount} of {tabs.length}
                </span>
              </div>
              <ul
                className="-mx-2 min-h-0 overflow-y-auto"
                aria-label="Tabs to include in this group"
              >
                {tabs.map((tab) => {
                  const included = tab.id === undefined || !excludedTabIds?.has(tab.id);
                  return (
                    <li key={tab.id ?? tab.url}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-tab px-2 py-1.5 transition-colors duration-150 hover:bg-state-hover">
                        <input
                          type="checkbox"
                          className="check"
                          checked={included}
                          onChange={() => {
                            if (tab.id !== undefined) onToggleTab?.(tab.id);
                          }}
                        />
                        {tab.favIconUrl && (
                          <img src={tab.favIconUrl} alt="" width={16} height={16} className="size-4 flex-none" />
                        )}
                        <span className={`min-w-0 flex-1 truncate text-body ${included ? 'text-text-primary' : 'text-text-muted'}`}>
                          {tab.title || tab.url}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-border-subtle px-5 py-4">
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm} disabled={nothingSelected}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationPopup;
