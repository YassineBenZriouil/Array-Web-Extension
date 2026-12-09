import { useEffect, useRef } from 'react';

interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  durationMs?: number;
  /** `error` outlines the toast in the error colour and announces it assertively. */
  tone?: 'default' | 'error';
}

/** YBZ toast: a card at the bottom of the view, one optional text action, gone after 5s. */
const Toast = ({ message, actionLabel, onAction, onDismiss, durationMs = 5000, tone = 'default' }: ToastProps) => {
  const isError = tone === 'error';
  // Keep the latest callback without restarting the timer on every parent render.
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    const timer = setTimeout(() => {
      dismissRef.current();
    }, durationMs);
    return () => {
      clearTimeout(timer);
    };
  }, [message, durationMs]);

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`fixed inset-x-3 bottom-3 z-(--ybz-z-sheet) flex items-center gap-3 rounded-control border bg-surface-card py-2 pl-4 pr-2 ${
        isError ? 'border-error-border' : 'border-border-input'
      }`}
    >
      <span
        className={`min-w-0 flex-1 text-body text-text-primary ${isError ? 'line-clamp-3' : 'truncate'}`}
        title={isError ? message : undefined}
      >
        {message}
      </span>
      {actionLabel && onAction && (
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={() => {
            onAction();
            onDismiss();
          }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};

export default Toast;
