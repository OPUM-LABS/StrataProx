import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { oobPlan, type OobPort } from '../../engine/oobPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { containsIp, hostIp, ipToInt, parseCidr } from '../../lib/ipv4.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Unfold } from '../ui/Unfold.tsx';
import { AddressLine, EachButton } from './AddressLine.tsx';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);

/** The addresses of the remote maintenance: StrataProx counts them, a server can have its own. */
export function OobAddresses() {
  const t = useT().wizard;
  const x = t.addressTable;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const [open, setOpen] = useState(false);
  const { ports } = oobPlan(config, locale);
  const all = ports.flatMap((p) => p.address ?? []).sort((a, b) => ipToInt(a) - ipToInt(b));
  return (
    <>
      <li className="py-2">
        <AddressLine
          name={x.oobPorts}
          network={t.network.oobNetwork}
          address={
            <span className="font-mono text-sm">
              {all.length > 1 ? `${all[0]} – .${all.at(-1)!.split('.')[3]}` : all[0]}
            </span>
          }
        >
          <EachButton
            open={open}
            onToggle={() => setOpen(!open)}
            label={x.eachOob(all.length)}
            aria={x.oobAria}
          />
        </AddressLine>
      </li>
      <Unfold as="li" open={open}>
        <div className="py-2 pl-3">
          <ul className="flex flex-col gap-2 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
            {ports.map((p) => (
              <li key={p.id}>
                <PortLine port={p} ports={ports} />
              </li>
            ))}
            <li className="text-xs text-slate-600 dark:text-slate-400">
              {t.network.oobSubnetHint}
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
  const { subnet, addresses } = useProject((s) => s.config.network.oob);
  const set = useProject((s) => s.setBmcAddress);
  const node = /^bmc-(\d+)$/.exec(port.id)?.[1];
  const parse = (text: string): ParseResult<string> => {
    const ip = parseIp(text);
    if (!ip.ok) return ip;
    const { network, size } = parseCidr(subnet);
    const id = containsIp(subnet, ip.value) ? ipToInt(ip.value) - network : 0;
    if (id < 1 || id > size - 2)
      return { ok: false, error: x.serverRange(hostIp(subnet, 1) ?? '', hostIp(subnet, size - 2) ?? '') }; // prettier-ignore
    // The devices beside the servers make room; two servers cannot have the same.
    const other = ports.find(
      (p) => p.id !== port.id && /^bmc-\d+$/.test(p.id) && p.address === ip.value,
    );
    return other ? { ok: false, error: x.inUse(other.device) } : ip;
  };
  return (
    <AddressLine
      name={
        <>
          {port.device}{' '}
          <span className="text-xs text-slate-600 dark:text-slate-400">({port.port})</span>
        </>
      }
      network={null}
      address={
        node ? (
          <ValidatedInput
            value={port.address ?? ''}
            parse={parse}
            onCommit={(ip) => set(Number(node), ip)}
            ariaLabel={t.ipPlan.addressAria(`${port.device} (${port.port})`)}
            mono
          />
        ) : (
          <span className="font-mono text-sm">{port.address ?? x.open}</span>
        )
      }
      action={
        node &&
        addresses?.[node] && (
          <Button
            variant="ghost"
            className="px-1.5!"
            icon={<RotateCcw className="h-4 w-4" aria-hidden />}
            aria-label={x.likeAria(port.device)}
            title={x.like}
            onClick={() => set(Number(node), null)}
          />
        )
      }
    />
  );
}
