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
    if (s.share < STORE_FULL) return [];
    return [
      line(s.share >= STORE_FULL_NOW ? 'storageFullNow' : 'storageFull', t.full(name, percent)),
    ];
  });
  // Pools and folders Proxmox VE knows nothing of: it does not say how full they are.
  const beside = Object.values(currentReads(servers)).flatMap((f) =>
    (f.diskUse ?? []).flatMap((u): CheckLine[] => {
      const told = (f.live.storageStatus ?? []).some((s) => u.storages.includes(s.id));
      if (u.kind === 'system' || told || !u.sizeBytes) return [];
      const share = (u.usedBytes ?? 0) / u.sizeBytes;
      if (share < (u.kind === 'zfs' ? POOL_FULL : STORE_FULL)) return [];
      return [
        {
          ...{ state: 'fail', key: `fill:${f.host}/${u.name}` },
          help: u.kind === 'zfs' ? 'poolFull' : 'storageFull',
          text: t.full(`${f.host} ${u.path ?? u.name}`, Math.round(share * 100)),
        },
      ];
    }),
  );
  return [...stores, ...beside];
}
