import { useRef, type KeyboardEvent } from 'react';

export interface SegmentedOption<T extends string> { value: T; label: string }

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** Stretch options to share the full width (narrow layouts). */
  block?: boolean;
  size?: 'md' | 'sm';
}

/**
 * YBZ segmented control (docs/components/segmented-control.md): a radiogroup on the
 * chrome surface; the selected option is a state-active pill. Also the system's toggle
 * (On | Off), since it has no iOS-style switch. Arrow keys move the selection.
 */
const Segmented = <T extends string>({ label, value, options, onChange, block = false, size = 'md' }: SegmentedProps<T>) => {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const nextIndex = (index + step + options.length) % options.length;
    const next = options[nextIndex];
    if (!next) return;
    onChange(next.value);
    refs.current[nextIndex]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`${block ? 'flex w-full' : 'inline-flex'} flex-none rounded-control border border-border-subtle bg-surface-chrome p-[3px]`}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={`${block ? 'flex-1' : ''} ${size === 'sm' ? 'px-2.5 py-1 text-caption' : 'min-w-16 px-3 py-1.5 text-tab'} whitespace-nowrap rounded-tab transition-colors duration-200 ease-enter ${
              selected ? 'bg-state-active text-text-primary' : 'text-text-muted hover:text-text-secondary'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default Segmented;
