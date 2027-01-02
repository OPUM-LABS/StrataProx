// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { stable } from '../lib/mergeProjects.ts';
import type { WizardStep } from '../lib/routes.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';

/**
 * The way back in the design: what was changed on its pages, edit by edit, until the project is
 * closed or the page is loaded again. It watches the project and holds on to the parts an edit
 * replaced; undoing puts exactly those back. So whatever a page of the design lets people add, change
 * or remove has to be in the project, never only on the screen: undoing would take back an older
 * edit instead. What came another way is never undone: another project or a change of the cluster
 * ends the history; a read of the servers, somebody else who saves, or an edit on another page end
 * it for the parts they touched.
 */

/** The pages of the design: its steps, and the check of all of them, which also changes it. */
export type DesignPage = WizardStep | 'health';

/** Beside the design itself, what an edit of it can change along with it. */
const ALONG = [
  ...['asRuns', 'change', 'guests', 'riskAcceptances', 'checklistState', 'testResults', 'services'],
  // Their reads change with an edit only when a server is taken away.
  ...['devices', 'moves', 'servers'],
] as (keyof ProjectData)[];

type Store = {
  getState: () => ProjectData;
  setState: (patch: Partial<ProjectData>) => void;
  subscribe: (listener: (now: ProjectData, was: ProjectData) => void) => () => void;
};

/** The page shows a prepared change instead: its design is another one. */
type Shown = { preparing?: { id: string }; reordered?: object };

interface Part {
  before: unknown;
  after: unknown;
}
interface Edit {
  /** By part: `config.network`, `guests`. */
  parts: Map<string, Part>;
  step: DesignPage;
  at: number;
  /** What exactly was changed, to take typing or counting up for one edit. */
  what: string;
  /** A field was emptied: what is typed into it next belongs to the same edit, however late. */
  emptied?: true;
  /** Everything before it was discarded with it: undoing brings all of it back. */
  all?: true;
}

export interface HistoryView {
  /** Edits since the start, or since everything was discarded. */
  count: number;
  /** The page the next one to undo, or to do again, was made on. */
  undo: DesignPage | null;
  redo: DesignPage | null;
}

/** Where the way back waits while the page is loaded again; null = nowhere. */
export interface Shelf {
  read: () => string | null;
  /** null = there is nothing to keep. */
  write: (text: string | null) => void;
}
/** Of the newest edits only: a browser keeps no more than a few megabytes for a tab. */
const KEPT_EDITS = 60;
const KEPT_CHARS = 2_000_000;
type KeptEdit = Omit<Edit, 'parts'> & { parts: [string, Part][] };

const EMPTY: HistoryView = { count: 0, undo: null, redo: null };
const MAX_EDITS = 200;
const KEPT_PROJECTS = 10;
/** One click can change the project in several goes. */
const AT_ONCE_MS = 50;
const TYPING_MS = 1500;

/** What a change says of itself, and not of the design: none of it ends the way back (round 30). */
const OF_ITSELF = { name: '', named: undefined, seen: undefined, waitUntil: undefined, waitFor: undefined, sent: undefined, sentFor: undefined }; // prettier-ignore
/** Without the time stamp, which every edit changes. */
/** … and without the names of the project and of the change, which are changed on top of every page. */
const plain = (key: string, v: unknown): unknown =>
  // What the guests add up to is counted anew by itself, whoever edits them.
  key === 'config.cluster' && v
    ? { ...(v as ProjectConfig['cluster']), compute: { ...(v as ProjectConfig['cluster']).compute, counted: null } } // prettier-ignore
    : key === 'change' && v
      ? { ...(v as object), ...OF_ITSELF }
      : key === 'config.meta' && v
        ? { ...(v as object), updatedAt: '', name: '' }
        : v;
/** A page that is loaded again has the fields in another order. */
const same = (key: string, a: unknown, b: unknown): boolean =>
  a === b || stable(plain(key, a)) === stable(plain(key, b));

