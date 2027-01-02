// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { blockText, commandBlocks, guiPaths } from '../src/lib/commandBlocks.ts';

describe('the commands of a step, taken apart for reading', () => {
  it('makes a block per place a trailing comment names, and keeps other comments as notes', () => {
    const parts = commandBlocks(
      [
        'pveceph init --network 192.0.2.0/24',
        'pveceph mon create   # on pve1, pve2, pve3',
        'pveceph mgr create   # on at least two nodes',
        'ceph -s   # expect HEALTH_OK',
      ].join('\n'),
      'en',
    );
    expect(parts).toEqual([
      { kind: 'code', place: undefined, lines: [{ code: 'pveceph init --network 192.0.2.0/24' }] },
      { kind: 'code', place: 'On pve1, pve2, pve3', lines: [{ code: 'pveceph mon create' }] },
      { kind: 'code', place: 'On at least two nodes', lines: [{ code: 'pveceph mgr create' }] },
      { kind: 'code', place: undefined, lines: [{ code: 'ceph -s', note: 'expect HEALTH_OK' }] },
    ]);
  });

  it('takes a comment line as the place of what follows, up to a blank line', () => {
    const parts = commandBlocks(
      [
        '# on the primary PBS: a read-only token',
        'proxmox-backup-manager user create sync@pbs',
        'proxmox-backup-manager user generate-token sync@pbs offsite   # shows the secret once',
        '',
        '# Configuration → Remotes → Add: name primary',
        'proxmox-backup-manager sync-job create offsite',
      ].join('\n'),
      'en',
    );
    expect(parts).toEqual([
      { kind: 'note', text: 'A read-only token' },
      {
        kind: 'code',
        place: 'On the primary PBS',
        lines: [
          { code: 'proxmox-backup-manager user create sync@pbs' },
          {
            code: 'proxmox-backup-manager user generate-token sync@pbs offsite',
            note: 'shows the secret once',
          },
        ],
      },
      { kind: 'note', text: 'Configuration → Remotes → Add: name primary' },
      {
        kind: 'code',
        place: undefined,
        lines: [{ code: 'proxmox-backup-manager sync-job create offsite' }],
      },
    ]);
  });

  it('knows the places in German, and copies a block without its notes', () => {
    const [part] = commandBlocks(
      'pvecm add 192.0.2.11   # auf pve2\npvecm status   # auf pve2',
      'de',
    );
    expect(part).toMatchObject({ kind: 'code', place: 'Auf pve2' });
    expect(blockText((part as { lines: { code: string }[] }).lines as never)).toBe(
      'pvecm add 192.0.2.11\npvecm status',
    );
  });

  it('keeps a command together over continued lines and here-documents', () => {
    const parts = commandBlocks(
      [
        'zpool create tank \\',
        '  mirror /dev/a /dev/b   # on every node',
        "cat > /etc/x.conf <<'EOF'",
        'a = 1   # not a comment of the shell',
        'EOF',
        "printf 'a  # b'",
      ].join('\n'),
      'en',
    );
    expect(parts).toEqual([
      {
        kind: 'code',
        place: 'On every node',
        lines: [{ code: 'zpool create tank \\\n  mirror /dev/a /dev/b' }],
      },
      {
        kind: 'code',
        place: undefined,
        lines: [
          { code: "cat > /etc/x.conf <<'EOF'\na = 1   # not a comment of the shell\nEOF" },
          { code: "printf 'a  # b'" },
        ],
      },
    ]);
  });

  it('finds the paths through the GUI in a text', () => {
    expect(guiPaths('Datacenter → Options → Migration Settings, or the file.')).toEqual([
      ['Datacenter', 'Options', 'Migration Settings'],
      ', or the file.',
    ]);
    expect(guiPaths('Control Panel → Update & Restore. Then choose PVE 9.4 → Options.')).toEqual([
      ['Control Panel', 'Update & Restore'],
      '. Then choose ',
      ['PVE 9.4', 'Options'],
      '.',
    ]);
    expect(guiPaths('(Administration → Storage / Disks, Directory)')).toEqual([
      '(',
      ['Administration', 'Storage / Disks'],
      ', Directory)',
    ]);
    expect(guiPaths('Target disk: Options → ZFS (RAID1) across')).toEqual([
      'Target disk: ',
      ['Options', 'ZFS (RAID1)'],
      ' across',
    ]);
    expect(guiPaths('no path here')).toEqual(['no path here']);
  });
});
