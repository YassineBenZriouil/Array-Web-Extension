import type { ReactNode } from 'react';

/** A settings card: optional micro-label title above a surface-card of rows (YBZ settings pattern). */
export const SettingsCard = ({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) => (
  <section className={className}>
    {title && <h2 className="micro-label mb-2 px-1">{title}</h2>}
    <div className="card px-5 max-md:rounded-card-mobile max-md:px-4">{children}</div>
  </section>
);

interface RowProps {
  label: string;
  help?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  /** Dims a row whose parent setting is off (it stays visible so it can be found). */
  dimmed?: boolean;
}

/**
 * A settings row: label and help on the left, the control on the right, a hairline below.
 * Under 560px the control drops under its label.
 */
export const Row = ({ label, help, htmlFor, children, dimmed = false }: RowProps) => (
  <div
    className={`flex flex-col gap-3 border-b border-border-subtle py-4 last:border-b-0 min-[560px]:flex-row min-[560px]:items-center min-[560px]:justify-between min-[560px]:gap-6 ${
      dimmed ? 'opacity-40' : ''
    }`}
  >
    <div className="min-w-0">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="micro-label">
          {label}
        </label>
      ) : (
        <p className="micro-label">{label}</p>
      )}
      {help && <p className="mt-1 max-w-80 text-caption text-text-muted">{help}</p>}
    </div>
    <div className="flex-none">{children}</div>
  </div>
);

export const EmptyRow = ({ children }: { children: ReactNode }) => (
  <p className="py-5 text-body text-text-muted">{children}</p>
);

/** An inline error line under a form or row: the YBZ error colour, announced to screen readers. */
export const InlineError = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <p role="alert" className={`text-caption text-error-text ${className}`}>
    {children}
  </p>
);
