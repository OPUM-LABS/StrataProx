// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { guestNetworks, networkCalled } from './guestGuide.ts';
import { guestDiskGb, guestNetworkIds, guestStorageIds } from './guestList.ts';
import { planNetwork } from './networkGenerator.ts';

export interface GuestFact {
  id: number;
  label: string;
  from: string | null;
  to: string | null;
}

/** What a change does to the VMs and containers: those that come or go, and what each of them gets. Pure. */
export function guestFacts(
  config: ProjectConfig,
  before: readonly Guest[],
  now: readonly Guest[],
  locale: Locale,
): GuestFact[] {
  const M = MESSAGES[locale];
  const t = M.engine.change.guestFacts;
  const gb = (n: number) => t.gb(M.common.num(String(Math.round(n * 10) / 10)));
  const networks = guestNetworks(config, planNetwork(config), locale);
  const yes = (v: boolean) => M.engine.report[v ? 'yes' : 'no'];
  const nets = (g: Guest) =>
    guestNetworkIds(g)
      .map((id) => networkCalled(networks, id)?.label ?? id)
      .join(', ');
  const parts = (g: Guest): Record<string, string> => ({
    [t.cores]: String(g.cores),
    [t.ram]: gb(g.memoryGb),
    [t.disk]: gb(guestDiskGb(g)),
    [t.storage]: guestStorageIds(g).join(', '),
    [t.network]: nets(g),
    [t.ha]: yes(g.ha),
    [t.onboot]: yes(g.onboot),
  });
  const called = (g: Guest) => (g.name ? `${g.name} (${g.id})` : String(g.id));
  const was = new Map(before.map((g) => [g.id, g]));
  const is = new Map(now.map((g) => [g.id, g]));
  return [
    ...now.flatMap((g): GuestFact[] => {
      if (g.draft) return [];
      const old = was.get(g.id);
      const b = parts(g);
      if (!old) return [{ id: g.id, label: called(g), from: null, to: Object.values(b).filter(Boolean).slice(1, 3).join(' · ') }]; // prettier-ignore
      const a = parts(old);
      return Object.keys(b)
        .filter((k) => a[k] !== b[k])
        .map((k) => ({
          id: g.id,
          label: `${called(g)}, ${k}`,
          from: a[k] || null,
          to: b[k] || null,
        }));
    }),
    ...before
      .filter((g) => !g.draft && !is.has(g.id))
      .map((g) => ({ id: g.id, label: called(g), from: gb(guestDiskGb(g)), to: null })),
  ];
}
