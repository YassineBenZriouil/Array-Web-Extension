import React, { useState } from 'react';
import './ConfirmationPopup.css';

interface ConfirmationPopupProps {
  defaultName?: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
  showInput?: boolean;
  title?: string;
  subtitle?: string;
}

const ConfirmationPopup: React.FC<ConfirmationPopupProps> = ({ 
  defaultName = '', 
  onConfirm, 
  onCancel, 
  showInput = true,
  title = "Name this group",
  subtitle = "Enter a name for your new tab group"
}) => {
  const [groupName, setGroupName] = useState(defaultName);

  const handleConfirm = () => {
    // If input is empty, use the default name
    onConfirm(groupName.trim() || defaultName);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleConfirm();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  };

  // Add listener for keydown on window if input is not shown (since specific input won't be focused)
  React.useEffect(() => {
    if (!showInput) {
      const handleWindowKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          handleConfirm();
        } else if (e.key === 'Escape') {
          onCancel();
        }
      };
      window.addEventListener('keydown', handleWindowKeyDown);
      return () => window.removeEventListener('keydown', handleWindowKeyDown);
    }
  }, [showInput, groupName, defaultName]); // dependencies for closure variables

  return (
    <div className="popup-overlay">
      <div className="popup-container">
        <h3 className="popup-title">{title}</h3>
        <p className="popup-subtitle">{subtitle}</p>
        
        {showInput && (
          <input 
            type="text" 
            className="popup-input"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder={defaultName}
            onKeyDown={handleKeyDown}
            autoFocus
          />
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
