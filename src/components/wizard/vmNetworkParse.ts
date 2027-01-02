// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { wasThere } from '../../engine/guestCompare.ts';
import { guestsIn } from '../../engine/guestVlans.ts';
import { usesVni } from '../../engine/networkGenerator.ts';
import { vlanUsed } from '../../engine/networkUse.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { intParser, parseVlanId, type ParseResult } from '../../lib/parsers.ts';
import { MAX_VNI, type GuestVlan, type Vnet } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

/** The number of a VLAN for VMs on the bridge; `row` is its line in the table of the networks. */
export function useParseGuestVlan(
  row: string,
  v: GuestVlan,
): (text: string) => ParseResult<number> {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const t = useT().wizard.guestVlans;
  const locale = useLocale();
  return (text) => {
    const r = parseVlanId(text);
    if (!r.ok) return r;
    // Without a number it would be the network of the bridge itself.
    if (r.value === null) return { ok: false, error: t.vlanNeeded };
    // Another number for a network with VMs in it would only be true on paper.
    const there = guestsIn(config, v.vlan, guests).filter(wasThere);
    if (r.value !== v.vlan && there.length > 0)
      return { ok: false, error: t.guestsInIt(there.map((g) => g.name || String(g.id)).join(', ')) }; // prettier-ignore
    const used = r.value === v.vlan ? null : vlanUsed(config, r.value, row, locale);
    return used
      ? { ok: false, error: t.taken(used.by, r.value, used.free) }
      : { ok: true, value: r.value };
  };
}

/** The number of a VNet: its VLAN, or its VNI in a tunnel between the servers. */
export function useParseVnetTag(row: string, vnet: Vnet): (text: string) => ParseResult<number> {
  const config = useProject((s) => s.config);
  const t = useT().wizard.guestVlans;
  const locale = useLocale();
  const vni = usesVni(config.network.sdn.zoneType);
  const parse = useMemo(
    () => (vni ? intParser(1, MAX_VNI, 'VNI') : intParser(1, 4094, 'VLAN tag')),
    [vni],
  );
  return (text) => {
    const r = parse(text);
    if (!r.ok || vni || r.value === vnet.tag) return r;
    const used = vlanUsed(config, r.value, row, locale);
    return used ? { ok: false, error: t.taken(used.by, r.value, used.free) } : r;
  };
}
