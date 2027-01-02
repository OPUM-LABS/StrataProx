// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from '../lib/omit.ts';
import { sameWork } from '../lib/withoutReads.ts';
import { shortHash } from '../lib/shortHash.ts';
import { isUntouched } from '../lib/emptyProject.ts';
import { isEmptyProject } from './newProject.ts';
import type { StateStorage } from 'zustand/middleware';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import {
  stable,
  mergeProjects,
  onlyPrepared,
  type Clash,
  type Renumbered,
} from '../lib/mergeProjects.ts';
import type { ProjectInfo, StoredProject, User } from '../lib/serviceTypes.ts';
import type { Access } from './access.ts';
import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import type { ProjectData } from '../model/schema.ts';
import { projectKey, type ProjectLibrary } from './projectLibrary.ts';

/**
 * The projects of the self-hosted edition (PLAN.md v2.0, decision (a)): the service keeps
 * them, every browser shows the same ones. The project list of the browser stays as it is
 * and becomes a copy: this module sends its changes to the service and takes the service's.
 *
 * The service's copy wins. A save names the revision it was based on; when someone saved in
 * between, the service refuses it, the browser takes the newer copy and keeps its own as a
 * variant, so nothing is lost. While the service cannot be reached, changes wait here.
 *
 * A copy goes only when the service says that the project was deleted. One that is just missing
 * there (a damaged file, an older backup put back) stays here and is asked about.
 *
 * Projects this browser had before it knew the service are not sent by themselves: the page
 * asks which to move in. Several tabs share one state in local storage and take turns.
 */

export const SYNC_KEY = `${STORAGE_PREFIX}:sync`;
/** Work of others that waits for them in this browser. */
export const WAITS_KEY = `${STORAGE_PREFIX}:waits`;
/** Values that lost against those of others, until somebody has answered. */
export const CLASHES_KEY = `${STORAGE_PREFIX}:clashes`;
/** How often the page asks whether anything changed. */
export const SYNC_EVERY_MS = 5_000;
/** How long the page waits after a change before it sends it. */
export const SEND_AFTER_MS = 1_000;
const MAX_NOTICES = 5;

export interface ProjectList {
  /** Who keeps them: made once with the service's data. */
  service: string;
  version: string;
  projects: ProjectInfo[];
  /** Projects someone deleted. */
  deleted: string[];
  /** Those deleted for good: no browser keeps a copy. */
  purged?: string[];
  /** Which build of the page the service hands out; '' = not told. */
  build?: string;
  /** Who is signed in. */
  me?: Pick<User, 'name' | 'role' | 'shown'>;
  /** False when one that is missing may only be none of theirs any more. */
  whole?: boolean;
  /** Whose the projects are, of those they see. */
  customers?: Access['customers'];
  /** What new projects begin with. */
  start?: Access['start'];
}

export interface ProjectApi {
  /** `open`: the project this page shows, for the others to see. */
  list(open?: string): Promise<ProjectList>;
  get(id: string): Promise<StoredProject>;
  save(
    id: string,
    base: number | null,
    text: string,
    tag: string,
    /** Of a new one: whose it is. */
    customer?: string,
  ): Promise<
    | { revision: number; tag?: string }
    | { conflict: StoredProject }
    | { gone: true }
    /** It does not take this project: something in it is out of range. */
    | { refused: true }
  >;
  /** A kept revision; null when it is kept no more. */
  revision?(id: string, revision: number): Promise<StoredProject | null>;
  remove(
    id: string,
    base: number,
  ): Promise<{ ok: true } | { conflict: StoredProject } | { gone: true }>;
  /** Makes a kept revision the current one, as a new revision. */
  restore(
    id: string,
    base: number,
    revision: number,
  ): Promise<{ revision: number } | { conflict: StoredProject } | { gone: true }>;
  /** Brings a deleted project back. */
  undelete(key: string): Promise<{ id: string }>;
}

/** What was not sent when somebody else signed in here. */
interface WaitingItem {
  id: string;
  text: string;
  known?: Known;
  owner?: string;
  /** It was only in this browser, to be moved in; missing = on its way to the service. */
  local?: true;
}
/** A value that lost against the one of somebody else, until whoever entered it has answered. */
interface Lost {
  id: string;
  name: string;
  by: string;
  clashes: Clash[];
}
interface Waiting {
  service: string;
  items: WaitingItem[];
}

interface Known {
  revision: number;
  /** Of that revision; missing = the service does not tell. */
  tag?: string;
  /** Of the project as last sent or taken: a different one means changed here. */
  hash: string;
  /** The same without the order its parts stand in: that is another one after the page was loaded. */
  same?: string;
}
interface SyncState {
  known: Record<string, Known>;
  /** Projects only in this browser, until they are moved in. */
  local: string[];
  /** The list's version as last taken. */
  version: string;
  /**
   * The service this state is for. Another one (its data replaced, or another container at
   * the same address) knows none of these projects: they are asked about again, not deleted.
   */
  service: string;
  /** Whose copies these are: the next one who signs in here may see others. */
  user?: string;
  /** As others call them. */
  shown?: string;
  /** By project, its customer as last told: what is kept of one that is gone stays with them. */
  owners?: Record<string, string>;
}

