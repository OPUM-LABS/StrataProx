// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes, renderInterfaces, roleIp } from './networkRenderer.ts';

/**
 * The network of a server that stays, while a change is carried out. What the target needs has
 * to be there before anything uses it, and what goes must stay until nothing uses it any more: a
 * storage network until the last guest has left it, the cluster's networks until the last server
 * has. So a server gets its new file first, with the old networks still in it, and the final one
 * at the end. Often one of the two is enough. Pure.
 */
export interface NetworkStages {
  /** The file before the storages and servers change; null = nothing to do yet. */
  first: string | null;
  /** The final file, once nothing uses the old networks; null = the first one is final. */
  last: string | null;
  /** Old and new need the same ports in another way: they cannot be there together. */
  overlap: boolean;
}

interface Block {
  /** '' for the head of the file, comments and the SDN line. */
  name: string;
  text: string;
  /** Without comments, to compare. */
  body: string;
}

function blocksOf(file: string): Block[] {
  return file
    .trimEnd()
    .split(/\n\n+/)
    .map((text) => {
      const body = text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
        .join('\n');
      return { name: /^iface (\S+)/m.exec(body)?.[1] ?? '', text, body };
    });
}

const lineOf = (b: Block | undefined, key: string) =>
  new RegExp(`^${key} (.+)$`, 'm').exec(b?.body ?? '')?.[1] ?? '';
const addressOf = (b: Block) => lineOf(b, 'address').split('/')[0]!;
const mtuOf = (b: Block | undefined) => Number(lineOf(b, 'mtu') || 1500);
/** What an interface is made of: the cards of a bond, the port of a bridge. */
const madeOf = (b: Block | undefined) =>
  [lineOf(b, 'bond-slaves'), lineOf(b, 'bridge-ports')].join(' ').split(' ').filter(Boolean);

export function networkStages(
  before: ProjectConfig,
  target: ProjectConfig,
  index: number,
  /** Traffic of the cluster as it runs that goes on until the end of the change. */
  keep: readonly TrafficRole[],
  locale: Locale = 'en',
  /** Above what stays only for now. */
  note = '# still in use: goes at the end of the change',
): NetworkStages {
  const was = planNetwork(before);
  const oldNode = allNodes(before).find((n) => n.index === index);
  const newNode = allNodes(target).find((n) => n.index === index);
  if (!oldNode || !newNode) return { first: null, last: null, overlap: false };
  const old = blocksOf(renderInterfaces(before, was, oldNode, locale));
  const final = renderInterfaces(target, planNetwork(target), newNode, locale);
  const next = blocksOf(final);
  const oldBy = new Map(old.map((b) => [b.name, b]));
  const nextBy = new Map(next.map((b) => [b.name, b]));

  /** What uses a card or bond, before and in the target. */
  const users = (list: Block[]) =>
    new Map(list.flatMap((b) => madeOf(b).map((port) => [port, b.name] as const)));
  const [user, oldUser] = [users(next), users(old)];
  const kept = new Map<string, Block>();
  let overlap = false;
  /** Whether `name` can carry the old network next to everything new; keeps what that takes. */
  const carry = (name: string, mtu: number): void => {
    const mine = oldBy.get(name);
    const theirs = nextBy.get(name);
    if (!mine) return;
    if (user.has(name) && user.get(name) !== oldUser.get(name)) overlap = true;
    if (theirs) {
      if (madeOf(mine).join() !== madeOf(theirs).join()) overlap = true;
      // Large packets need them all the way down.
      else if (mtuOf(theirs) < mtu) kept.set(name, mine);
    } else kept.set(name, mine);
    for (const port of madeOf(mine)) carry(port, mtu);
  };
  const addresses = new Set(keep.map((r) => roleIp(was, r, oldNode)).filter(Boolean));
  const there = new Set(next.map(addressOf).filter(Boolean));
  for (const b of old) {
    const ip = addressOf(b);
    if (!b.name || !ip || !addresses.has(ip) || there.has(ip)) continue;
    const parent = b.name.includes('.') ? b.name.slice(0, b.name.lastIndexOf('.')) : null;
    if (nextBy.has(b.name)) {
      // The same interface gets another address: only one of the two at a time.
      overlap = true;
      continue;
    }
    if (parent) {
      kept.set(b.name, b);
      carry(parent, mtuOf(b));
    } else carry(b.name, mtuOf(b));
  }

  // The ports of a mesh: with a routed one, its address is in no interface of the file.
  if (keep.length > 0 && was.mesh && !planNetwork(target).mesh) {
    for (const port of was.mesh.ports) {
      const now = nextBy.get(port);
      if (now && addressOf(now) && addressOf(now) !== addressOf(oldBy.get(port)!)) overlap = true;
      carry(port, was.mesh.mtu);
    }
    // The line that restarts its routing is part of the first bridge.
    for (const b of old) if (b.body.includes('post-up') && nextBy.has(b.name)) kept.set(b.name, b);
  }

  const changed = next.map((b) => (kept.has(b.name) ? kept.get(b.name)! : b));
  const extra = [...kept.values()].filter((b) => !nextBy.has(b.name));
  // Before the line that takes in the SDN, which has to stay last.
  const at = changed.findLastIndex((b) => b.name === '') || changed.length;
  const both = [
    ...changed.slice(0, at),
    ...extra.map((b) => ({ ...b, text: `${note}\n${b.text}` })),
    ...changed.slice(at),
  ];
  const content = (list: Block[]) =>
    list
      .map((b) => b.body)
      .filter(Boolean)
      .sort()
      .join('\n\n');
  const [a, b, c] = [content(old), content(both), content(next)];
  // Nothing new is needed before the old networks go: then one file at the end does it all.
  const had = new Set(old.map(addressOf));
  if (kept.size > 0 && [...there].every((ip) => had.has(ip)))
    return { first: null, last: final, overlap: false };
  return {
    first: a === b ? null : `${both.map((x) => x.text).join('\n\n')}\n`,
    last: b === c ? null : final,
    overlap,
  };
}
