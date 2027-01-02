// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The commands in the text of a step, to show them as blocks that copy (expert view). One that
 * only looks comes before the text. One that changes something comes after it: what has to be done
 * first, such as unplugging a server, stands there.
 */
export interface StepCommands {
  /** Before the text. */
  looks: string[];
  /** After it. */
  acts: string[];
}

const LOOKS = [
  /^ceph (-s|osd (ls-tree|tree|metadata|perf)\b)/,
  /^ha-manager status\b/,
  /^journalctl\b/,
  /^ls -l\b/,
  /^pct list\b/,
  /^ps -/,
  /^pvecm status\b/,
  /^pvenode task list\b/,
  /^pvesh get\b/,
  /^pvesm (list|path|status)\b/,
  /^pvesr list\b/,
  /^qm list\b/,
  /^vmstat\b/,
  /^zpool status\b/,
];
const ACTS = [/^ceph mon remove\b/, /^ceph osd (un)?set noout$/, /^ceph osd (out|purge|safe-to-destroy)\b/, /^pveceph (install|osd create)\b/, /^mkdir /, /^mv /, /^proxmox-boot-tool /, /^pvecm (add|delnode)\b/, /^sgdisk /, /^shutdown /, /^tar /, /^zpool replace\b/]; // prettier-ignore

const is = (kinds: readonly RegExp[]) => (code: string) => kinds.some((k) => k.test(code));

/** Whatever else is written as code, such as a name or a half command, stays in the text only. */
export function commandsOf(codes: readonly string[]): StepCommands {
  // A look in a step that changes something is the check afterwards, so all keep their order.
  if (codes.some(is(ACTS))) return { looks: [], acts: codes.filter(is([...LOOKS, ...ACTS])) };
  return { looks: codes.filter(is(LOOKS)), acts: [] };
}

/** The same for a text with its code in backticks. */
export const commandsIn = (text: string): StepCommands =>
  commandsOf(text.split(/`([^`]+)`/).filter((_, i) => i % 2 === 1));

/**
 * What copies together. Only commands that look and are complete: one to fill in, and one that
 * changes something, is copied for itself.
 */
export function copyBlocks({ looks, acts }: StepCommands): { looks: string[]; acts: string[] } {
  const whole = looks.filter((c) => !c.includes('<'));
  return {
    looks: [
      ...(whole.length > 0 ? [whole.join('\n')] : []),
      ...looks.filter((c) => c.includes('<')),
    ],
    acts: [...acts],
  };
}