/** `outdated`: the page is of another build than the service. `failed`: see `problem`. */
export type SyncStatus = 'starting' | 'synced' | 'offline' | 'signedOut' | 'outdated' | 'failed';
export interface SyncNotice {
  /**
   * `conflict`: changed elsewhere, this browser's changes kept as `variant`. `deleted`: deleted
   * elsewhere, kept as `variant`. `gone`: deleted elsewhere while it was open here. `missing`:
   * the service has it no more, though nobody deleted it. `older`: the service went back to an
   * older version, this browser's newer one kept as `variant`. `repaired`: the copy here was
   * damaged and is the service's again; `variant` when an older one was open meanwhile.
   */
  kind:
    | 'conflict'
    | 'deleted'
    | 'gone'
    /** The same, but for good: it is in no list any more. */
    | 'purged'
    | 'missing'
    | 'older'
    | 'repaired'
    /** Somebody else changed the open one; `before` and `after` say what. */
    | 'theirs'
    /** Two changed it at once: both counted, except for the `clashes`. */
    | 'merged'
    /** It is none of theirs any more. */
    | 'closed'
    /** Somebody else cancelled the open change, called `variant`. */
    | 'cancelled'
    /** This tab was somebody else's; `name` is signed in now. */
    | 'otherIn'
    /** Made here while the service did not answer, and it has it now. */
    | 'arrived'
    /** The one that was open at sign-out is gone; its name went with the copies. */
    | 'wentAway'
    /** Somebody called `name` has work here that was not sent; `variant` says how many projects. */
    | 'waits'
    /** They may only look now: `before` is what counts, `after` what they had typed. */
    | 'notSaved';
  name: string;
  variant: string;
  id?: string;
  /** Who it was; '' = not told. */
  by?: string;
  before?: ProjectData;
  after?: ProjectData;
  clashes?: Clash[];
  /** What the others did before that, each step by itself: what was edited here between is not theirs. */
  earlier?: { before: ProjectData; after: ProjectData }[];
  /** They went back to an older version, saved then. */
  back?: string;
  /** VMs of this browser that got another number. */
  renumbered?: Renumbered[];
  /** People changed here and removed by the other. */
  lost?: string[];
}
export interface SyncView {
  status: SyncStatus;
  /** Why the last pass ended early (English), with `failed`. */
  problem: string;
  local: string[];
  notices: SyncNotice[];
  /** Names of projects the service has and this page cannot read. */
  unreadable: string[];
  /** Names of projects of this browser that the service does not take. */
  refused: string[];
  /** Who is signed in, as others see it. */
  me: string;
}

/** The change that was open is gone, and it was not finished. */
const endedBy = (before: ProjectData, now: ProjectData): boolean =>
  !now.change &&
  ((now.history?.length ?? 0) === (before.history?.length ?? 0) ||
    now.history?.at(-1)?.left !== undefined);

/** A short, stable fingerprint of a project. */
export const hashOf = (project: ProjectData): string => shortHash(JSON.stringify(project));

const sameOf = (project: ProjectData): string => shortHash(stable(project));
/** Nothing of it is different from what the service has. */
const isStored = (k: Known, now: { hash: string; data: () => ProjectData | null }): boolean => {
  if (k.hash === now.hash) return true;
  const data = k.same ? now.data() : null;
  return data !== null && sameOf(data) === k.same;
};

export class Offline extends Error {}
export class SignedOut extends Error {}
/** The service says that they may not do this. */
export class Refused extends Error {}

