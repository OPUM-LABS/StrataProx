// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes } from '../engine/networkRenderer.ts';
import { networkMoves } from '../engine/changedDevices.ts';
import { changePicture } from '../engine/changePicture.ts';
import { whatChanged } from '../engine/whatChanged.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';

export interface EditFact {
  group: string;
  label: string;
  from: string | null;
  to: string | null;
}

/** More settings than these are a list, which the page has below. */
const FEW = 3;
/** What differs between two designs, the most telling first: for the question and for a name. Pure. */
export function editFacts(
  before: ProjectConfig,
  after: ProjectConfig,
  t: Messages,
  locale: Locale,
  servers?: Record<string, ServerFacts>,
): EditFact[] {
  // Which network goes where says more than how many VLANs there are.
  const moves = networkMoves(before, after, t).map((c, i) => ({
    ...{ group: `net ${i}`, label: c.label, from: c.from || null, to: c.to || null },
  }));
  const known = [
    ...moves,
    ...changePicture(before, after, [], {}, locale, undefined, servers).facts,
  ];
  // The settings themselves: “high availability: on” says more than the room for guests it takes.
  const as = (config: ProjectConfig) => ({ config }) as ProjectData;
  const set = whatChanged(as(before), as(after), t).map((c, i) => ({
    ...{ group: `set ${i}`, label: c.label, from: c.from || null, to: c.to || null },
  }));
  if (known.length === 0) return set;
  const few = set.length <= FEW ? set.filter((s) => !known.some((k) => k.label === s.label || (k.from === s.from && k.to === s.to))) : []; // prettier-ignore
  return [...few, ...known];
}

const MAX = 80;
/** So many settings are named before it says how many more. */
const NAMED = 3;
/**
 * A change nobody has named is called after the settings somebody changed, in the words of their
 * fields: what follows from them, such as the room for the guests, says nothing (round 29).
 */
export function nameOfEdits(before: ProjectConfig, after: ProjectConfig, t: Messages): string {
  // Which document somebody looks at is no edit of the cluster (round 30), nor is what a part costs (round 32).
  const as = (config: ProjectConfig) => ({ config: { ...config, report: before.report, order: before.order }, guests: [] }) as unknown as ProjectData; // prettier-ignore
  const all = whatChanged(as(before), as(after), t);
  // A server that comes or goes says more than how many there are (round 30).
  const hosts = (c: ProjectConfig) => allNodes(c).map((n) => n.hostname);
  const [had, has] = [hosts(before), hosts(after)];
  const quick = t.projects.change.quickName;
  const fewer = has.length < had.length ? had.filter((h) => !has.includes(h)) : [];
  const more = has.length > had.length ? has.filter((h) => !had.includes(h)) : [];
  const servers = fewer.length > 0 ? quick['remove-server'](fewer.join(', ')) : more.length > 0 ? quick['add-server'](more.join(', ')) : ''; // prettier-ignore
  const rows = servers ? all.filter((r) => r.field !== 'cluster.nodeCount') : all;
  if (servers && rows.length === 0) return servers.slice(0, MAX);
  const [first] = rows;
  if (!first) return t.projects.change.editsName;
  // The unit in a label, `RAM per server (GB)`, belongs behind the number.
  const plain = (label: string) => label.replace(/ \([^()]*\)$/, '');
  const unit = /\((GB|TB|VLAN)\)$/.exec(first.label)?.[1] ?? '';
  if (!servers && rows.length === 1 && first.to && first.to !== '–' && first.to.length <= 30)
    return `${plain(first.label)}: ${first.to}${unit && /^[\d.,]+$/.test(first.to) ? ` ${unit}` : ''}`.slice(
      0,
      MAX,
    );
  const labels = [...new Set([...(servers ? [servers] : []), ...rows.map((r) => plain(r.label))])];
  for (let n = Math.min(NAMED, labels.length); n > 0; n--) {
    const more = labels.length > n ? `, ${t.projects.whatChanged.more(labels.length - n)}` : '';
    const name = labels.slice(0, n).join(', ') + more;
    if (name.length <= MAX || n === 1) return name.slice(0, MAX);
  }
  return t.projects.change.editsName;
}