function partsOf(p: ProjectData): Map<string, unknown> {
  const out = new Map<string, unknown>(ALONG.map((k) => [k, p[k]]));
  for (const [k, v] of Object.entries(p.config)) if (k !== 'order') out.set(`config.${k}`, v);
  // The page of what to order writes some of it, the design the cables: neither ends the way back
  // of the other.
  for (const [k, v] of Object.entries(p.config.order ?? {})) out.set(`config.order/${k}`, v);
  return out;
}

/** Puts a part in its place in the config; undefined = it was not there. */
function setPart(config: Record<string, unknown>, key: string, value: unknown) {
  const [own, inner] = key.slice(7).split('/') as [string, string | undefined];
  const within = inner === undefined ? value : { ...(config[own] as object), [inner]: value };
  if (inner !== undefined && value === undefined) delete (within as Record<string, unknown>)[inner];
  const empty = inner !== undefined && Object.keys(within as object).length === 0;
  if (within === undefined || empty) delete config[own];
  else config[own] = within;
}

function changed(was: ProjectData, now: ProjectData): Map<string, Part> {
  const [a, b] = [partsOf(was), partsOf(now)];
  const out = new Map<string, Part>();
  for (const key of new Set([...a.keys(), ...b.keys()]))
    if (!same(key, a.get(key), b.get(key))) out.set(key, { before: a.get(key), after: b.get(key) });
  return out;
}

/** The places that differ, `config.network.nicGroups.0.count`. */
function places(a: unknown, b: unknown, at: string): string[] {
  if (a === b) return [];
  const deep = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (!deep(a) || !deep(b)) return [at];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) =>
    k === 'updatedAt' ? [] : places(a[k], b[k], `${at}.${k}`),
  );
}

/** One value of it became nothing, and nothing else changed. */
function isEmptied(a: unknown, b: unknown): boolean {
  const none = (v: unknown) => v === null || v === undefined || v === '';
  const deep = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (!deep(a) || !deep(b)) return none(b) && !none(a) && !deep(a);
  const other = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k !== 'updatedAt' && stable(a[k]) !== stable(b[k])); // prettier-ignore
  return other.length === 1 && isEmptied(a[other[0]!], b[other[0]!]);
}

/** Two edits as one, in this order; parts that are as at the start are left out. */
function joined(first: ReadonlyMap<string, Part>, then: ReadonlyMap<string, Part>) {
  const out = new Map(first);
  for (const [key, part] of then)
    out.set(key, { before: out.has(key) ? out.get(key)!.before : part.before, after: part.after });
  for (const [key, { before, after }] of out) if (same(key, before, after)) out.delete(key);
  return out;
}

/** Only who is watched by high availability was changed: that is chosen on a page of the design. */
function isWatch({ before, after }: Part): boolean {
  if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return false; // prettier-ignore
  const plainly = (list: unknown[]) => stable(list.map((g) => ({ ...(g as object), ha: null })));
  return plainly(before) === plainly(after);
}
/** An edit of the design; the ticks of a deployment that runs meanwhile are none. */
const isDesign = (parts: ReadonlyMap<string, Part>) =>
  [...parts].some(([k, p]) => k.startsWith('config.') || k === 'riskAcceptances' || k === 'devices' || (k === 'guests' && isWatch(p))); // prettier-ignore

