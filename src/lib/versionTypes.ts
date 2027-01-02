// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Which StrataProx this is, and whether there is a newer one (service/updates.ts). */

/** One version on the list the project publishes, the newest first. */
export interface PublishedVersion {
  /** Seven characters of its commit. */
  id: string;
  /** When it was made. */
  at: string;
  title: string;
  /** Its number, when it has one: `v1.0.0`. */
  tag?: string;
}

/**
 * `newest`: nothing newer. `older`: there is. `own`: built by somebody from a changed copy, so
 * only what came after its origin can be told. `unlisted`: not on the list. `nameless`: this build
 * does not know what it is. `unknown`: nobody has looked yet.
 */
export type VersionStanding = 'newest' | 'older' | 'own' | 'unlisted' | 'nameless' | 'unknown';

export interface VersionState {
  /** What it calls itself: `sha-abc1234`, `1.0.0`, `sha-abc1234-changed`; '' = it does not know. */
  build: string;
  /** This one on the list, if it is there. */
  own: PublishedVersion | null;
  standing: VersionStanding;
  /** What is newer than this one, the newest first. */
  newer: PublishedVersion[];
  /** It looks once a day by itself. */
  on: boolean;
  /** The last time the list was had; '' = never. */
  checkedAt: string;
  /** Why the last look came to nothing. */
  error: string;
  /** How it is updated. */
  docker: boolean;
}

const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** The list as it was published; anything that is none = null. */
export function publishedIn(text: string): PublishedVersion[] | null {
  try {
    const { versions } = JSON.parse(text) as { versions?: unknown };
    if (!Array.isArray(versions) || versions.length === 0) return null;
    const list = versions.slice(0, 1000).flatMap((v: Partial<PublishedVersion> | null) =>
      v &&
      isText(v.id, 7) &&
      /^[0-9a-f]{7}$/.test(v.id) &&
      isText(v.at, 40) &&
      !Number.isNaN(Date.parse(v.at)) &&
      isText(v.title, 300)
        ? [{ ...{ id: v.id, at: v.at, title: v.title }, ...(isText(v.tag, 40) && v.tag ? { tag: v.tag } : {}) }] // prettier-ignore
        : [],
    );
    return list.length > 0 ? list : null;
  } catch {
    return null;
  }
}

/** Where `build` stands on the list. */
export function standingOf(
  build: string,
  list: readonly PublishedVersion[] | null,
): Pick<VersionState, 'own' | 'standing' | 'newer'> {
  const none = { own: null, newer: [] };
  if (!build) return { ...none, standing: 'nameless' };
  if (!list) return { ...none, standing: 'unknown' };
  const [, id, changed] = /^sha-([0-9a-f]{7})[0-9a-f]*(-changed)?$/.exec(build) ?? [];
  const at = list.findIndex((v) => (id ? v.id === id : v.tag === `v${build}`));
  if (at === -1) return { ...none, standing: changed ? 'own' : 'unlisted' };
  return {
    own: list[at]!,
    newer: list.slice(0, at),
    standing: changed ? 'own' : at === 0 ? 'newest' : 'older',
  };
}
