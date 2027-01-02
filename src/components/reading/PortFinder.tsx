// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withSwitchesHeard } from '../../engine/switchesHeard.ts';
import { stable } from '../../lib/mergeProjects.ts';
import { ArrowRight, Check, Lightbulb, Power } from 'lucide-react';
import { useMemo, useState } from 'react';
import { placeOf } from '../../engine/bareServers.ts';
import { planForNode } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { blinkPort, letGo, stayOn } from '../../lib/serviceApi.ts';
import type { LiveMachine, LivePort } from '../../lib/serviceTypes.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { namedNics } from '../../model/nicNames.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { ServerPick } from '../ui/ServerPick.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { portUsage } from '../wizard/portUsage.ts';
import { Socket } from './Socket.tsx';
import { useLivePorts } from './useLivePorts.ts';
import { useReadingState } from './useReadingState.ts';

/** So long a port that changed is the one somebody is just looking for. */
const JUST_NOW = 20;
/** Moved from one port to another in one go: the port it went into is the one that counts. */
const ONE_GO = 4;
/** The port that changed last, while that is news. */
function latestOf({ ports, silent }: LiveMachine): LivePort | undefined {
  if (silent > SILENT) return undefined;
  const now = ports
    .filter((p) => p.ago !== null && p.ago <= JUST_NOW)
    .sort((a, b) => a.ago! - b.ago!);
  return now.find((p) => p.up && p.ago! - now[0]!.ago! <= ONE_GO) ?? now[0];
}
/** So many seconds without a word: what it told last is no longer how it is. */
const SILENT = 6;
/** After that many somebody has to look at the server. */
const LOST = 30;
/** eno2 before eno10. */
const natural = new Intl.Collator('en', { numeric: true });
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/**
 * Which port is which: a server that was started from the ISO of StrataProx stays on and tells what
 * happens at its ports. Whoever plugs in a cable or lets a port blink says here which one of the
 * design it is.
 */
export function PortFinder() {
  const t = useT().portFinder;
  const { activeId } = useLibraryIndex();
  const link = useReadingState(activeId);
  const { state } = link;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const live = useLivePorts(state?.stay === true || (state?.live.length ?? 0) > 0);
  const [chosen, setChosen] = useState('');
  if (!state) return null;
  const nodes = allNodes(config);
  /** Those that are in the design; the others have to be taken over first. */
  const placed = live.flatMap((m) => {
    const read = state.machines.find((x) => x.id === m.id);
    const node = read && placeOf(servers, read.facts, nodes.length);
    return node ? [{ machine: m, node, host: nodes[node - 1]!.hostname }] : [];
  });
  placed.sort((a, b) => a.node - b.node);
  const shown = placed.find((x) => x.machine.id === chosen) ?? placed[0];
  return (
    <div className="flex flex-col gap-3">
      {link.error && <Banner tone="error" title={link.error} onDismiss={link.dismiss} />}
      {state.since === null ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-72 text-sm">{t.notBegun}</p>
          <Button
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => goToField('servers', 'cluster.nodeCount')}
          >
            {t.toReading}
          </Button>
        </div>
      ) : (
        <StayOn state={state} act={link.act} />
      )}
      {state.stay && live.length === 0 && (
        <p role="status" className="text-sm font-medium">
          {t.waiting}
        </p>
      )}
      {live.length > placed.length && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span>{t.notTaken(live.length - placed.length)}</span>
          <Button
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => goToField('servers', 'cluster.nodeCount')}
          >
            {t.toServers}
          </Button>
        </div>
      )}
      {placed.length > 1 && (
        <ServerPick
          label={t.server}
          choices={placed.map((x, i) => ({
            key: i,
            label: x !== shown && latestOf(x.machine) ? `${x.host} · ${t.here}` : x.host,
          }))}
          value={placed.indexOf(shown!)}
          onChange={(i) => setChosen(placed[i]!.machine.id)}
        />
      )}
      {shown && (
        <Ports
          key={shown.machine.id}
          machine={shown.machine}
          node={shown.node}
          host={shown.host}
          installs={state.installs}
          act={link.act}
        />
      )}
    </div>
  );
}

