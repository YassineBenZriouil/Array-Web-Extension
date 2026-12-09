import CountUp from './CountUp/CountUp';
import { useReducedMotion } from './useReducedMotion';

interface StatCountProps { value: number; className?: string }

/**
 * The options page's React Bits piece: Overview's lifetime stats count up from 0 when the
 * section opens. A deliberate exception to the 300ms motion rule, limited to these numbers.
 * Count mode only (the roll mode blurs digits, and the system has no blur). The colour is
 * inherited from the surrounding text class, so it follows the theme. Reduced motion shows
 * the plain value. Loaded lazily from Options so `motion` stays out of the popup bundle.
 */
const StatCount = ({ value, className = '' }: StatCountProps) => {
  const reduced = useReducedMotion();
  if (reduced) return <span className={`tabular-nums ${className}`}>{value.toLocaleString()}</span>;
  return <CountUp key={value} from={0} to={value} duration={1.2} separator="," trigger="load" easing="easeOut" className={className} />;
};

export default StatCount;