export function createDesignHistory(
  store: Store,
  /** The page of the design that is open; null = another page. */
  step: () => DesignPage | null,
  now: () => Date = () => new Date(),
  shelf: Shelf = { read: () => null, write: () => undefined },
  /** Which project it is, where there are several: one made from a file has the dates of the other. */
  which: () => string = () => '',
) {
  let done: Edit[] = [];
  let undone: Edit[] = [];
  let view = EMPTY;
  /** Which project it is about, and in which state: another one has another way back. */
  const print = (of = store.getState(), id = which()) => {
    const { createdAt, updatedAt } = of.config.meta;
    return `${id} ${createdAt} ${updatedAt}`;
  };
  /** The one that is shown; two made from one file are told apart by this only (round 29). */
  let mine = which();
  /** It is this history that changes the project. */
  let busy = false;
  /** When something came that is no edit; what follows from it comes right after. */
  let outsideAt = -Infinity;
  const listeners = new Set<() => void>();
  const since = () => done.slice(done.findLastIndex((e) => e.all) + 1);
  const tell = () => {
    const next = {
      count: since().length,
      undo: done.at(-1)?.step ?? null,
      redo: undone.at(-1)?.step ?? null,
    };
    if (JSON.stringify(next) === JSON.stringify(view)) return;
    view = next;
    listeners.forEach((l) => l());
  };
  const clear = () => {
    done = [];
    undone = [];
    tell();
  };
  /** Of projects that were left, as they were then; the oldest goes first. */
  const aside = new Map<string, { done: Edit[]; undone: Edit[] }>();
  const putAside = (as: string) => {
    if (done.length + undone.length > 0) {
      aside.delete(as);
      aside.set(as, { done, undone });
      if (aside.size > KEPT_PROJECTS) aside.delete(aside.keys().next().value!);
    }
    clear();
  };
  /** Another project is open: its own way back, if it is as it was when somebody left it. */
  const opened = () => {
    mine = which();
    const kept = aside.get(print());
    if (!kept) return;
    aside.delete(print());
    ({ done, undone } = kept);
    tell();
  };

  /** The page goes: the next one takes it up again. */
  const keep = () => {
    const flat = (list: Edit[]) =>
      list.slice(-KEPT_EDITS).map((e): KeptEdit => ({ ...e, at: 0, parts: [...e.parts] }));
    // The open one first, then the others from the one left last on, as long as there is room.
    const all = [[print(), { done, undone }] as const, ...[...aside].reverse()].filter(([, e]) => e.done.length + e.undone.length > 0); // prettier-ignore
    let room = KEPT_CHARS;
    const texts = all
      .map(([as, e]) => JSON.stringify({ print: as, done: flat(e.done), undone: flat(e.undone) }))
      .filter((text) => text.length <= room && (room -= text.length) >= 0);
    shelf.write(texts.length > 0 ? `[${texts.join(',')}]` : null);
  };
  const takeUp = () => {
    try {
      const kept = JSON.parse(shelf.read() ?? '[]') as {
        print: string;
        done: KeptEdit[];
        undone: KeptEdit[];
      }[];
      // It is taken once: the state it is about is gone with the next edit.
      shelf.write(null);
      const full = (list: KeptEdit[]) => list.map((e): Edit => ({ ...e, parts: new Map(e.parts) }));
      for (const k of kept.reverse())
        aside.set(k.print, { done: full(k.done), undone: full(k.undone) });
      opened();
    } catch {
      // Damaged, or no storage: then there is no way back, as on the first visit.
    }
  };
  takeUp();

  const stop = store.subscribe((to, from) => {
    if (busy || to === from) return;
    if (which() !== mine || to.config.meta.createdAt !== from.config.meta.createdAt) {
      const left = mine;
      mine = which();
      return putAside(print(from, left));
    }
    // A change of the cluster that begins or ends, or the end of its deployment.
    // The service hands out its copy of the same project: what says the same has not changed (round 28).
    const other = (k: 'history' | 'deployed') => to[k] !== from[k] && stable(to[k]) !== stable(from[k]); // prettier-ignore
    if (
      other('history') ||
      other('deployed') ||
      !to.change !== !from.change ||
      (to as Shown).preparing?.id !== (from as Shown).preparing?.id ||
      (from.asRuns && !to.asRuns)
    )
      return clear();
    const at = now().getTime();
    // Servers with the hardware that is planned already change nothing but the reads.
    const reordered = (to as Shown).reordered !== (from as Shown).reordered;
    // A read, or the project as somebody else saved it: both bring the servers anew.
    if (to.servers !== from.servers && !reordered) outsideAt = at;
    if (to.config === from.config && ALONG.every((k) => to[k] === from[k])) return;
    const parts = changed(from, to);
    if (parts.size === 0) return;
    const page = at - outsideAt < AT_ONCE_MS ? null : step();
    const last = done.at(-1);
    if (page && last && at - last.at < AT_ONCE_MS) {
      last.parts = joined(last.parts, parts);
      last.what = '';
    } else if (page && (reordered || isDesign(parts))) {
      const what = [...parts].flatMap(([k, p]) => places(p.before, p.after, k)).join('|');
      const emptied = [...parts].some(([, p]) => isEmptied(p.before, p.after));
      if (
        last &&
        last.what === what &&
        (at - last.at < TYPING_MS || (last.emptied && last.at > 0))
      ) {
        last.parts = joined(last.parts, parts);
        last.at = at;
        if (!emptied) delete last.emptied;
      } else done.push({ parts, step: page, at, what, ...(emptied && { emptied }) });
      undone = [];
    } else {
      // From another page: what it touched has no way back any more.
      const touched = (e: Edit) => [...parts.keys()].some((k) => e.parts.has(k));
      if (undone.some(touched)) undone = [];
      // Edits of other parts keep theirs.
      const gone = new Set(parts.keys());
      done = done
        .toReversed()
        .filter((e) => {
          const free = [...e.parts.keys()].every((k) => !gone.has(k));
          if (!free) for (const k of e.parts.keys()) gone.add(k);
          return free;
        })
        .toReversed();
    }
    if (done.at(-1)?.parts.size === 0) done.pop();
    done = done.slice(-MAX_EDITS);
    tell();
  });

  /** Puts one side of an edit in place; false = the project is not as it was left. */
  const put = (edit: Edit, side: 'before' | 'after'): boolean => {
    const state = store.getState();
    const parts = partsOf(state);
    const other = side === 'before' ? 'after' : 'before';
    if ([...edit.parts].some(([k, p]) => !same(k, parts.get(k), p[other]))) return false;
    const config = { ...state.config } as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    for (const [key, part] of edit.parts) {
      if (key.startsWith('config.')) setPart(config, key, part[side]);
      else patch[key] = part[side];
    }
    const { name } = state.config.meta;
    config.meta = { ...(config.meta as ProjectConfig['meta']), name, updatedAt: now().toISOString() }; // prettier-ignore
    busy = true;
    try {
      store.setState({ ...patch, config: config as unknown as ProjectConfig });
    } finally {
      busy = false;
    }
    return true;
  };
  const move = (from: Edit[], to: Edit[], side: 'before' | 'after'): DesignPage | null => {
    const edit = from.pop();
    if (!edit) return null;
    if (!put(edit, side)) {
      clear();
      return null;
    }
    // What comes next is an edit of its own.
    for (const e of [edit, from.at(-1)]) if (e) e.at = 0;
    to.push(edit);
    tell();
    return edit.step;
  };

  return {
    /** Both give the page the edit was made on; null = there was none. */
    undo: () => move(done, undone, 'before'),
    redo: () => move(undone, done, 'after'),
    /** Everything at once, as one more edit: undoing it brings all of it back. */
    discard: () => {
      const edits = since();
      if (edits.length === 0) return;
      const all = edits.reduce<ReadonlyMap<string, Part>>(
        (sum, e) => joined(sum, e.parts),
        new Map(),
      );
      const edit = { ...edits.at(-1)!, parts: new Map(all) };
      if (!put(edit, 'before')) return clear();
      const back = [...all].map(([k, p]) => [k, { before: p.after, after: p.before }] as const);
      done.push({ ...edit, parts: new Map(back), what: '', at: 0, all: true });
      undone = [];
      tell();
    },
    /** The design as it was before the edits that `count` counts; null = there are none. */
    start: (): ProjectConfig | null => {
      const edits = since();
      if (edits.length === 0) return null;
      const config = { ...store.getState().config } as Record<string, unknown>;
      for (const edit of [...edits].reverse())
        for (const [key, part] of edit.parts) {
          if (key.startsWith('config.')) setPart(config, key, part.before);
        }
      return config as unknown as ProjectConfig;
    },
    /** The VMs as they were then. */
    startGuests: (): Guest[] => {
      const first = since()
        .find((e) => e.parts.has('guests'))
        ?.parts.get('guests');
      return (first ? first.before : store.getState().guests) as Guest[];
    },
    keep,
    opened,
    /** Nobody who signs in next may find anything of it. */
    forget: () => {
      aside.clear();
      clear();
    },
    clear,
    view: () => view,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    stop,
  };
}
