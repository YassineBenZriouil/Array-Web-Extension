import type { GroupColor } from '../types';

export const GROUP_COLORS: GroupColor[] = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
];

/** Simple deterministic string hash (djb2) so a given key always maps to the same color. */
const hashString = (value: string): number => {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return Math.abs(hash);
};

/** Same key (e.g. a domain) always yields the same color across sessions. */
export const colorForKey = (key: string): GroupColor => {
  const index = hashString(key.toLowerCase()) % GROUP_COLORS.length;
  return GROUP_COLORS[index] ?? 'grey';
};
