// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { oneTabAtATime } from '../src/lib/tabLock.ts';

// Node has the locks of the browser since 24; here they are made as the browser has them.
function fakeLocks() {
  let holder: { reject: (e: unknown) => void } | null = null;
  const waiting: (() => void)[] = [];
  const next = () => {
    holder = null;
    waiting.shift()?.();
  };
  const request = (
    _: string,
    o: { signal?: AbortSignal; steal?: boolean },
    run: () => Promise<void>,
  ) =>
    // prettier-ignore
    new Promise<void>((resolve, reject) => {
      const take = () => {
        const me = { reject };
        holder = me;
        run().then(
          () => {
            resolve();
            if (holder === me) next();
          },
          (e: unknown) => {
            reject(e);
            if (holder === me) next();
          },
        );
      };
      if (o.steal) {
        holder?.reject(new DOMException('stolen', 'AbortError'));
        return take();
      }
      if (!holder) return take();
      waiting.push(take);
      o.signal?.addEventListener('abort', () => {
        waiting.splice(waiting.indexOf(take), 1);
        reject(new DOMException('waited', 'AbortError'));
      });
    });
  return { request } as unknown as LockManager;
}
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('one tab at a time', () => {
  it('waits for a tab that works, and runs after it', async () => {
    const locks = fakeLocks();
    const seen: string[] = [];
    const a = oneTabAtATime(async () => {
      await pause(20);
      seen.push('a');
    }, locks, 500); // prettier-ignore
    const b = oneTabAtATime(async () => void seen.push('b'), locks, 500);
    await Promise.all([a, b]);
    expect(seen).toEqual(['a', 'b']);
  });

  it('does not wait for ever for a tab that hangs', async () => {
    const locks = fakeLocks();
    const stuck = oneTabAtATime(() => new Promise(() => undefined), locks, 30);
    let ran = 0;
    await oneTabAtATime(async () => void ran++, locks, 30);
    expect(ran).toBe(1);
    // The one that lost it ends without an error.
    await stuck;
    await oneTabAtATime(async () => void ran++, locks, 30);
    expect(ran).toBe(2);
  });

  it('hands on what went wrong in the work itself', async () => {
    await expect(oneTabAtATime(() => Promise.reject(new Error('no')), fakeLocks(), 30)).rejects.toThrow('no'); // prettier-ignore
  });
});
