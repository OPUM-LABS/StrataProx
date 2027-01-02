// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newGuest } from '../src/engine/guestList.ts';
import { newProject } from '../src/store/newProject.ts';
import { editGuest, guestBefore, keepEditsOf } from '../src/store/guestEdits.ts';
import { projectStore } from '../src/store/projectStore.ts';

// Node has no localStorage, and the store of the app saves every change.
vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

const store = () => projectStore.getState();
const stored = (id: number) => store().guests.find((g) => g.id === id)!;

describe('discarding the changes to a guest', () => {
  beforeEach(() => {
    store().resetProject();
    keepEditsOf(undefined);
    store().saveGuest({ ...newGuest('linux', []), id: 100, cores: 2 });
  });

  it('goes back over several changes, a new ID included', () => {
    const before = stored(100);
    expect(guestBefore(before)).toBeNull();
    editGuest(stored(100), { ...stored(100), cores: 8 });
    editGuest(stored(100), { ...stored(100), id: 300 });
    keepEditsOf(300);
    expect(guestBefore(stored(300))).toEqual(before);
    store().saveGuest(guestBefore(stored(300))!, 300);
    expect(store().guests).toEqual([before]);
    expect(guestBefore(stored(100))).toBeNull();
  });

  it('has nothing to discard when the old value is entered again', () => {
    editGuest(stored(100), { ...stored(100), cores: 8 });
    editGuest(stored(100), { ...stored(100), cores: 2 });
    expect(guestBefore(stored(100))).toBeNull();
  });

  it('is final once another guest or the overview is open', () => {
    editGuest(stored(100), { ...stored(100), cores: 8 });
    keepEditsOf(undefined);
    expect(guestBefore(stored(100))).toBeNull();
  });

  it('never brings a guest of the previous project into a loaded one', () => {
    editGuest(stored(100), { ...stored(100), cores: 8 });
    const copy = { ...stored(100) };
    store().loadProject({ ...newProject(), guests: [copy] });
    expect(guestBefore(stored(100))).toBeNull();
  });
});
