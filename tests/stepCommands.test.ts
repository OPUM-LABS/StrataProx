// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { troubleCommands } from '../src/engine/guestTrouble.ts';
import { buildReport } from '../src/engine/report/build.ts';
import type { Block } from '../src/engine/report/model.ts';
import { MESSAGES } from '../src/i18n/index.ts';
import { commandsIn, commandsOf, copyBlocks } from '../src/lib/stepCommands.ts';
import { SAMPLES } from '../src/model/samples.ts';

/** Emergency in the expert view: the commands of the steps as blocks to copy. */

/** Names and addresses in the texts that are written as code and are no command to run. */
const WORDS =
  /^(id|si|so|wa|lxc|qemu-server|root|ssh root@<.+>|proxmox-file-restore (list|extract))$/;
/** Commands that must not be run by somebody who has not read what stands before them. */
const CHANGES =
  /\b(mv|shutdown|replace|set|unset|start|stop|reboot|mkdir|tar|delnode|add|purge|remove|sgdisk|proxmox-boot-tool|osd out|destroy|pveceph install|osd create)\b/;

const codes = (blocks: readonly Block[]): string[] =>
  blocks.flatMap((b) =>
    (b.kind === 'text'
      ? [b.text]
      : b.kind === 'list'
        ? b.items
        : b.kind === 'table'
          ? b.rows.flat()
          : []
    ).flatMap((r) => r.filter((s) => s.code).map((s) => s.text)),
  );

describe('the commands of the emergency steps', () => {
  it('are all known, and one that changes something never comes before its text', () => {
    const seen = new Set<string>();
    for (const locale of ['en', 'de'] as const) {
      for (const s of SAMPLES) {
        const project = s.build();
        project.config.report.level = 'emergency';
        for (const c of buildReport(project, { locale }).report.chapters)
          for (const code of codes(c.blocks)) seen.add(code);
      }
      const { cli, tar, ...rest } = MESSAGES[locale].trouble.back.steps;
      for (const text of [
        cli,
        tar(200),
        ...Object.values(rest).filter((x) => typeof x === 'string'),
      ])
        text.split(/`([^`]+)`/).forEach((x, i) => i % 2 === 1 && seen.add(x));
    }
    expect(seen.size).toBeGreaterThan(20);
    for (const code of seen) {
      const { looks, acts } = commandsOf([code]);
      if (WORDS.test(code)) expect([...looks, ...acts], code).toEqual([]);
      else if (CHANGES.test(code)) expect([looks, acts], code).toEqual([[], [code]]);
      else expect([looks, acts], code).toEqual([[code], []]);
    }
  });

  it('copy together only when they look and are complete', () => {
    const t = MESSAGES.en.engine.report.emergency;
    expect(copyBlocks(commandsIn(t.off.check)).looks).toEqual(['qm list\npct list']);
    expect(copyBlocks(commandsIn(t.cases.osdFind)).looks).toEqual([
      'ceph osd tree down',
      'ceph osd metadata <ID>',
    ]);
    const move = copyBlocks(commandsIn(t.cases.byHand.shared));
    expect(move.looks).toEqual([]);
    expect(move.acts).toHaveLength(1);
    expect(copyBlocks(commandsIn(t.cases.zfsReplace))).toEqual({
      // First the swap, then the look whether it is through.
      looks: [],
      acts: ['zpool replace <POOL> <OLD-DISK> <NEW-DISK>', 'zpool status'],
    });
  });

  it('are those of the chosen guest, by its kind', () => {
    const vm = troubleCommands({ id: 101, type: 'vm' });
    expect(vm.look).toEqual({ looks: ['qm status 101'], acts: ['qm start 101'] });
    expect(vm.hangs).toEqual({ looks: [], acts: ['qm reboot 101', 'qm stop 101', 'qm start 101'] });
    const container = troubleCommands({ id: 200, type: 'container' });
    expect(JSON.stringify(container)).not.toMatch(/\bqm\b/);
    expect(container.hangs.acts).toContain('pct stop 200');
    for (const step of [...Object.values(vm), ...Object.values(container)]) {
      for (const c of step.looks) expect(c).not.toMatch(CHANGES);
      for (const c of step.acts) expect(c).toMatch(CHANGES);
    }
  });
});
