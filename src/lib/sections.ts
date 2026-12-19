import { scrollToElement } from './scroll.ts';
import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from './appInfo.ts';

/**
 * The sections of the open page: which exist (for the list in the wizard's step rail), which
 * are folded, and the worst open finding in each, so a folded section still shows it.
 */

export type SectionMark = 'critical' | 'warning';

export interface SectionEntry {
  id: string;
  title: string;
  /** Starts folded, e.g. a plan step already done, until it is opened by hand. */
  startsFolded: boolean;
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

function readIds(key: string): ReadonlySet<string> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

let state: State = {
  sections: [],
  folded: readIds(KEY),
  opened: readIds(OPENED_KEY),
  marks: {},
};
const elements = new Map<string, { title: string; el: HTMLElement; startsFolded: boolean }>();
const listeners = new Set<() => void>();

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
    .map(([id, { title, startsFolded }]) => ({ id, title, startsFolded }));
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
    sessionStorage.setItem(KEY, JSON.stringify([...folded]));
    sessionStorage.setItem(OPENED_KEY, JSON.stringify([...opened]));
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
      if (el.querySelector(':scope > [data-section-body][hidden]'))
        el.scrollIntoView({ block: 'start' });
    }, 0);
}

/** The worst finding per section, from the marks on its controls (useFieldMarks). */
export function updateSectionMarks(root: HTMLElement): void {
  const marks: Record<string, SectionMark> = {};
  for (const el of root.querySelectorAll<HTMLElement>('[data-section]')) {
    const has = (m: SectionMark) =>
      el.dataset.finding === m || el.querySelector(`[data-finding="${m}"]`) !== null;
    const mark = has('critical') ? 'critical' : has('warning') ? 'warning' : null;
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
  setFolded([id], false);
  return true;
}

/** Opens a section, scrolls to it and moves the keyboard focus to its header. */
export function goToSection(id: string): void {
  const el = elements.get(id)?.el;
  if (!el) return;
  setFolded([id], false);
  scrollToElement(el);
  el.querySelector('button')?.focus({ preventScroll: true });
}

/** The section at the top of the window: the last one whose header passed the top bar. */
export function sectionInView(): string | null {
  const height = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--header-h'),
  );
  const top = Number.isNaN(height) ? 64 : height;
  let current = state.sections[0]?.id ?? null;
  for (const { id } of state.sections) {
    const el = elements.get(id)?.el;
    if (el && el.getBoundingClientRect().top <= top + 48) current = id;
  }
  return current;
}
