import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from './appInfo.ts';

/**
 * The sections of the open wizard step: which exist (for the list in the step rail), which
 * are folded, and the worst open finding in each, so a folded section still shows it.
 */

export type SectionMark = 'critical' | 'warning';

export interface SectionEntry {
  id: string;
  title: string;
}

interface State {
  /** In page order. */
  sections: readonly SectionEntry[];
  folded: ReadonlySet<string>;
  marks: Readonly<Record<string, SectionMark>>;
}

/** Folded sections survive a reload, per browser tab; a new visit starts with all open. */
const KEY = `${STORAGE_PREFIX}:folded`;

function readFolded(): ReadonlySet<string> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

let state: State = { sections: [], folded: readFolded(), marks: {} };
const elements = new Map<string, { title: string; el: HTMLElement }>();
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
    .map(([id, { title }]) => ({ id, title }));
  set({ sections });
}

/** Adds a section while it is on the page; returns the removal. */
export function registerSection(id: string, title: string, el: HTMLElement): () => void {
  elements.set(id, { title, el });
  publish();
  return () => {
    elements.delete(id);
    publish();
  };
}

export function setFolded(ids: readonly string[], fold: boolean): void {
  const folded = new Set(state.folded);
  for (const id of ids) {
    if (fold) folded.add(id);
    else folded.delete(id);
  }
  set({ folded });
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...folded]));
  } catch {
    // Storage blocked or full: folding still works until the reload.
  }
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
  if (!id || !state.folded.has(id)) return false;
  setFolded([id], false);
  return true;
}

/** Opens a section, scrolls to it and moves the keyboard focus to its header. */
export function goToSection(id: string): void {
  const el = elements.get(id)?.el;
  if (!el) return;
  setFolded([id], false);
  el.scrollIntoView({ block: 'start' });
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
