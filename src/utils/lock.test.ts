import { afterEach, describe, expect, it, vi } from 'vitest';
import { withLock } from './lock';

describe('withLock', () => {
  it('runs same-name sections one at a time, in order', async () => {
    const events: string[] = [];
    const section = (name: string) =>
      withLock('test', async () => {
        events.push(`start ${name}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        events.push(`end ${name}`);
        return name;
      });
    expect(await Promise.all([section('a'), section('b')])).toEqual(['a', 'b']);
    expect(events).toEqual(['start a', 'end a', 'start b', 'end b']);
  });

  it('a failing section does not block the next one', async () => {
    await expect(withLock('test-fail', () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(await withLock('test-fail', () => Promise.resolve(1))).toBe(1);
  });
});

describe('withLock without the Web Locks API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to an in-context promise chain that still serialises', async () => {
    vi.stubGlobal('navigator', {});
    let active = 0;
    let maxActive = 0;
    const section = () =>
      withLock('fallback', async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 2));
        active -= 1;
      });
    await Promise.all([section(), section(), section()]);
    expect(maxActive).toBe(1);
    await expect(withLock('fallback', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(await withLock('fallback', () => Promise.resolve('ok'))).toBe('ok');
  });
});
