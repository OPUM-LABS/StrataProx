// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import type { GuestNetwork } from './guestGuide.ts';

/**
 * Commands that put network cards from one bridge to another, with everything else they have, above
 * all their MAC address. On a server that does not have the VM nothing happens.
 */
export function guestsToBridge(
  guests: readonly Guest[],
  from: Pick<GuestNetwork, 'bridge' | 'tag'>,
  to: Pick<GuestNetwork, 'bridge' | 'tag'>,
): string[] {
  const edits = [
    `s/bridge=${from.bridge}(,|$)/bridge=${to.bridge}\\1/`,
    ...(from.tag === to.tag ? [] : ['s/,tag=[0-9]+//', ...(to.tag === null ? [] : [`s/$/,tag=${to.tag}/`])]), // prettier-ignore
  ].join('; ');
  const mine = `bridge=${from.bridge}${from.tag === null ? '' : `.*,tag=${from.tag}`}(,|$)`;
  return (['qm', 'pct'] as const).flatMap((tool) => {
    const ids = guests
      .filter((g) => (g.kind === 'container') === (tool === 'pct'))
      .map((g) => g.id);
    if (ids.length === 0) return [];
    const config = `${tool} config $id 2>/dev/null`;
    return [
      `for id in ${ids.join(' ')}; do for n in $(${config} | sed -nE '/${mine}/s/^(net[0-9]+):.*/\\1/p'); do ${tool} set $id --$n "$(${config} | sed -nE "s/^$n: //p" | sed -E '${edits}')"; done; done`,
    ];
  });
}
