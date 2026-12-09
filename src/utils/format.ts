/** "1 tab", "4 tabs", "0 tabs". Pass `many` for irregular plurals. */
export const plural = (n: number, word: string, many = `${word}s`): string =>
  `${String(n)} ${n === 1 ? word : many}`;
