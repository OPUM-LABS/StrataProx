// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** A disk that can be cleared, as the script on the server lists it. */
export interface UsedDisk {
  name: string;
  bytes: number;
  model: string;
  serial: string;
  /** What is on it, each once. */
  holds: DiskContent[];
}
export type DiskContent =
  | { kind: 'zfs' | 'lvm' | 'fs'; name: string; type: string }
  | { kind: 'ceph' }
  | { kind: 'partitions'; count: number }
  | { kind: 'other' };

function contentOf(word: string): DiskContent {
  const at = word.indexOf('=');
  const [type, name] = at < 0 ? [word, ''] : [word.slice(0, at), word.slice(at + 1)];
  if (type === 'zfs_member') return { kind: 'zfs', name, type };
  if (type === 'ceph_bluestore' || (type === 'LVM2_member' && name.startsWith('ceph-')))
    return { kind: 'ceph' };
  if (type === 'LVM2_member') return { kind: 'lvm', name, type };
  if (type === 'partitions') return { kind: 'partitions', count: Number(name) || 1 };
  if (type === 'signature') return { kind: 'other' };
  return { kind: 'fs', name, type };
}

/** The question of the script: a line per disk, its fields by tabs. */
export function usedDisksOf(text: string): UsedDisk[] {
  return text.split('\n').flatMap((line) => {
    const [name = '', bytes = '', model = '', serial = '', what = ''] = line.split('\t');
    if (!/^[a-z0-9]+$/.test(name)) return [];
    const words = [...new Set(what.split(',').filter(Boolean))];
    // The partitions alone say little when it is known what is in them.
    const known = words.filter((w) => !w.startsWith('partitions='));
    const holds = (known.length > 0 ? known : words).map(contentOf);
    return [{ name, bytes: Number(bytes) || 0, model, serial, holds }];
  });
}
