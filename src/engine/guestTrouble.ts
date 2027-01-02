// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { LiveGuest } from '../model/serverFacts.ts';
import type { StepCommands } from '../lib/stepCommands.ts';

export type TroubleStep = 'look' | 'console' | 'others' | 'hangs' | 'again' | 'data';

/** The tool of Proxmox VE for this kind of guest. */
const toolOf = (type: LiveGuest['type']) => (type === 'container' ? 'pct' : 'qm');

export const startCommand = ({ id, type }: Pick<LiveGuest, 'id' | 'type'>): string =>
  `${toolOf(type)} start ${id}`;

/** What the steps for a guest that does not work are in the shell of its server. */
export function troubleCommands({
  id,
  type,
}: Pick<LiveGuest, 'id' | 'type'>): Record<TroubleStep, StepCommands> {
  const tool = toolOf(type);
  const start = startCommand({ id, type });
  return {
    look: { looks: [`${tool} status ${id}`], acts: [start] },
    // Its addresses, seen from inside; for a VM the guest agent tells them.
    console: {
      looks: [
        type === 'container' ? `pct exec ${id} -- ip addr` : `qm guest cmd ${id} network-get-interfaces`, // prettier-ignore
      ],
      acts: [],
    },
    others: { looks: ['pvesh get /cluster/resources --type vm'], acts: [] },
    hangs: { looks: [], acts: [`${tool} reboot ${id}`, `${tool} stop ${id}`, start] },
    again: {
      looks: ['journalctl -k --since "2 days ago" | grep -i "out of memory"'],
      acts: [],
    },
    data: { looks: [], acts: [] },
  };
}
