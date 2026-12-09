import SplitFlapText from './SplitFlapText/SplitFlapText';
import { useReducedMotion } from './useReducedMotion';

interface TabCounterProps { count: number; className?: string }

/**
 * The popup's React Bits piece: the open-tab count on split-flap tiles, a nod to FlipClock.
 * A deliberate exception to the 300ms motion rule, limited to this number. It is cheap:
 * CSS keyframes plus one requestAnimationFrame loop that stops once the digits settle
 * (single phrase, no cycling), and it only runs again when the count changes.
 *
 * Monochrome via tokens: the "minimal" tile style drops the vendored board gradients and
 * shadows, and the colour is a CSS variable, so the theme class switches it live with no
 * re-read. Reduced motion renders the plain number.
 */
const TabCounter = ({ count, className = '' }: TabCounterProps) => {
  const reduced = useReducedMotion();
  const text = String(count);

  if (reduced) {
    return <span className={`array-flap-static tabular-nums ${className}`}>{text}</span>;
  }

  return (
    <SplitFlapText
      text={text}
      padTo={text.length}
      charset="numeric"
      tileStyle="minimal"
      flipsPerChar={5}
      flipDuration={0.08}
      stagger={0.06}
      intro
      loop={false}
      gap={1}
      fontSize="var(--array-flap-size)"
      textColor="var(--ybz-color-text-primary)"
      tileColor="transparent"
      className={`array-flap ${className}`}
      style={{
        fontFamily: 'var(--ybz-font-family-digit)',
        fontWeight: 'var(--ybz-font-weight-bold)',
        letterSpacing: 'var(--ybz-tracking-display)',
      }}
    />
  );
};

export default TabCounter;
