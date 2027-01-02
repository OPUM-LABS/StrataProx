// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isWithoutCable } from '../../model/noCable.ts';
import { TriangleAlert } from 'lucide-react';
import { portCable, serversApart } from '../../engine/cables.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import { pairMode, type PortCard } from '../../engine/portPlan.ts';
import { withPortTo } from '../../engine/serverPorts.ts';
import { withCablesTo } from '../../engine/serverCabling.ts';
import { switchesOf } from '../../engine/switchFailure.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import type { CableChoice, PortLink, ProjectConfig } from '../../model/schema.ts';
import { withThirdLikeOthers } from '../../model/switchEdit.ts';
import { allSwitches, bondSwitches, canLacp, fitsMaintenance, lacpAcross, networkSwitches, onlyForMaintenance, pairFrom, THIRD_SWITCH } from '../../model/switches.ts'; // prettier-ignore
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { CableField } from './CableField.tsx';

/** The switches as StrataProx arranges them. */
const AUTO = 'auto';
const ROUTER = 'router';
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** How the ports of a link work together, the switches they go to, and their cables. */
export function PortSettings({
  card,
  config,
  node,
  plan,
  cabling,
  setLayout,
  setCables,
  nodes,
}: {
  card: PortCard;
  config: ProjectConfig;
  node: number;
  plan: NetworkPlan;
  cabling: Record<string, number[]>;
  setLayout: (layout: PortLink[] | undefined) => void;
  /** So many have these ports, each with a cable of its own. */
  nodes: readonly number[];
  setCables: (refs: readonly string[], patch: CableChoice) => void;
}) {
  const t = useT();
  const s = t.wizard.portLayout;
  const servers = nodes.length;
  const { link, ports } = card;
  const change = useProject((x) => x.changeSwitches);
  // The way to the other room is entered once, for all cables: here it is the one within a room.
  const metres = serversApart(config) ? config.rooms.distanceM : undefined;
  const fieldCable = {
    ...portCable(config, ports[0]!.ref, ports[0]!.speed),
    ...(metres && {
      lengthM: portCable(config, ports[0]!.ref, ports[0]!.speed, undefined, false).lengthM,
    }),
  };
  const cable = (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">{s.lanes.cableLength}</p>
      <CableField
        lengthOnly
        name={link?.name ?? s.meshTitle}
        cable={fieldCable}
        speeds={ports.map((p) => p.speed)}
        onChange={(patch) => setCables(ports.map((p) => p.ref), patch)} // prettier-ignore
      />
      {metres && <p className={muted}>{s.lanes.betweenRooms(metres)}</p>}
    </div>
  );
  if (!link)
    return (
      <>
        <p className={muted}>{s.meshCables(plan.derived.nodeCount - 1)}</p>
        {cable}
      </>
    );
  const speeds = [...new Set(ports.map((p) => t.common.num(NIC_SPEED_LABEL[p.speed])))];
  const both = link.bondMode === '802.3ad';
  const reached = switchesOf(cabling, link.name);
  const letters = (list: readonly number[]) => list.map((i) => switchWord(config, i)).join(' + ');
  const there = allSwitches(config);
  const inUse = !link.purposes.includes('unused');
  const only = ports.length === 1;
  /** The third switch is for remote maintenance so far: a bond or a fast port makes it one like the others. */
  const more = networkSwitches(config);
  const ways: number[][] = [
    ...(only
      ? []
      : more
          .map((i) => pairFrom(config, i).toSorted((a, b) => a - b))
          .filter((w, i, all) => new Set(w).size > 1 && all.findIndex((x) => x.join() === w.join()) === i)), // prettier-ignore
    ...there.map((i) => [i]),
  ];
  const lacp = lacpAcross(config, inUse ? bondSwitches(config, ports, node) : [0]) || (more.length > 1 && !inUse && canLacp(config, 0)); // prettier-ignore
  /** Its cables go elsewhere than those of the others: a choice here is for this server only. */
  const own = config.network.nodeSwitches?.[String(node)];
  const apart = ports.some((p) => own?.[p.ref]);
  const goTo = (way: readonly number[] | null) =>
    change((c) => {
      const own = c.network.nodePorts?.[String(node)] !== undefined;
      if (apart || own) return withCablesTo(c, own ? nodes : [node], ports, way);
      const like =
        way?.includes(THIRD_SWITCH) &&
        onlyForMaintenance(c) &&
        !(only && fitsMaintenance(c, ports[0]!.speed))
          ? withThirdLikeOthers(c)
          : c;
      return withCablesTo(like, null, ports, way);
    }, true);
  const now = reached.toSorted((a, b) => a - b).join();
  /** Only a bridge beside the main one can hang on the internet line, and nothing of the servers. */
  const further = only && link.purposes.includes('bridge');
  const mine = [
    ...plan.assignments.filter((a) => a.link === link.name && a.role !== 'vm' && !a.sharesAddressWith).map((a) => t.common.labels.trafficRole[a.role]), // prettier-ignore
    ...plan.nets.filter((n) => n.link === link.name).map((n) => n.name || `VLAN ${n.vlan}`),
  ];
  const out = ports.filter((p) => isWithoutCable(config, node, p.ref)).map((p) => p.name);
  const byHand = apart || ports.some((p) => config.network.portSwitch?.[p.ref]);
  return (
    <>
      {inUse && (there.length > 1 || further) && (
        <Field label={s.lanes.goesTo}>
          {(id) => (
            <>
              <select
                id={id}
                value={link.to ?? (ways.some((w) => w.join() === now) ? now : '')}
                className={inputClass}
                onChange={(e) => {
                  const to = e.target.value;
                  if (to === ROUTER) return setLayout(withPortTo(config, card.ref, ROUTER));
                  if (link.to) setLayout(withPortTo(config, card.ref, null));
                  goTo(to === AUTO ? null : to.split(',').map(Number));
                }}
              >
                {!link.to && !ways.some((w) => w.join() === now) && (
                  <option value="" disabled>
                    {s.switchTo(letters(reached), reached.length)}
                  </option>
                )}
                {ways.map((way) => (
                  <option key={way.join()} value={way.join()}>
                    {s.switchTo(letters(way), way.length)}
                    {way.length === 1 && !only ? ` (${s.oneSwitch})` : ''}
                  </option>
                ))}
                {further && (
                  <option value={ROUTER} disabled={mine.length > 0}>
                    {mine.length > 0 ? s.lanes.routerNot(mine.join(', ')) : s.lanes.router}
                  </option>
                )}
                {byHand && (
                  <option value={AUTO}>{apart ? s.switchLikeOthers : s.switchAuto}</option>
                )}
              </select>
              {link.to && <p className={`mt-1 ${muted}`}>{s.lanes.routerText(servers)}</p>}
              {out.length > 0 && (
                <p className={`mt-1 ${muted}`}>{s.lanes.without(out.join(', '))}</p>
              )}
            </>
          )}
        </Field>
      )}
      {ports.length > 1 && (
        <Field label={s.lanes.how}>
          {(id) => (
            <select
              id={id}
              value={both ? '802.3ad' : 'active-backup'}
              className={inputClass}
              onChange={(e) =>
                setLayout(pairMode(config, card.ref, e.target.value as '802.3ad' | 'active-backup'))
              }
            >
              <option value="802.3ad">
                {`${s.together} (LACP)${lacp ? '' : `, ${s.switchNoLacp}`}`}
              </option>
              <option value="active-backup">{`${s.spare} (active-backup)`}</option>
            </select>
          )}
        </Field>
      )}
      {inUse && cable}
      {speeds.length > 1 && (
        <p className="flex items-start gap-1 text-xs text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          {s.mixed(speeds.join(' + '))}
        </p>
      )}
    </>
  );
}
