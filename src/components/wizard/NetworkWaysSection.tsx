// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, TriangleAlert, X } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import { networkWays, withNetworkWay, type NetworkWay } from '../../engine/networkWays.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { NicSpeed } from '../../model/schema.ts';
import { networkSwitches, switchId } from '../../model/switches.ts';
import { plannedSwitchJack } from '../../model/jacks.ts';
import { plugName } from '../../engine/plugs.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Picture } from '../ui/Picture.tsx';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
const TONE = {
  yes: { icon: Check, className: 'text-emerald-700 dark:text-emerald-400' },
  warn: { icon: TriangleAlert, className: 'text-amber-800 dark:text-amber-300' },
  no: { icon: X, className: 'text-red-700 dark:text-red-400' },
} as const;
const BADGE = 'rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase';

/** “Which way do you want it?”: whole ways to cable the servers, each with what speaks against it. */
export function NetworkWaysSection() {
  const t = useT().netStart.ways;
  const live = useProject((s) => s.config);
  // Typing goes first; each way is planned and checked anew.
  const config = useDeferredValue(live);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const moves = useProject((s) => s.moves);
  const change = useProject((s) => s.changeHardware);
  const locale = useLocale();
  const ways = useMemo(
    () => networkWays(config, { riskAcceptances, servers, guests, moves }, locale),
    [config, riskAcceptances, servers, guests, moves, locale],
  );
  const now = ways.find((w) => w.now);
  const byHand = !now;
  const several = ways.length > 1;
  return (
    <FormSection
      id="network-way"
      title={several || byHand ? t.title : t.only}
      {...(several && { question: t.question })}
    >
      <div data-field="network.way" className="@container flex flex-col gap-3">
        <ul className="grid gap-3 @min-[22rem]:grid-cols-2 @min-[38rem]:grid-cols-3">
          {ways.map((w, i) => (
            <li key={w.id} className="flex">
              <Way
                way={w}
                suggested={several && i === 0 && w.tone !== 'no' && (w.now || !now || (w.tone === 'yes' && now.tone !== 'yes') || now.tone === 'no')} // prettier-ignore
                servers={config.cluster.nodeCount}
                switches={networkSwitches(config).length}
                onChoose={() => change((c) => withNetworkWay(c, w.id) ?? c)}
              />
            </li>
          ))}
        </ul>
        {byHand && <p className={muted}>{t.byHand}</p>}
        {config.network.nodePorts && config.cluster.nodeCount > 1 && (
          <p className={muted}>{t.noFew}</p>
        )}
      </div>
    </FormSection>
  );
}

function Way({
  way: w,
  suggested,
  servers,
  switches,
  onChoose,
}: {
  way: NetworkWay;
  suggested: boolean;
  servers: number;
  switches: number;
  onChoose: () => void;
}) {
  const T = useT();
  const t = T.netStart.ways;
  const label = (s: NicSpeed) => T.common.num(NIC_SPEED_LABEL[s]);
  const { icon: Icon, className } = TONE[w.tone];
  const text =
    w.id === 'direct'
      ? t.directText(servers - 1)
      : w.apart === null
        ? t.plain
        : w.apart
          ? t.apart
          : t.together;
  const says =
    w.mixed.length > 0
      ? [t.mixed(w.mixed.join(', '))]
      : w.missing.length > 0
        ? w.missing.map((m) => w.slots && m.speed !== '10G' ? t.missingSlots(m.count, label(m.speed), label(w.slots)) : t.missing(m.count, label(m.speed))) // prettier-ignore
        : [
            ...(w.tone === 'yes' ? [w.ports.of === null ? t.works : t.fits] : []),
            ...(w.asOne ? [t.fitsAsOne] : []),
            ...(w.modules > 0 ? [t.modules(w.modules)] : []),
            ...w.full.map((name) => t.full(switches === 1 ? t.theSwitch : name)),
          ];
  /** With its socket, as it is bought. */
  const kind = (s: NicSpeed) => (s === '10G' ? `${label(s)} ${plugName(jack, s)}` : label(s));
  const { used, of, speed } = w.ports;
  const config = useProject((s) => s.config);
  const jack = plannedSwitchJack(config, switchId(networkSwitches(config)[0] ?? 0));
  const others = w.others.map((o) => t.portsOf(o.count, o.name || t.between));
  const servers10 = used - w.others.reduce((n, o) => n + o.count, 0);
  const lines = [
    used > 0 &&
      !w.slots &&
      (of === null || w.missing.length > 0
        ? t.needs(w.needs.map((n) => `${n.count} × ${kind(n.speed)}`).join(' + '), switches)
        : `${t.ports(used, of, label(speed))}${others.length > 0 ? ` (${[t.portsServers(servers10), ...others].join(', ')})` : ''}`),
    of === null && w.better && t.better(w.better.count, label(w.better.speed), w.better.names.join(', ')), // prettier-ignore
    w.vms && t.vms(`${w.vms.count} × ${label(w.vms.speed)}`),
    ...w.unlike.map((x) => t.unlike(x.hosts.join(', '), [x.apart === null ? '' : x.apart ? t.apart : t.together, x.vms ? t.vms(`${x.vms.count} × ${label(x.vms.speed)}`) : ''].filter(Boolean).join(' '))), // prettier-ignore
    w.between && t.betweenSlow(`${w.between.count} × ${label(w.between.speed)}`),
    w.slower && t.slower(label(w.slower.speed), w.slower.names.join(', ')),
  ].filter((x): x is string => typeof x === 'string');
  return (
    <button
      type="button"
      aria-pressed={w.now}
      onClick={w.now ? undefined : onChoose}
      className={`flex w-full gap-3 rounded-sm border p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 sm:flex-col ${
        w.now
          ? 'border-accent-500 bg-accent-500/10 inset-ring inset-ring-accent-500'
          : 'cursor-pointer border-slate-300 hover:border-accent-500 dark:border-slate-700'
      }`}
    >
      <Picture of={servers === 2 ? `cabling-${w.id}-2` : `cabling-${w.id}`} />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
          {t.names[w.id]}
          {w.now && (
            <span className={`${BADGE} bg-accent-500/20 text-accent-800 dark:text-accent-300`}>
              {t.chosen}
            </span>
          )}
          {suggested && (
            <span className={`${BADGE} bg-emerald-500/15 text-emerald-800 dark:text-emerald-300`}>
              {t.suggested}
            </span>
          )}
        </span>
        <span className={muted}>{text}</span>
        <span className={`mt-1 flex flex-col gap-0.5 text-[13px] font-medium ${className}`}>
          {[...says, ...[...w.stuck, ...w.against].slice(0, 2).map((f) => f.title)].map((x) => (
            <span key={x} className="flex items-start gap-1.5">
              <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {x}
            </span>
          ))}
        </span>
        {lines.map((x) => (
          <span key={x} className={muted}>
            {x}
          </span>
        ))}
      </span>
    </button>
  );
}