/** Whether servers stay on once they were read; the same choice stands where they are read. */
export function StayOn({
  state,
  act,
}: {
  state: { stay: boolean; oldIso?: true };
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().portFinder;
  return (
    <>
      <Toggle
        label={t.stay}
        description={t.stayText}
        checked={state.stay}
        onChange={(on) => void act(() => stayOn(on))}
      />
      {state.stay && state.oldIso && (
        <Banner tone="warning" title={t.oldIso}>
          <p>{t.oldIsoText}</p>
        </Banner>
      )}
    </>
  );
}

function Ports({
  machine: m,
  node,
  host,
  installs,
  act,
}: {
  machine: LiveMachine;
  node: number;
  host: string;
  installs: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const T = useT();
  const t = T.portFinder;
  const config = useProject((s) => s.config);
  const namePort = useProject((s) => s.namePort);
  const base = useNetworkPlan();
  const plan = useMemo(() => planForNode(config, node, base), [config, node, base]);
  const nics = useMemo(() => namedNics(config, node), [config, node]);
  const away = m.silent > SILENT;
  // Not by itself: while somebody looks for ports, one loose cable goes through all of them.
  const hear = useProject((s) => s.hearSwitches);
  const said = useProject((s) => s.servers[String(node)]?.live.neighbours);
  const heard = m.ports.flatMap((p) =>
    p.up && p.neighbour?.name
      ? [{ nic: p.name, name: p.neighbour.name, port: p.neighbour.port }]
      : [],
  );
  const servers = useProject((s) => s.servers);
  // What taking over would make of the design: nothing left to do only when that is the same.
  const taken = withSwitchesHeard(config, servers, node, heard);
  const kept = stable(heard) === stable(said ?? []) && stable(taken.config) === stable(config);
  /** Planned with a cable, and nothing is plugged in. */
  const silent = m.ports.filter((p) => !p.up && plan.links.some((l) => !l.purposes.includes('unused') && l.members.some((x) => x.name === p.name))).map((p) => p.name); // prettier-ignore
  // The last one that changed: the one somebody has in the hand.
  const latest = latestOf(m);
  const at = (n: { group: number; position: number }) => `${n.group}.${n.position}`;
  const speed = (p: LivePort) => {
    const known = nics.find((n) => n.name === p.name)?.speed;
    return known ? T.common.num(NIC_SPEED_LABEL[known]) : '';
  };
  return (
    <section
      aria-label={host}
      className="flex flex-col gap-3 rounded-sm border border-slate-300 p-3 dark:border-slate-700"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h5 className="text-sm font-semibold">
          <span translate="no" className="font-mono">
            {host}
          </span>{' '}
          <span className="font-normal">{away ? t.away(m.silent) : t.tells}</span>
        </h5>
        <Button
          className="ml-auto"
          icon={<Power className="h-4 w-4" aria-hidden />}
          disabled={m.leaving || away}
          onClick={() => void act(() => letGo(m.id))}
        >
          {m.leaving ? t.leaving : installs ? t.goOn : t.off}
        </Button>
      </div>
      <p className="text-sm">{m.silent > LOST ? t.lost : t.how}</p>
      <p className={muted}>{t.socketHint}</p>
      {/* It stands in its place all the time, so the list below never jumps under the finger. */}
      <p role="status" className="min-h-5 text-sm font-medium">
        {latest ? (latest.up ? t.pluggedIn : t.pulled)(latest.name) : ''}
      </p>
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {m.ports
          .toSorted((a, b) => natural.compare(a.name, b.name))
          .map((p) => {
            const mine = nics.find((n) => n.name === p.name);
            const like = mine ? nics.filter((n) => n.speed === mine.speed) : [];
            const now = p === latest;
            return (
              <li
                key={p.name}
                className={`grid items-center gap-x-4 gap-y-1.5 border-l-4 px-2 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto_auto] ${
                  now ? 'border-l-accent-500 bg-accent-500/10' : 'border-l-transparent'
                }`}
              >
                <div className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className={`h-2.5 w-2.5 shrink-0 rounded-full border ${p.up && !away ? 'border-emerald-600 bg-emerald-500' : 'border-slate-500'}`}
                    />
                    <span translate="no" className="font-mono font-medium">
                      {p.name}
                    </span>
                    <span className={muted}>{speed(p)}</span>
                  </span>
                  <span className={`block ${muted}`}>
                    {[
                      away ? t.lastKnown(p.up ? t.up : t.down) : p.up ? t.up : t.down,
                      p.neighbour && t.neighbour(p.neighbour.name, p.neighbour.port),
                      p.name === m.via && !away && t.via,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                {mine ? (
                  <select
                    aria-label={t.isAria(p.name)}
                    value={at(mine)}
                    onChange={(e) => {
                      const to = like.find((n) => at(n) === e.target.value);
                      if (to) namePort(node, to.group, to.position, p.name);
                    }}
                    className={inputClass}
                  >
                    {like.map((n) => (
                      <option key={at(n)} value={at(n)}>
                        {t.port(n.slot, portUsage(plan, n.name, T))}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className={muted}>{t.unknown}</span>
                )}
                <Socket node={node} port={p.name} />
                <div className="flex flex-col items-start gap-0.5">
                  <Button
                    icon={
                      <Lightbulb
                        className={`h-4 w-4 ${m.blinking === p.name ? 'animate-pulse text-amber-500' : ''}`}
                        aria-hidden
                      />
                    }
                    // One at a time: whoever looks at the back must see the right light.
                    disabled={away || m.leaving || m.blinking !== null}
                    onClick={() => void act(() => blinkPort(m.id, p.name))}
                  >
                    {m.blinking === p.name ? t.blinking : t.blink}
                    <span className="sr-only">: {p.name}</span>
                  </Button>
                  {m.cannotBlink.includes(p.name) && <span className={muted}>{t.cannotBlink}</span>}
                </div>
              </li>
            );
          })}
      </ul>
      {heard.length > 0 && !away && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="min-w-0 flex-1 basis-72">
            {kept ? (taken.open.length > 0 ? '' : t.switchesKept) : t.switchesAsk}
            {kept && taken.open.length > 0 && (
              <span className="font-medium text-amber-800 dark:text-amber-300">
                {t.switchesOpen(taken.open.map((x) => `${x.nic}: ${t.neighbour(x.name, x.port)}`))}
              </span>
            )}
            {silent.length > 0 && <span className="block">{t.switchesSilent(silent)}</span>}
          </span>
          {!kept && (
            <Button
              icon={<Check className="h-4 w-4" aria-hidden />}
              onClick={() => hear(node, heard)}
            >
              {t.switchesTake(heard.length)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
