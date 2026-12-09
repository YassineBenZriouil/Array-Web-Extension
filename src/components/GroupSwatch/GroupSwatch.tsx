interface GroupSwatchProps { color: string; size?: 'dot' | 'pick'; className?: string }

/**
 * A Chrome tab-group colour shown as data: the small dot that identifies a group's real
 * colour in the tab strip. The only place the --array-group-* hues may appear.
 */
const GroupSwatch = ({ color, size = 'dot', className = '' }: GroupSwatchProps) => (
  <span
    aria-hidden="true"
    className={`swatch ${className}`}
    style={{
      background: `var(--array-group-${color})`,
      ...(size === 'pick' ? { width: 'var(--array-swatch-pick)', height: 'var(--array-swatch-pick)' } : {}),
    }}
  />
);

export default GroupSwatch;
