// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { atOnce } from './foldMotion.ts';
import { scrollToElement } from './scroll.ts';
import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from './appInfo.ts';

/**
 * The sections of the open page: which exist (for the list in the wizard's step rail), which
 * are folded, and the worst open finding in each, so a folded section still shows it.
 */

export type SectionMark = 'critical' | 'warning' | 'question';

export interface SectionEntry {
  id: string;
  title: string;
  /** Starts folded, e.g. a plan step already done, until it is opened by hand. */
  startsFolded: boolean;
  /** The heading it stands under on a page with several (`data-block`). */
  block?: string;
}

interface State {
  /** In page order. */
  sections: readonly SectionEntry[];
  /** Folded by hand. */
  folded: ReadonlySet<string>;
  /** Opened by hand, for those that start folded. */
  opened: ReadonlySet<string>;
  marks: Readonly<Record<string, SectionMark>>;
}

/** Folded sections survive a reload, per browser tab; a new visit starts with all open. */
const KEY = `${STORAGE_PREFIX}:folded`;
const OPENED_KEY = `${STORAGE_PREFIX}:opened`;

/** Of each project: what is folded in one hid a warning in the next (round 28). */
let project = '';
function readAll(key: string): Record<string, string[]> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, string[]>)
      : {};
  } catch {
    return {};
  }
}
const readIds = (key: string): ReadonlySet<string> => {
  const ids: unknown = readAll(key)[project];
  return new Set(Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []);
};

const listeners = new Set<() => void>();

let state: State = {
  sections: [],
  folded: readIds(KEY),
  opened: readIds(OPENED_KEY),
  marks: {},
};
/** Another project is open: its own sections are folded. */
export function foldsOf(id: string): void {
  if (id === project) return;
  project = id;
  set({ folded: readIds(KEY), opened: readIds(OPENED_KEY) });
}

const elements = new Map<string, { title: string; el: HTMLElement; startsFolded: boolean }>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => state;

export const useSections = (): State => useSyncExternalStore(subscribe, snapshot, snapshot);

function publish() {
  const sections = [...elements]
    .sort(([, a], [, b]) =>
      a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map(([id, { title, startsFolded, el }]) => {
      const block = el.closest<HTMLElement>('[data-block]')?.dataset.block;
      return { id, title, startsFolded, ...(block && { block }) };
    });
  set({ sections });
}

/** Adds a section while it is on the page; returns the removal. */
export function registerSection(
  id: string,
  title: string,
  el: HTMLElement,
  startsFolded = false,
): () => void {
  elements.set(id, { title, el, startsFolded });
  publish();
  return () => {
    elements.delete(id);
    publish();
  };
}

export const isFolded = (
  { folded, opened }: Pick<State, 'folded' | 'opened'>,
  id: string,
  startsFolded: boolean,
): boolean => folded.has(id) || (startsFolded && !opened.has(id));

/** Folds or opens sections; `null` forgets the choice, so they are as they start. */
export function setFolded(ids: readonly string[], fold: boolean | null): void {
  const folded = new Set(state.folded);
  const opened = new Set(state.opened);
  for (const id of ids) {
    folded.delete(id);
    opened.delete(id);
    if (fold === true) folded.add(id);
    if (fold === false) opened.add(id);
  }
  set({ folded, opened });
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...readAll(KEY), [project]: [...folded] }));
    sessionStorage.setItem(OPENED_KEY, JSON.stringify({ ...readAll(OPENED_KEY), [project]: [...opened] })); // prettier-ignore
  } catch {
    // Storage blocked or full: folding still works until the reload.
  }
}

/**
 * Runs a change that may fold the section. Folded from its stuck header, a section shrinks to
 * a spot above the window: then go there.
 */
export function keepInView(el: HTMLElement, change: () => void): void {
  const header = el.firstElementChild!;
  const stuck = el.getBoundingClientRect().top < header.getBoundingClientRect().top - 1;
  change();
  if (stuck)
    setTimeout(() => {
      // Folding closed it is still there for a moment, but not to be used any more.
      if (el.querySelector(':scope > [data-section-body]:is([hidden], [inert])'))
        el.scrollIntoView({ block: 'start' });
    }, 0);
}

/** The worst finding per section, from the marks on its controls (useFieldMarks). */
export function updateSectionMarks(root: HTMLElement): void {
  const marks: Record<string, SectionMark> = {};
  for (const el of root.querySelectorAll<HTMLElement>('[data-section]')) {
    const has = (m: SectionMark) =>
      el.dataset.finding === m || el.querySelector(`[data-finding="${m}"]`) !== null;
    const mark = has('critical') ? 'critical' : has('warning') ? 'warning' : has('question') ? 'question' : null; // prettier-ignore
    if (mark) marks[el.dataset.section!] = mark;
  }
  const same =
    Object.keys(marks).length === Object.keys(state.marks).length &&
    Object.entries(marks).every(([id, m]) => state.marks[id] === m);
  if (!same) set({ marks });
}

/** Opens the folded section around an element. Returns whether one was folded. */
export function openSectionOf(el: HTMLElement): boolean {
  const id = el.closest<HTMLElement>('[data-section]')?.dataset.section;
  if (!id || !isFolded(state, id, elements.get(id)?.startsFolded ?? false)) return false;
  atOnce(() => setFolded([id], false));
  return true;
}

/** Lights up the header for a moment, so that the eye finds it among the others. */
function flashHeader(header: Element): void {
  const start = () => {
    header.classList.remove('section-flash');
    void (header as HTMLElement).offsetWidth; // restart the animation
    header.classList.add('section-flash');
    header.addEventListener('animationend', () => header.classList.remove('section-flash'), {
      once: true,
    });
  };
  // Once it is there: on the way it would go unseen. Nothing scrolls when it is in place already.
  let begun = false;
  const once = () => {
    if (begun) return;
    begun = true;
    window.removeEventListener('scrollend', once);
    start();
  };
  window.addEventListener('scrollend', once);
  window.setTimeout(once, 900);
  const { top } = header.getBoundingClientRect();
  if (Math.abs(top - headerHeight()) < 24) once();
}

const headerHeight = () => {
  const root = getComputedStyle(document.documentElement);
  const h = parseFloat(root.getPropertyValue('--header-h'));
  // The guide of a long page can be pinned under it (ui/StepGuide.tsx).
  const guide = parseFloat(root.getPropertyValue('--guide-h'));
  return (Number.isNaN(h) ? 64 : h) + (Number.isNaN(guide) ? 0 : guide);
};

/** Opens a section, scrolls to it and moves the keyboard focus to its header. */
export function goToSection(id: string): void {
  const el = elements.get(id)?.el;
  if (!el) return;
  atOnce(() => setFolded([id], false));
  scrollToElement(el);
  flashHeader(el.firstElementChild!);
  el.querySelector('button')?.focus({ preventScroll: true });
}

/** The section at the top of the window: the last one whose header passed the top bar. */
export function sectionInView(): string | null {
  const top = headerHeight();
  let current = state.sections[0]?.id ?? null;
  for (const { id } of state.sections) {
    const el = elements.get(id)?.el;
    if (el && el.getBoundingClientRect().top <= top + 48) current = id;
  }
  return current;
}