export function createProjectSync({
  library,
  storage,
  api,
  variantName,
  onRenumbered = () => undefined,
  lock = (run) => run(),
  build = '',
  onGone = () => undefined,
  onAccess = () => undefined,
  customerForNew = () => null,
  wasOpen = () => null,
  changedHands = () => false,
  self = '',
  onStranger = () => undefined,
  tellTabs = () => Promise.resolve(),
}: {
  library: ProjectLibrary;
  storage: StateStorage;
  api: ProjectApi;
  /** The name of a project kept from this browser. */
  variantName: (name: string) => string;
  /** Lets one tab sync at a time. */
  lock?: (run: () => Promise<void>) => Promise<void>;
  /** The build of this page; '' = not known. */
  build?: string;
  /** The open project was deleted elsewhere, and another one took its place. */
  onGone?: () => void;
  /** Whose the projects are and who may change them, with every look at the list. */
  onAccess?: (access: Access) => void;
  /** For whom a new project is; null = as the service has it, or nobody. */
  customerForNew?: () => string | null;
  /** The project that was open here when somebody signed out; it is told once. */
  wasOpen?: () => string | null;
  /** This tab showed the work of somebody else before it was loaded again; it is told once. */
  changedHands?: () => boolean;
  /** Who this page was made for; '' = no login. */
  self?: string;
  /** Somebody else has signed in next door: this page is theirs no more. */
  onStranger?: () => void;
  /** Lets the other tabs go before the copies of somebody else are taken away. */
  tellTabs?: () => Promise<void>;
  /** A VM of this browser got another number. */
  onRenumbered?: (x: Renumbered) => void;
}) {
  /** The customer of a project, also of one that only waits here or is gone from the service. */
  const ownerOf = (id: string): string | undefined =>
    access.projects[id]?.customer ??
    library.list().find((p) => p.id === id)?.customer ??
    readState()?.owners?.[id];
  library.askWhose((of) => (of ? ownerOf(of) : (customerForNew() ?? undefined)));
  let access: Access = { customers: [], projects: {}, known: false };
  let view: SyncView = {
    status: 'starting',
    problem: '',
    local: [],
    notices: [],
    unreadable: [],
    refused: [],
    me: '',
  };
  const notice = (n: SyncNotice) => {
    // Of what somebody does now, one message is enough, with every step of it.
    const adds = n.kind === 'theirs' || n.kind === 'merged';
    const last = adds ? view.notices.find((x) => x.kind === n.kind && x.id === n.id) : undefined;
    const at = (c: Clash) => c.path.join('/');
    const next: SyncNotice =
      last?.before && last.after
        ? {
            ...n,
            earlier: [...(last.earlier ?? []), { before: last.before, after: last.after }].slice(-20), // prettier-ignore
            // Of one place only the latest: an older text must not come back over the newer one.
            clashes: [
              ...(last.clashes ?? []).filter((c) => !n.clashes?.some((x) => at(x) === at(c))),
              ...(n.clashes ?? []),
            ],
            renumbered: [...(last.renumbered ?? []), ...(n.renumbered ?? [])],
            lost: [...new Set([...(last.lost ?? []), ...(n.lost ?? [])])],
          }
        : last?.clashes
          ? { ...n, clashes: [...last.clashes.filter((c) => !n.clashes?.some((x) => at(x) === at(c))), ...(n.clashes ?? [])] } // prettier-ignore
          : n;
    show({ notices: [...view.notices.filter((x) => x !== last), next].slice(-MAX_NOTICES) });
    if (next.kind === 'merged' && next.id && next.clashes?.length) keepLost({ id: next.id, name: next.name, by: next.by ?? '', clashes: next.clashes }); // prettier-ignore
  };
  /** What lost against others, by who entered it: a notice alone is gone with the page (round 27). */
  const losses = (): Record<string, Lost[]> => {
    try {
      const all: unknown = JSON.parse(String(storage.getItem(CLASHES_KEY)));
      return typeof all === 'object' && all !== null ? (all as Record<string, Lost[]>) : {};
    } catch {
      return {};
    }
  };
  const mine = () => readState()?.user ?? '';
  const myLosses = (): Lost[] => losses()[mine()] ?? [];
  function setLosses(list: Lost[]) {
    const all = { ...losses(), [mine()]: list };
    if (list.length === 0) delete all[mine()];
    if (Object.keys(all).length > 0) storage.setItem(CLASHES_KEY, JSON.stringify(all));
    else storage.removeItem(CLASHES_KEY);
  }
  const keepLost = (x: Lost) => {
    const at = (c: Clash) => c.path.join('/');
    const before = myLosses().find((y) => y.id === x.id)?.clashes ?? [];
    const clashes = [...before.filter((c) => !x.clashes.some((y) => at(y) === at(c))), ...x.clashes].slice(-50); // prettier-ignore
    setLosses([...myLosses().filter((y) => y.id !== x.id), { ...x, clashes }]);
  };
  let told = false;
  /** After the page was loaded again: what nobody has answered yet is said once more. */
  function tellLosses() {
    if (told) return;
    told = true;
    for (const x of myLosses())
      if (
        library.list().some((p) => p.id === x.id) &&
        !view.notices.some((n) => n.kind === 'merged' && n.id === x.id)
      )
        // prettier-ignore
        notice({ kind: 'merged', variant: '', ...x });
  }
  /** The open project as last sent or taken. */
  const last = new Map<string, ProjectData>();
  /** By project, the version it cannot be read or is not taken in. */
  const unreadable = new Map<string, { name: string; at: string }>();
  const refused = new Map<string, { name: string; at: string }>();
  const showProblems = () => {
    const names = (m: typeof refused) => [...m.values()].map((x) => x.name);
    show({ unreadable: names(unreadable), refused: names(refused) });
  };
  const listeners = new Set<() => void>();
  const show = (next: Partial<SyncView>) => {
    view = { ...view, ...next };
    listeners.forEach((l) => l());
  };

  /**
   * What this page wrote last. Somebody can empty the browser's storage while the page stands: an edit
   * made then was taken for the copy of another browser, and the project put back to before it.
   */
  let remembered: string | null = null;
  function readState(): SyncState | null {
    try {
      const raw = storage.getItem(SYNC_KEY) ?? remembered;
      const s = typeof raw === 'string' ? (JSON.parse(raw) as SyncState) : null;
      return s && typeof s.known === 'object' && Array.isArray(s.local) ? s : null;
    } catch {
      return null;
    }
  }
  function writeState(s: SyncState) {
    remembered = JSON.stringify(s);
    storage.setItem(SYNC_KEY, remembered);
    if (s.local.join() !== view.local.join()) show({ local: [...s.local] });
  }

  const textOf = (p: ProjectData) => serializeProject(p, new Date(p.config.meta.updatedAt));
  const ids = () => library.list().map((p) => p.id);

  /** Fingerprints of the projects not open, by their stored text: read only when it changed. */
  const seen = new Map<string, { raw: string; hash: string }>();
  /** The fingerprint of a project, and its data when needed. */
  function current(id: string): { hash: string; data: () => ProjectData | null } | null {
    const data = () => library.read(id);
    if (id !== library.getIndex().activeId) {
      const raw = storage.getItem(projectKey(id));
      if (typeof raw === 'string') {
        const before = seen.get(id);
        if (before?.raw === raw) return { hash: before.hash, data };
        const read = data();
        if (!read) return null;
        const hash = hashOf(read);
        seen.set(id, { raw, hash });
        return { hash, data: () => read };
      }
    }
    const read = data();
    return read ? { hash: hashOf(read), data: () => read } : null;
  }

  /**
   * Takes the service's copy of a project. False when this page cannot read it, as it is of a
   * newer StrataProx: the others go on.
   */
  function take(s: SyncState, p: StoredProject): boolean {
    const read = parseProjectFile(p.text);
    if (!read.ok) {
      const name = library.list().find((x) => x.id === p.id)?.name ?? nameIn(p.text) ?? p.id;
      unreadable.set(p.id, { name, at: `${p.revision}` });
      return false;
    }
    unreadable.delete(p.id);
    const r = library.put(p.id, read.project);
    if (!r.ok) throw new Error(r.error);
    const tag = p.tags?.at(-1);
    s.known[p.id] = { revision: p.revision, hash: current(p.id)!.hash, same: sameOf(library.read(p.id)!), ...(tag && { tag }) }; // prettier-ignore
    if (p.id === library.getIndex().activeId) last.set(p.id, library.read(p.id)!);
    return true;
  }

  /**
   * This browser's copy has no work in it that the other one lacks: a new version writes the same
   * project a little differently, and the nightly read adds its facts. Neither is worth a copy.
   */
  function nobodyEdited(theirs: StoredProject): boolean {
    const mine = current(theirs.id)?.data();
    const other = parseProjectFile(theirs.text);
    return !!mine && other.ok && sameWork(mine, other.project);
  }

  /**
   * Two changed it at once: their changes together, when what both started with is still kept. The
   * next pass sends them. False = they cannot be put together.
   */
  async function merge(s: SyncState, theirs: StoredProject): Promise<boolean> {
    const k = s.known[theirs.id];
    if (nobodyEdited(theirs)) return take(s, theirs);
    if (!k || !api.revision) return false;
    const kept = await api.revision(theirs.id, k.revision);
    // Of reads right after each other the service keeps only the newest; this page had it open.
    const own = last.get(theirs.id);
    const base = kept
      ? parseProjectFile(kept.text)
      : own && hashOf(own) === k.hash
        ? { ok: true as const, project: own }
        : null;
    const other = parseProjectFile(theirs.text);
    const mine = current(theirs.id)?.data();
    if (!base?.ok || !other.ok || !mine) return false;
    // Another line of versions, after a backup was put back.
    if (k.tag && theirs.tags && !theirs.tags.includes(k.tag)) return false;
    const r = mergeProjects(base.project, mine, other.project);
    if (!r) return false;
    if (hashOf(r.project) === hashOf(other.project)) {
      if (!take(s, theirs)) return false;
    } else {
      // In one go: what was edited here stays as it is all the time, and with it the way back.
      const put = library.put(theirs.id, r.project);
      if (!put.ok) throw new Error(put.error);
      const tag = theirs.tags?.at(-1);
      s.known[theirs.id] = { revision: theirs.revision, hash: hashOf(other.project), ...(tag && { tag }) }; // prettier-ignore
      again = true;
    }
    for (const x of r.renumbered ?? []) onRenumbered(x);
    const { name } = other.project.config.meta;
    const open = library.getIndex().activeId === theirs.id;
    // What StrataProx has read by itself is nobody's change.
    const news = open && !theirs.byRead && !onlyPrepared(base.project, other.project);
    if (news || r.clashes.length > 0 || r.renumbered || r.lost)
      notice({
        ...{ kind: 'merged', name, variant: '', id: theirs.id, by: theirs.by ?? '' },
        ...(theirs.back && { back: theirs.back }),
        ...{ before: base.project, after: other.project, clashes: r.clashes },
        ...{ ...(r.renumbered && { renumbered: r.renumbered }), ...(r.lost && { lost: r.lost }) },
      });
    return true;
  }

  /**
   * Keeps what this browser changed as a project of its own, sent with the next pass; `here`:
   * only in this browser, until it is moved in.
   */
  function keepVariant(
    s: SyncState,
    of: string,
    data: ProjectData,
    kind: SyncNotice['kind'],
    here = false,
    as = data.config.meta.name,
    by = '',
  ) {
    // A copy of a copy is one all the same.
    const plain = data.config.meta.name;
    const mark = variantName('');
    const name = plain.endsWith(mark) ? plain : variantName(plain);
    const copy = structuredClone(data);
    copy.config.meta.name = name;
    // Not a second cluster that runs: a copy to look at, folded below the project.
    // It holds the newest work of somebody, and no older state (round 28).
    if (copy.config.meta.running) copy.config.meta.kept = { of: plain.slice(0, 80), unsent: true };
    const before = new Set(ids());
    const r = library.keep(copy, of);
    if (!r.ok) throw new Error(r.error);
    if (here) s.local.push(...ids().filter((id) => !before.has(id)));
    notice({ kind, name: as, variant: name, ...(by && { by }) });
  }

  /** The service has it no more, and nobody deleted it: it stays here, to be moved in. */
  function keepHere(s: SyncState, id: string) {
    const name = library.list().find((p) => p.id === id)?.name ?? '';
    delete s.known[id];
    if (!s.local.includes(id)) s.local.push(id);
    notice({ kind: 'missing', name, variant: '' });
  }

  /** Takes away a project someone deleted elsewhere. */
  function dropGone(s: SyncState, id: string, kind: 'gone' | 'purged' | 'closed' = 'gone') {
    const open = library.getIndex().activeId === id;
    const name = library.list().find((p) => p.id === id)?.name ?? '';
    const mine = library.read(id);
    const was = last.get(id);
    delete s.known[id];
    library.drop(id);
    last.delete(id);
    show({ notices: view.notices.filter((n) => n.id !== id) });
    if (!open) return;
    // Typed in the last second: it can still be copied.
    if (kind === 'closed' && mine && was && hashOf(mine) !== hashOf(was))
      notice({ kind: 'notSaved', name, variant: '', before: was, after: mine });
    notice({ kind, name, variant: '' });
    onGone();
  }

  /** The first pass of a browser: its projects are not sent before the page asks. */
  async function begin({ service, projects, me, purged = [] }: ProjectList): Promise<SyncState> {
    const s: SyncState = { known: {}, local: [], version: '', service, user: me?.name ?? '' };
    const drop: string[] = [];
    for (const id of ids()) {
      const data = library.read(id);
      if (!data) continue;
      if (projects.some((p) => p.id === id)) continue;
      if (purged.includes(id)) {
        drop.push(id);
        continue;
      }
      // An empty project of its own is sent only to an empty service, as its first project.
      if (!isEmptyProject(data)) s.local.push(id);
      else if (projects.length > 0 || ids().length > 1) drop.push(id);
    }
    for (const p of projects) {
      const stored = await api.get(p.id);
      // Work this browser has not sent, or the service lost: kept before the other is taken.
      const mine = current(p.id);
      const theirs = parseProjectFile(stored.text);
      if (mine && theirs.ok && hashOf(theirs.project) !== mine.hash) {
        const data = mine.data();
        if (data && !isEmptyProject(data) && !sameWork(data, theirs.project))
          keepVariant(s, p.id, data, 'older', true);
      }
      take(s, stored);
    }
    goBack(s);
    for (const id of drop) library.drop(id);
    writeState(s);
    return s;
  }

  /**
   * Projects whose copy here could not be read: the service's is the good one, whatever stands
   * in its place, and must never be written over by that.
   */
  async function repair(s: SyncState, { projects }: ProjectList) {
    for (const id of library.damaged()) {
      delete s.known[id];
      s.version = looked = '';
      if (!projects.some((p) => p.id === id)) continue;
      const stored = await api.get(id);
      const theirs = parseProjectFile(stored.text);
      const mine = current(id);
      const data = mine?.data();
      const { activeId } = library.getIndex();
      const other = data && theirs.ok && hashOf(theirs.project) !== mine!.hash;
      if (other) keepVariant(s, id, data, 'repaired', true, theirs.project.config.meta.name);
      if (!take(s, stored)) continue;
      const name = library.list().find((p) => p.id === id)?.name ?? '';
      if (!other) notice({ kind: 'repaired', name, variant: '' });
      // The empty project that stood in for it.
      const stand = activeId !== id && !s.known[activeId] ? library.read(activeId) : null;
      if (stand && isEmptyProject(stand) && library.switchTo(id).ok) library.drop(activeId);
      writeState(s);
    }
  }

  /**
   * What this browser may not keep, however new its own changes are: a project deleted for good,
   * and one the person signed in no longer has a right to.
   */
  function takeAway(
    s: SyncState,
    { projects, deleted = [], purged = [], whole = true }: ProjectList,
  ) {
    for (const id of Object.keys(s.known)) {
      if (projects.some((p) => p.id === id)) continue;
      if (purged.includes(id)) dropGone(s, id, 'purged');
      else if (!whole && !deleted.includes(id)) dropGone(s, id, 'closed');
      else continue;
      writeState(s);
    }
  }

  /**
   * An empty project under the number of one with work in it: the browser has lost it, and nobody
   * emptied it. The service's copy comes back; what stands there now is worth nothing.
   */
  async function isLost(s: SyncState, id: string): Promise<boolean> {
    const stored = await api.get(id).catch((e) => {
      if (e instanceof Offline || e instanceof SignedOut) throw e;
      return null;
    });
    const theirs = stored && parseProjectFile(stored.text);
    if (!stored || !theirs) return false;
    if (theirs.ok && isUntouched(theirs.project)) return false;
    // Also one this page cannot read is worth more than an empty one: then nothing is sent.
    if (take(s, stored)) writeState(s);
    return true;
  }

  async function send(s: SyncState, deleted: string[], there: string[]) {
    for (const id of ids()) {
      if (s.local.includes(id)) continue;
      const now = current(id);
      if (!now) continue;
      const { hash } = now;
      const k = s.known[id];
      if (k && isStored(k, now)) continue;
      // Deleted elsewhere, as the list says: asked all the same, the log named it as a try of theirs.
      if (k && deleted.includes(id) && !there.includes(id)) {
        keepVariant(s, id, now.data()!, 'deleted');
        dropGone(s, id);
        writeState(s);
        continue;
      }
      if (k && looksOnly(id)) {
        await undo(s, id, now.hash);
        continue;
      }
      if (refused.get(id)?.at === hash) continue;
      const data = now.data()!;
      if (k && isUntouched(data) && (await isLost(s, id))) continue;
      // It only stands in for one that is gone; nobody made it.
      const alone = library.list().find((p) => p.id === id)?.standsIn;
      if (!k && alone && isUntouched(data)) continue;
      const customer = k ? null : (ownerOf(id) ?? customerForNew());
      if (!k && access.known && !mayMakeFor(customer)) {
        // They may make none for this customer: it stays in this browser, and goes to no other.
        s.local.push(id);
        writeState(s);
        continue;
      }
      const r = await api.save(
        ...([id, k ? k.revision : null, textOf(data), k?.tag ?? ''] as const),
        ...(customer ? [customer] : []),
      );
      if ('refused' in r) {
        refused.set(id, { name: data.config.meta.name, at: hash });
        continue;
      }
      refused.delete(id);
      // What was typed meanwhile counts too.
      const latest = () => current(id)?.data() ?? data;
      if ('revision' in r) {
        // Made while the service was away, maybe before somebody signed out: that it is there is said once.
        if (!k && first && id !== library.getIndex().activeId) notice({ kind: 'arrived', name: data.config.meta.name, variant: '', id }); // prettier-ignore
        s.known[id] = { revision: r.revision, hash, same: sameOf(data), ...(r.tag && { tag: r.tag }) }; // prettier-ignore
        if (id === library.getIndex().activeId) last.set(id, data);
      } else if ('conflict' in r) {
        if (!(await merge(s, r.conflict))) {
          keepVariant(s, id, latest(), 'conflict', false, undefined, r.conflict.by);
          take(s, r.conflict);
        }
      } else if (deleted.includes(id)) {
        keepVariant(s, id, latest(), 'deleted');
        dropGone(s, id);
      } else keepHere(s, id);
      writeState(s);
    }
    const here = new Set(ids());
    for (const [id, k] of Object.entries(s.known)) {
      if (here.has(id)) continue;
      if (looksOnly(id)) {
        // Taken away here only: it comes back with the next look.
        delete s.known[id];
        s.version = looked = '';
        writeState(s);
        continue;
      }
      if (!library.removed().includes(id)) {
        // Nobody deleted it: this browser has lost its copy, and the service's is the only one left.
        delete s.known[id];
        s.version = looked = '';
        writeState(s);
        continue;
      }
      const r = await api.remove(id, k.revision);
      if ('conflict' in r) take(s, r.conflict);
      else delete s.known[id];
      library.told(id);
      writeState(s);
    }
  }

  async function fetchChanges(s: SyncState) {
    const { version, projects, deleted = [], whole: all = true } = await listed();
    // Its place in this browser is empty or damaged: the service's copy fills it again.
    const holes = projects.filter((p) => ids().includes(p.id) && !current(p.id));
    for (const p of holes) delete s.known[p.id];
    if (holes.length === 0 && (version === s.version || version === looked)) return;
    let whole = true;
    for (const p of projects) {
      const k = s.known[p.id];
      // The same number can stand for another version, after an older backup was put back.
      const same = k && (k.tag && p.tag ? k.tag === p.tag : k.revision >= p.revision);
      if (same) continue;
      // Changed here as well: the next send finds out, and keeps this browser's copy.
      const untouched = () => {
        const now = current(p.id);
        return now ? k !== undefined && isStored(k, now) : true;
      };
      if (!untouched()) {
        whole = false;
        continue;
      }
      const stored = await api.get(p.id);
      // Edited while it was on its way.
      if (!untouched()) {
        whole = false;
        continue;
      }
      const mine = k?.tag && stored.tags && !stored.tags.includes(k.tag) ? current(p.id) : null;
      if (mine) {
        const theirs = parseProjectFile(stored.text);
        const data = mine.data();
        if (
          data &&
          theirs.ok &&
          hashOf(theirs.project) !== mine.hash &&
          !sameWork(data, theirs.project)
        )
          // prettier-ignore
          keepVariant(s, p.id, data, 'older', true);
      }
      const open = library.getIndex().activeId === p.id;
      const before = open && k && stored.by && stored.by !== view.me ? library.read(p.id) : null;
      if (!take(s, stored)) whole = false;
      else if (before?.change && endedBy(before, library.read(p.id)!))
        notice({
          ...{ kind: 'cancelled', name: p.name, variant: before.change.name },
          ...{ id: p.id, by: stored.by! },
        });
      else if (before && !onlyPrepared(before, library.read(p.id)!))
        notice({
          ...{ kind: 'theirs', name: p.name, variant: '', id: p.id, by: stored.by! },
          ...(stored.back && { back: stored.back }),
          ...{ before, after: library.read(p.id)! },
        });
    }
    for (const id of unreadable.keys())
      if (!projects.some((p) => p.id === id)) unreadable.delete(id);
    for (const [id, k] of Object.entries(s.known)) {
      if (projects.some((p) => p.id === id)) continue;
      const now = current(id);
      if (now && !isStored(k, now)) continue;
      if (deleted.includes(id) || !now) dropGone(s, id);
      else if (!all) dropGone(s, id, 'closed');
      else keepHere(s, id);
    }
    // After an update this page may read what it could not: then it asks again.
    looked = version;
    if (whole) s.version = version;
    writeState(s);
  }

  /** Whoever signed out and in again goes on where they were, not with the first of the list. */
  function goBack(s: SyncState) {
    const was = wasOpen();
    if (was && s.known[was] && was !== library.getIndex().activeId) library.switchTo(was);
    // Deleted while they were away: else they stand in another project and nobody says why.
    else if (was && !s.known[was]) notice({ kind: 'wentAway', name: '', variant: '' });
  }

  /** An empty one that only stood in while no other was there: with others it goes again. */
  function noStandIn(s: SyncState) {
    const { activeId } = library.getIndex();
    const list = library.list();
    const other = list.find((p) => p.id !== activeId && !p.standsIn && current(p.id));
    const mine = list.find((p) => p.id === activeId);
    if (!mine?.standsIn || s.known[activeId] || !other) return;
    if (!library.switchTo(other.id).ok) return;
    library.drop(activeId);
    s.local = s.local.filter((x) => x !== activeId);
    writeState(s);
  }

  /** What was put back, so that a page that changes something by itself is not fought with. */
  const putBack = new Map<string, string>();
  async function undo(s: SyncState, id: string, hash: string) {
    if (putBack.get(id) === hash) return;
    putBack.set(id, hash);
    const stored = await api.get(id);
    // Typed before anybody knew that they may only look: shown once more, to copy it.
    const [mine, theirs] = [current(id)?.data(), parseProjectFile(stored.text)];
    if (mine && theirs.ok)
      notice({
        ...{ kind: 'notSaved', name: mine.config.meta.name, variant: '', id },
        ...{ before: theirs.project, after: mine },
      });
    take(s, stored);
    writeState(s);
  }
  const mayMakeFor = (customer: string | null) =>
    customer !== null && access.customers.some((c) => c.id === customer && c.right === 'edit');
  const looksOnly = (id: string) => access.projects[id]?.right === 'view';

  /** The list, and what it says about whoever is signed in. */
  async function listed(): Promise<ProjectList> {
    const list = await api.list(library.getIndex().activeId);
    if (list.me) {
      access = {
        customers: list.customers ?? [],
        ...(list.start && { start: list.start }),
        projects: Object.fromEntries(
          list.projects.map((p) => [
            p.id,
            {
              ...{ right: p.right ?? 'edit', customer: p.customer ?? '', open: p.open ?? [] },
              ...(p.number && { number: p.number }),
            },
          ]),
        ),
        known: true,
      };
      onAccess(access);
      const name = list.me.shown ?? list.me.name;
      if (name !== view.me) show({ me: name });
    }
    return list;
  }

  /** What waits in this browser for people who are not signed in here now, by their name. */
  function waiting(): Record<string, Waiting> {
    try {
      const all: unknown = JSON.parse(String(storage.getItem(WAITS_KEY)));
      return typeof all === 'object' && all !== null ? (all as Record<string, Waiting>) : {};
    } catch {
      return {};
    }
  }
  function setWaiting(all: Record<string, Waiting>) {
    if (Object.keys(all).length > 0) storage.setItem(WAITS_KEY, JSON.stringify(all));
    else storage.removeItem(WAITS_KEY);
  }

  /**
   * Somebody else signed in here: the copies of the one before are none of their business. What was
   * never sent is there only once, so it is put aside until its owner signs in here again.
   */
  async function forgetOther(s: SyncState) {
    // Else they saw the projects go one by one, and said that somebody had deleted them (round 27).
    await tellTabs();
    const user = s.user ?? '';
    const items = onlyHere(acknowledged(s)).flatMap(({ id }): WaitingItem[] => {
      const text = storage.getItem(projectKey(id));
      const known = s.known[id];
      const owner = library.list().find((p) => p.id === id)?.customer ?? s.owners?.[id];
      return typeof text === 'string' ? [{ id, text, ...(known && { known }), ...(owner && { owner }), ...(s.local.includes(id) && { local: true as const }) }] : []; // prettier-ignore
    });
    for (const id of ids()) library.drop(id);
    remembered = null;
    storage.removeItem(SYNC_KEY);
    s.known = {};
    s.owners = {};
    if (items.length > 0 && user) {
      setWaiting({ ...waiting(), [user]: { service: s.service, items } });
      notice({ kind: 'waits', name: s.shown || user, variant: String(items.length) });
    }
  }

  /** Signed in here again: what was not sent then goes on its way now. */
  function takeBack(s: SyncState) {
    const all = waiting();
    const mine = s.user ? all[s.user] : undefined;
    if (!mine || mine.service !== s.service) return;
    for (const { id, text, known, owner, local } of mine.items) {
      const read = parseProjectFile(text);
      if (!read.ok || !library.put(id, read.project).ok) continue;
      // As it was then: the service puts it together with what others did meanwhile.
      if (known) s.known[id] = known;
      // A new one was on its way to the service, and goes on by itself; only what had to be moved in waits.
      else if (local && !s.known[id] && !s.local.includes(id)) s.local.push(id);
      if (owner) s.owners = { ...s.owners, [id]: owner };
    }
    setWaiting(omit(all, s.user!));
    writeState(s);
  }

  /** What the service has said it stored, by revision, without asking it again. */
  const acknowledged = (s: SyncState | null): Map<string, number> =>
    new Map(Object.entries(s?.known ?? {}).map(([id, k]) => [id, k.revision]));

  /** Somebody signed out here. */
  let left = false;
  /**
   * The copies in this browser that are nowhere else for sure: never sent, changed since, or of a
   * service that did not answer just now (`there` = what it says it has, by revision).
   */
  function onlyHere(there: ReadonlyMap<string, number> | null): { id: string; name: string }[] {
    const s = readState();
    return library.copies().flatMap((id) => {
      const entry = library.list().find((p) => p.id === id);
      const now = current(id);
      const data = now?.data();
      if (data && !s?.known[id] && isUntouched(data)) return [];
      const k = s?.known[id];
      const has = k && !s.local.includes(id) ? there?.get(id) : undefined;
      // One that cannot be read here is taken from the service anyway, where that has it.
      const safe = has !== undefined && has >= k!.revision && (!now || isStored(k!, now));
      return safe ? [] : [{ id, name: data?.config.meta.name ?? entry?.name ?? id }];
    });
  }

  /** The list this page has worked through, with what it could not take. */
  let looked = '';
  let running: Promise<void> | null = null;
  let again = false;
  /** Until the first look of this page is done. */
  let first = true;
  /** One pass: send what changed here, then take what changed elsewhere. */
  function pass(): Promise<void> {
    if (left) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = lock(async () => {
      try {
        const list = await listed();
        // A page of before an update would cut off what the new one stores.
        if (build && list.build && list.build !== build) return show({ status: 'outdated' });
        if (self && list.me && list.me.name !== self) {
          left = true;
          library.close();
          return onStranger();
        }
        let before = readState();
        if (before?.user && list.me && before.user !== list.me.name) {
          await forgetOther(before);
          before = null;
          looked = '';
        }
        const known = before?.service === list.service;
        if (known) await repair(before!, list);
        const s = known ? before! : await begin(list);
        const shown = list.me?.shown ?? list.me?.name;
        if (list.me && (s.user !== list.me.name || s.shown !== shown)) {
          s.user = list.me.name;
          if (shown) s.shown = shown;
          // Whose the copies are has to be known however little happens after this.
          writeState(s);
        }
        takeBack(s);
        const told = Object.entries(access.projects).filter(([, p]) => p.customer);
        s.owners = { ...s.owners, ...Object.fromEntries(told.map(([id, p]) => [id, p.customer])) };
        library.repaired();
        if (s.local.join() !== view.local.join()) show({ local: [...s.local] });
        takeAway(s, list);
        await send(s, list.deleted ?? [], list.projects.map((p) => p.id)); // prettier-ignore
        await fetchChanges(s);
        goBack(s);
        noStandIn(s);
        tellLosses();
        if (first && self && changedHands()) notice({ kind: 'otherIn', name: list.me?.shown ?? self, variant: '' }); // prettier-ignore
        first = false;
        showProblems();
        show({ status: 'synced', problem: '' });
      } catch (e) {
        showProblems();
        if (e instanceof SignedOut) show({ status: 'signedOut' });
        else if (e instanceof Offline) show({ status: 'offline' });
        else show({ status: 'failed', problem: e instanceof Error ? e.message : String(e) });
      }
    }).finally(() => {
      running = null;
      if (again) {
        again = false;
        void pass();
      }
    });
    return running;
  }

  return {
    pass,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    view: () => view,

    /**
     * Makes an older revision of a project the current one. What changed here is sent first,
     * so it is kept among the revisions too. False when the project changed elsewhere in
     * between: it then shows that version, and nothing was restored. Throws `Refused` when they may
     * only look at it.
     */
    async restore(id: string, revision: number): Promise<boolean> {
      // One that was under way may have begun before the last change; the next one sends it.
      await pass();
      while (running) await running;
      let restored = false;
      await lock(async () => {
        const s = readState();
        const k = s?.known[id];
        if (!s || !k) return;
        const r = await api.restore(id, k.revision, revision);
        if ('conflict' in r) take(s, r.conflict);
        else if ('revision' in r) {
          restored = true;
          take(s, await api.get(id));
        }
        writeState(s);
      });
      return restored;
    },

    /** Brings a deleted project back; it shows with the next pass. */
    async undelete(key: string): Promise<string> {
      const { id } = await api.undelete(key);
      await pass();
      return id;
    },

    /** Sends projects that were only in this browser. */
    moveIn(id: string) {
      const s = readState();
      if (!s) return;
      const customer = ownerOf(id) ?? customerForNew();
      if (customer) library.belongsTo(id, customer);
      writeState({ ...s, local: s.local.filter((l) => l !== id) });
      void pass();
    },
    /** Deletes a project that was only in this browser. */
    discard(id: string) {
      const s = readState();
      if (!s) return;
      const r = library.drop(id);
      if (r.ok) writeState({ ...s, local: s.local.filter((l) => l !== id) });
      return r;
    },
    /**
     * Somebody wants to sign out: sends what is not sent yet, and then says what the service does not
     * have. `forget` takes the copies of all others out of this browser, looking once more at that
     * moment; it returns what stayed.
     */
    async leaving() {
      await pass();
      while (running) await running;
      // The login is over: then what the service has confirmed before counts.
      const over = view.status === 'signedOut';
      const list = over ? null : await listed().catch(() => null);
      const ours = list !== null && readState()?.service === list.service;
      const there = over ? acknowledged(readState()) : ours ? new Map(list.projects.map((p) => [p.id, p.revision])) : null; // prettier-ignore
      return {
        /** False = the service did not answer, or is another one: nobody can say what it has. */
        reached: there !== null,
        stays: () => onlyHere(there).map((p) => p.name),
        /** Projects in which a value of theirs lost, and they have not answered. */
        lost: () => myLosses().map((x) => x.name),
        forget(): string[] {
          const stay = onlyHere(there);
          const ids = stay.map((p) => p.id);
          const s = readState();
          left = true;
          library.leave(ids);
          if (s && ids.length > 0) {
            const mine = <T>(of: Record<string, T>) => Object.fromEntries(Object.entries(of).filter(([id]) => ids.includes(id))); // prettier-ignore
            writeState({ ...s, known: mine(s.known), local: s.local.filter((id) => ids.includes(id)), owners: mine(s.owners ?? {}), version: '' }); // prettier-ignore
          } else {
            remembered = null;
            storage.removeItem(SYNC_KEY);
          }
          return stay.map((p) => p.name);
        },
      };
    },
    /** Signed out in another tab: this one writes nothing any more. */
    close() {
      left = true;
      library.close();
    },
    dismissNotices(which: (n: SyncNotice) => boolean = () => true) {
      const gone = view.notices.filter(which);
      show({ notices: view.notices.filter((n) => !gone.includes(n)) });
      const ids = gone.flatMap((n) => (n.kind === 'merged' && n.id ? [n.id] : []));
      if (ids.length > 0) setLosses(myLosses().filter((x) => !ids.includes(x.id)));
    },
    /** Their own value counts after all: it is lost no more. */
    answered(id: string, clash: Clash) {
      const at = clash.path.join('/');
      setLosses(myLosses().map((x) => (x.id === id ? { ...x, clashes: x.clashes.filter((c) => c.path.join('/') !== at) } : x)).filter((x) => x.clashes.length > 0)); // prettier-ignore
    },
  };
}

/** The name in a project file this page cannot read otherwise. */
function nameIn(text: string): string | null {
  try {
    const { project } = JSON.parse(text) as {
      project?: { config?: { meta?: { name?: unknown } } };
    };
    const name = project?.config?.meta?.name;
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

export type ProjectSync = ReturnType<typeof createProjectSync>;
