// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { oobPlan, realPorts, type OobPort } from '../../engine/oobPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { containsIp, hostIp, ipToInt, parseCidr } from '../../lib/ipv4.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { addressList, sameBox } from '../../engine/addressPlan.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { inManagement, maintenanceNet } from '../../model/maintenance.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Unfold } from '../ui/Unfold.tsx';
import { AddressLine, EachButton } from './AddressLine.tsx';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);

/** The addresses of the remote maintenance: StrataProx counts them, a server can have its own. */
export function OobAddresses() {
  const { wizard: t, common } = useT();
  const x = t.addressTable;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const beside = inManagement(config);
  const setOwnPort = useProject((s) => s.setOwnPort);
  const [open, setOpen] = useState(false);
  const { ports } = oobPlan(config, locale);
  // What the plan only counted stays open on a cluster others have set up.
  const real = realPorts(config, locale);
  const all = real.flatMap((p) => p.address ?? []).sort((a, b) => ipToInt(a) - ipToInt(b));
  return (
    <>
      <li className="py-2">
        <AddressLine
          name={x.oobPorts}
          network={beside ? common.labels.trafficRole.management : t.network.oobNetwork}
          address={
            <span className="font-mono text-sm">
              {all.length > 1 ? `${all[0]} – .${all.at(-1)!.split('.')[3]}` : (all[0] ?? x.open)}
            </span>
          }
        >
          <EachButton
            open={open}
            onToggle={() => setOpen(!open)}
            label={x.eachOob(ports.length)}
            aria={x.oobAria}
          />
        </AddressLine>
      </li>
      <Unfold as="li" open={open}>
        <div className="py-2 pl-3">
          <ul className="flex flex-col gap-2 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
            {(config.network.oob.noPort ?? [])
              .filter((id) => id.startsWith('nas-'))
              .map((id) =>
                // prettier-ignore
                <li key={id}>
                <AddressLine
                  name={id.slice(4)}
                  network={null}
                  address={<span className="text-sm">{x.overOwn}</span>}
                  action={
                    <Button variant="ghost" onClick={() => setOwnPort(id, true)}>
                      {x.ownPort}
                    </Button>
                  }
                />
              </li>,
              )}
            {ports.map((p) => (
              <li key={p.id}>
                <PortLine
                  port={real.some((r) => r.id === p.id) ? p : { ...p, address: null }}
                  ports={real}
                />
              </li>
            ))}
            <li className="text-xs text-slate-600 dark:text-slate-400">
              {config.meta.running && !config.meta.built
                ? t.network.oobRealHint
                : beside
                  ? t.network.oobBesideHint
                  : t.network.oobSubnetHint}
            </li>
          </ul>
        </div>
      </Unfold>
    </>
  );
}

function PortLine({ port, ports }: { port: OobPort; ports: readonly OobPort[] }) {
  const t = useT().wizard;
  const x = t.addressTable;
  const config = useProject((s) => s.config);
  const { addresses, given } = config.network.oob;
  const { subnet } = maintenanceNet(config);
  const setServer = useProject((s) => s.setBmcAddress);
  const setOther = useProject((s) => s.setMaintenancePort);
  const swap = useProject((s) => s.swapMaintenancePorts);
  const setOwnPort = useProject((s) => s.setOwnPort);
  const node = /^bmc-(\d+)$/.exec(port.id)?.[1];
  const set = (ip: string | null) =>
    node ? setServer(Number(node), ip || null) : setOther(port.id, ip || null);
  // One of the devices above has its address there.
  const above = config.network.devices?.some((d) => d.device === port.id && d.address);
  const own = node ? addresses?.[node] : given?.[port.id];
  const holderOf = (ip: string) => ports.find((p) => p.id !== port.id && p.address === ip);
  const parse = (text: string): ParseResult<string> => {
    // Without one: counted, or open on a cluster others have set up.
    if (text.trim() === '') return { ok: true, value: '' };
    const ip = parseIp(text);
    if (!ip.ok) return ip;
    const { network, size } = parseCidr(subnet);
    const id = containsIp(subnet, ip.value) ? ipToInt(ip.value) - network : 0;
    if (id < 1 || id > size - 2)
      return { ok: false, error: x.serverRange(hostIp(subnet, 1) ?? '', hostIp(subnet, size - 2) ?? '') }; // prettier-ignore
    // Also one that was only counted: another device never moves by itself (round 32).
    const other = holderOf(ip.value);
    if (other) return { ok: false, error: x.inUse(other.device) };
    // Beside the servers: their addresses, the router's and those of the devices are taken.
    const row = inManagement(config) ? addressList(config, planNetwork(config)).find((r) => !r.maintenance && !r.suggested && r.address.split('/')[0] === ip.value) : undefined; // prettier-ignore
    const nas = row && sameBox({ ...port, address: ip.value }, [{ label: row.device, address: ip.value }]); // prettier-ignore
    return row && !nas ? { ok: false, error: x.inUse(row.device) } : ip;
  };
  return (
    <AddressLine
      name={
        <>
          {port.device}{' '}
          <span className="text-xs text-slate-600 dark:text-slate-400">· {port.port}</span>
        </>
      }
      network={null}
      address={
        !above ? (
          <ValidatedInput
            value={port.address ?? ''}
            parse={parse}
            onCommit={(ip) => set(ip)}
            onLeave
            offer={(text) => {
              const other = holderOf(text.trim());
              return other && port.address
                ? { label: x.swap(other.device), run: () => swap(port.id, other.id) }
                : null;
            }}
            ariaLabel={t.ipPlan.addressAria(`${port.device} (${port.port})`)}
            mono
          />
        ) : (
          <span className="font-mono text-sm">{port.address ?? x.open}</span>
        )
      }
      action={
        port.id.startsWith('nas-') ? (
          // A NAS is mostly looked after where it serves its files.
          <Button variant="ghost" onClick={() => setOwnPort(port.id, false)}>
            {x.noOwnPort}
          </Button>
        ) : (
          // Where nothing is counted, an empty field is the way back.
          own &&
          !(config.meta.running && !config.meta.built) && (
            <Button
              variant="ghost"
              className="px-1.5!"
              icon={<RotateCcw className="h-4 w-4" aria-hidden />}
              aria-label={x.likeAria(port.device)}
              title={x.like}
              onClick={() => set(null)}
            />
          )
        )
      }
    />
  );
}
