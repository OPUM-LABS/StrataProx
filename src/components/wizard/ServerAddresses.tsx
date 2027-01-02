// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { allNodes, ownAddresses, roleIp, type NodeInfo } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { containsIp, hostIp, ipToInt, parseCidr } from '../../lib/ipv4.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { serverNames } from '../../model/naming.ts';
import { MAX_NODES, NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Unfold } from '../ui/Unfold.tsx';
import { AddressLine, EachButton } from './AddressLine.tsx';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);
/** So many servers have to fit behind the first one. */
const LAST = 254 - MAX_NODES;

/** The first address, from which the servers count up, and behind it the one of each. */
export function ServerAddresses() {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.addressTable;
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateAddressing);
  const a = config.network.addressing;
  const { subnet } = a.vlans.management;
  const servers = allNodes(config);
  // One that differs is not to be missed.
  const [open, setOpen] = useState(a.own !== undefined || a.hostIds !== undefined);
  /** One has the address of the gateway: the finding about it leads here. */
  const clash = servers.some((s) => hostIp(subnet, s.hostId) === a.gateway || a.own?.[String(s.index)]?.management === a.gateway); // prettier-ignore
  const ends = servers.map((x) => x.hostId).sort((x, y) => x - y);
  // One after the other, or one that was taken out of the middle.
  const inRow = ends.every((x, i) => x === ends[0]! + i);
  const last = inRow && ends.length > 2 ? `.${ends[0]} – .${ends.at(-1)}` : ends.map((x) => `.${x}`).join(', '); // prettier-ignore
  const parse = (text: string): ParseResult<string> => {
    const ip = parseIp(text);
    if (!ip.ok) return ip;
    const id = containsIp(subnet, ip.value) ? ipToInt(ip.value) - parseCidr(subnet).network : 0;
    return id >= 1 && id <= LAST
      ? ip
      : { ok: false, error: n.firstHostWrong(hostIp(subnet, 1) ?? '', hostIp(subnet, LAST) ?? '') };
  };
  return (
    <>
      <li className="py-2" data-field="network.addressing.firstHostId">
        <AddressLine
          name={
            <span translate="no" className="font-mono">
              {serverNames(config)}
            </span>
          }
          network={t.common.labels.trafficRole.management}
          address={
            <ValidatedInput
              value={hostIp(subnet, a.firstHostId) ?? ''}
              parse={parse}
              onCommit={(ip) => update({ firstHostId: ipToInt(ip) - parseCidr(subnet).network })}
              ariaLabel={n.firstHost}
              onLeave
              mono
            />
          }
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span>
              {n.firstHost}. {n.firstHostHint(last)}
            </span>
            {servers.length > 1 && (
              <EachButton
                open={open}
                onToggle={() => setOpen(!open)}
                label={x.each}
                aria={x.eachAria}
              />
            )}
          </div>
        </AddressLine>
      </li>
      {servers.length > 1 && (
        <Unfold as="li" open={open || Boolean(clash)} data-field="network.addressing.own">
          <div className="py-2 pl-3">
            <ul className="flex flex-col gap-2 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
              {servers.map((s) => (
                <li key={s.index}>
                  <ServerLine server={s} servers={servers} />
                </li>
              ))}
              <li className="text-xs text-slate-600 dark:text-slate-400">{x.ownNote}</li>
            </ul>
          </div>
        </Unfold>
      )}
    </>
  );
}

function ServerLine({ server, servers }: { server: NodeInfo; servers: readonly NodeInfo[] }) {
  const t = useT();
  const x = t.wizard.addressTable;
  const role = t.common.labels.trafficRole;
  const config = useProject((s) => s.config);
  const set = useProject((s) => s.setServerAddress);
  const plan = useNetworkPlan();
  const { own, hostIds, vlans } = config.network.addressing;
  const { subnet } = vlans.management;
  const key = String(server.index);
  const parse = (text: string): ParseResult<string> => {
    const ip = parseIp(text);
    if (!ip.ok) return ip;
    const { network, size } = parseCidr(subnet);
    const top = Math.min(254, size - 2);
    const id = containsIp(subnet, ip.value) ? ipToInt(ip.value) - network : 0;
    if (id < 1 || id > top)
      return { ok: false, error: x.serverRange(hostIp(subnet, 1) ?? '', hostIp(subnet, top) ?? '') }; // prettier-ignore
    const other = servers.find(
      (s) => s.index !== server.index && roleIp(plan, 'management', s) === ip.value,
    );
    return other ? { ok: false, error: x.inUse(other.hostname) } : ip;
  };
  const lines = ownAddresses(config, plan, server)
    .map((y) => ({ ...y, roles: y.roles.filter((r) => r !== 'management') }))
    .filter((y) => y.roles.length > 0);
  return (
    <AddressLine
      name={
        <span translate="no" className="font-mono">
          {server.hostname}
        </span>
      }
      network={role.management}
      address={
        <ValidatedInput
          value={roleIp(plan, 'management', server) ?? ''}
          parse={parse}
          onCommit={(ip) => set(server.index, ip)}
          ariaLabel={t.wizard.ipPlan.addressAria(server.hostname)}
          onLeave
          mono
        />
      }
      action={
        (own?.[key] || hostIds?.[key] !== undefined) && (
          <Button
            variant="ghost"
            className="px-1.5!"
            icon={<RotateCcw className="h-4 w-4" aria-hidden />}
            aria-label={x.likeAria(server.hostname)}
            title={x.like}
            onClick={() => set(server.index, null)}
          />
        )
      }
    >
      {lines.length > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {lines.map((y) => `${y.roles.map((r) => role[r]).join(', ')}: ${y.address}`).join(' · ')}
        </p>
      )}
    </AddressLine>
  );
}
