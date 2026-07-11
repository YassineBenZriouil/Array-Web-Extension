import React, { useEffect, useRef, useState } from 'react';
import './ConfirmationPopup.css';

interface ConfirmationPopupProps {
  defaultName?: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
  showInput?: boolean;
  title?: string;
  subtitle?: string;
  /** Optional per-tab checklist so the user can deselect specific tabs before confirming. */
  tabs?: chrome.tabs.Tab[];
  excludedTabIds?: Set<number>;
  onToggleTab?: (tabId: number) => void;
}

const FOCUSABLE_SELECTOR = 'button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])';

const ConfirmationPopup: React.FC<ConfirmationPopupProps> = ({
  defaultName = '',
  onConfirm,
  onCancel,
  showInput = true,
  title = 'Name this group',
  subtitle = 'Enter a name for your new tab group',
  tabs,
  excludedTabIds,
  onToggleTab,
}) => {
  const [groupName, setGroupName] = useState(defaultName);
  const containerRef = useRef<HTMLDivElement>(null);
  const titleId = 'confirmation-popup-title';

  const handleConfirm = () => {
    onConfirm(groupName.trim() || defaultName);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleConfirm();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    (focusables[0] ?? container).focus();

    const trapFocus = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
        return;
      }
      if (e.key !== 'Tab') return;

      const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', trapFocus);
    return () => document.removeEventListener('keydown', trapFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When there's no text input, Enter/Escape still need a home even if nothing is focused.
  useEffect(() => {
    if (!showInput) {
      const handleWindowKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
          handleConfirm();
        }
      };
      window.addEventListener('keydown', handleWindowKeyDown);
      return () => window.removeEventListener('keydown', handleWindowKeyDown);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showInput, groupName, defaultName]);

  return (
    <div className="popup-overlay" onKeyDown={handleKeyDown}>
      <div
        className="popup-container"
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h3 className="popup-title" id={titleId}>
          {title}
        </h3>
        <p className="popup-subtitle">{subtitle}</p>

        {showInput && (
          <input
            type="text"
            className="popup-input"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder={defaultName}
            aria-label="Group name"
          />
        )}

        {tabs && tabs.length > 0 && (
          <ul className="popup-tab-list" aria-label="Tabs to include in this group">
            {tabs.map((tab) => {
              const included = tab.id === undefined || !excludedTabIds?.has(tab.id);
              return (
                <li key={tab.id ?? tab.url} className="popup-tab-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={() => tab.id !== undefined && onToggleTab?.(tab.id)}
                    />
                    {tab.favIconUrl && <img src={tab.favIconUrl} alt="" className="popup-tab-favicon" />}
                    <span className="popup-tab-title">{tab.title || tab.url}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <div className="popup-buttons">
          <button className="popup-button cancel" onClick={onCancel}>
            Cancel
          </button>
          <button className="popup-button confirm" onClick={handleConfirm}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationPopup;
