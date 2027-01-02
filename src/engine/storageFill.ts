// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { CEPH_NEARFULL, cephCapacity } from './cephCapacity.ts';
import type { CheckLine } from './verifyServers.ts';

/**
 * How full the storages of a running cluster are, as the servers say. Ceph stops all writing when
 * it is full and has to rebuild what a lost disk held before that, so it is tight long before. Pure.
 */

/** The same for every server; the others are each server's own. */
const SHARED = new Set(['rbd', 'cephfs', 'nfs', 'cifs', 'pbs', 'glusterfs', 'iscsidirect']);
const CEPH = new Set(['rbd', 'cephfs']);
/** From here on a storage needs somebody today, and from here on now. */
export const STORE_FULL = 0.85;
export const STORE_FULL_NOW = 0.93;
/** ZFS gets slow before it is full. */
export const POOL_FULL = 0.8;
/** From where on somebody has to look, by what it is: a ZFS pool earlier than the rest. */
export const fullAt = (kind: string): number =>
  kind === 'zfs' || kind === 'zfspool' ? POOL_FULL : STORE_FULL;

/** How full something is; null = no read tells. */
export const shareOf = (u: {
  usedBytes?: number | undefined;
  sizeBytes?: number | undefined;
}): number | null => (u.sizeBytes && u.usedBytes !== undefined ? u.usedBytes / u.sizeBytes : null);

export interface StoreFill {
  id: string;
  type: string;
  /** '' = it is there for all servers. */
  host: string;
  share: number;
  usedBytes: number;
  totalBytes: number;
}

/** Every storage that says how full it is, the fullest first. */
export function storageFills(servers: Record<string, ServerFacts>): StoreFill[] {
  const out = new Map<string, StoreFill>();
  const newest = Object.values(currentReads(servers)).sort((a, b) =>
    b.collectedAt.localeCompare(a.collectedAt),
  );
  for (const f of newest)
    for (const s of f.live.storageStatus ?? []) {
      if (!s.active || s.usedBytes === undefined || !s.totalBytes) continue;
      const host = SHARED.has(s.type) ? '' : f.host;
      const key = `${host}/${s.id}`;
      if (!out.has(key))
        out.set(key, {
          ...{ id: s.id, type: s.type, host, share: s.usedBytes / s.totalBytes },
          ...{ usedBytes: s.usedBytes, totalBytes: s.totalBytes },
        });
    }
  return [...out.values()].sort((a, b) => b.share - a.share);
}

/** A pool of one server under a storage: what it can hold and holds, as read; null = not told. */
export function poolRead(
  servers: Record<string, ServerFacts>,
  storage: string,
): { sizeTb: number; usedTb: number } | null {
  const at = Object.values(currentReads(servers)).flatMap(
    (f) =>
    (f.diskUse ?? []).filter((u) => u.kind !== 'system' && u.kind !== 'ceph' && u.storages.includes(storage) && u.sizeBytes), // prettier-ignore
  );
  return at.length === 1
    ? { sizeTb: at[0]!.sizeBytes! / 1e12, usedTb: (at[0]!.usedBytes ?? 0) / 1e12 }
    : null;
}

export interface PlaceFill {
  host: string;
  /** The pool, or where the folder is. */
  name: string;
  key: string;
  kind: string;
  share: number;
}

/** Pools and folders Proxmox VE knows nothing of, and so does not say how full they are. */
export const fillsBeside = (servers: Record<string, ServerFacts>): PlaceFill[] =>
  Object.values(currentReads(servers)).flatMap((f) =>
    (f.diskUse ?? []).flatMap((u): PlaceFill[] => {
      const share = shareOf(u);
      // A storage can have a part of the pool only: with the pool full, that part is full as well.
      const told = (f.live.storageStatus ?? []).some(
        (s) => u.storages.includes(s.id) && s.active && s.usedBytes !== undefined && s.totalBytes && s.usedBytes / s.totalBytes > (share ?? 0) - 0.05, // prettier-ignore
      );
      if (u.kind === 'system' || u.kind === 'ceph' || told || share === null) return [];
      return [{ host: f.host, name: u.path ?? u.name, key: u.name, kind: u.kind, share }];
    }),
  );

/** What has the least room left, whoever tells it. */
export function fullestOf(
  servers: Record<string, ServerFacts>,
): { id: string; share: number } | null {
  const all = [
    ...storageFills(servers).map((s) => ({ id: s.id, share: s.share })),
    ...fillsBeside(servers).map((p) => ({ id: p.key, share: p.share })),
  ];
  return all.sort((a, b) => b.share - a.share)[0] ?? null;
}

/** How full Ceph may be so that a lost disk or server still fits: the smallest of its limits. */
export function cephLimit(config: ProjectConfig): number | null {
  if (!hasCeph(config)) return null;
  const { recommendedTb, usableTb } = cephCapacity(config);
  return usableTb > 0 && recommendedTb > 0 ? recommendedTb / usableTb : null;
}

/** The fullest storage of Ceph; null = no read tells. */
export const cephFill = (servers: Record<string, ServerFacts>): StoreFill | null =>
  storageFills(servers).find((s) => CEPH.has(s.type)) ?? null;

/** What is too full, and for Ceph also what a failure would no longer fit into. */
export function fillLines(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): CheckLine[] {
  const t = MESSAGES[locale].engine.storageFill;
  const limit = cephLimit(config);
  // Several pools share the room of one Ceph: the fullest tells for all.
  let ceph = false;
  const stores = storageFills(servers).flatMap((s): CheckLine[] => {
    // The backup server says itself how full it is, and what frees room there.
    if (s.type === 'pbs') return [];
    const percent = Math.round(s.share * 100);
    const name = [s.host, s.id].filter(Boolean).join(' ');
    const line = (help: CheckLine['help'], text: string): CheckLine => ({
      ...{ state: 'fail', key: `fill:${s.host}/${s.id}`, text },
      ...(s.host && { host: s.host }),
      ...(help && { help }),
    });
    if (CEPH.has(s.type)) {
      if (ceph) return [];
      ceph = true;
      const safe = limit === null ? null : Math.round(limit * 100);
      if (s.share >= CEPH_NEARFULL)
        return [
          line(s.share >= STORE_FULL_NOW ? 'cephFullNow' : 'cephFull', t.ceph(name, percent, safe)),
        ];
      return limit !== null && s.share > limit
        ? [line('cephTight', t.cephTight(name, percent, safe!))]
        : [];
    }
    if (s.share < fullAt(s.type)) return [];
    const help = s.type === 'zfspool' ? 'poolFull' : 'storageFull';
    return [line(s.share >= STORE_FULL_NOW ? 'storageFullNow' : help, t.full(name, percent))];
  });
  const beside = fillsBeside(servers).flatMap((p): CheckLine[] =>
    p.share < fullAt(p.kind)
      ? []
      : [
          {
            ...{ state: 'fail', key: `fill:${p.host}/${p.key}`, host: p.host },
            help: p.kind === 'zfs' ? 'poolFull' : 'storageFull',
            text: t.full(`${p.host} ${p.name}`, Math.round(p.share * 100)),
          },
        ],
  );
  return [...stores, ...beside];
}
