// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fold } from '../src/lib/foldMotion.ts';

/** What closes is hidden before its motion lets go: else it stands there open for one picture. */

interface Motion {
  options: KeyframeAnimationOptions;
  onfinish: (() => void) | null;
  cancel: () => void;
}

let calm = false;
let steps: string[] = [];

function part() {
  const motions: Motion[] = [];
  const el = {
    offsetHeight: 600,
    parentElement: {},
    getBoundingClientRect: () => ({ height: 600 }),
    animate: (_: Keyframe[], options: KeyframeAnimationOptions) => {
      const motion: Motion = { options, onfinish: null, cancel: () => steps.push('let go') };
      motions.push(motion);
      return motion;
    },
  };
  return { el: el as unknown as HTMLElement, motions };
}

beforeEach(() => {
  calm = false;
  steps = [];
  vi.useFakeTimers();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: calm }), setTimeout });
  vi.stubGlobal('getComputedStyle', () => ({ rowGap: '0px', opacity: '1' }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('folding closed', () => {
  it('holds the closed end and hides the part before it lets go', () => {
    const { el, motions } = part();
    fold(el, false, () => steps.push('hidden'));
    expect(motions[0]!.options.fill).toBe('forwards');
    motions[0]!.onfinish!();
    expect(steps).toEqual(['hidden', 'let go']);
  });

  it('ends once, also when the browser tells it late', () => {
    const { el, motions } = part();
    fold(el, false, () => steps.push('hidden'));
    vi.advanceTimersByTime(1000);
    motions[0]!.onfinish!();
    expect(steps).toEqual(['hidden', 'let go']);
  });

  it('does not hide what was opened again on the way', () => {
    const { el, motions } = part();
    fold(el, false, () => steps.push('hidden'));
    fold(el, true, () => steps.push('open'));
    motions[0]!.onfinish!();
    vi.advanceTimersByTime(1000);
    expect(steps).not.toContain('hidden');
    expect(steps).toContain('open');
  });

  it('is there at once with less motion asked for', () => {
    calm = true;
    const { el, motions } = part();
    fold(el, false, () => steps.push('hidden'));
    expect(motions).toEqual([]);
    expect(steps).toEqual(['hidden']);
  });
});
