// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowLeftRight, ArrowRight, ChevronDown, Plus, Trash2, TriangleAlert, X } from 'lucide-react'; // prettier-ignore
import { useMemo, useState, type ReactNode } from 'react';
import { removable, removalBlocker } from '../../engine/changePlan.ts';
import { allNodes, roleIp } from '../../engine/networkRenderer.ts';
import { identity } from '../../engine/serverImport.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { goToElement, goToField } from '../../lib/focusField.ts';
import { forgetRead } from '../../lib/serviceApi.ts';
import { toHash } from '../../lib/hashNav.ts';
import { isInUse } from '../../lib/inUse.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  allInstalled,
  isInstalled,
  readOverSsh,
  readsServers,
  serverState,
} from '../../lib/serverState.ts';
import { readsBare } from '../../lib/service.ts';
import { nodeCompute, roomName, twoRoomsInUse } from '../../model/derive.ts';
import { differs } from '../../model/hardware.ts';
import { patternName } from '../../model/naming.ts';
import { withDeviceRoom, withOneRoom } from '../../model/roomEdit.ts';
import { splitRooms } from '../../model/rooms.ts';
import { ClusterSchema, HostLabelSchema, MAX_NODES } from '../../model/schema.ts';
import { serverParts } from '../../model/serverEdit.ts';
import { followsCount } from '../../model/suggested.ts';
import { useLoadedReads } from '../../store/loadedReads.ts';
import { useAccess } from '../../store/access.ts';
import { useOtherClusters } from '../customers/useFitClusters.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Explained } from '../ui/Explained.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { OutcomeTags } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { BareServers } from '../reading/BareServers.tsx';
import { RaidMark } from '../reading/RaidMark.tsx';
import { NetworkQuestion } from '../reading/NetworkQuestion.tsx';
import { ReadMachine } from '../reading/ReadMachine.tsx';
import { ReadyToTake } from '../reading/ReadyToTake.tsx';
import { useReadingState } from '../reading/useReadingState.ts';
import { useReadPlaces, type PlacedMachine } from '../reading/useReadPlaces.ts';
import { EditableName } from './EditableName.tsx';
import { CollectorPanel } from './InventoryDialog.tsx';
import { RemoveServers } from './RemoveServers.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseClusterName = zodParser(ClusterSchema.shape.clusterName);
const parseHost = zodParser(HostLabelSchema);
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
/** From this many on, those nobody has set anything for stand on one line. */
const LISTED = 8;

/** Every server of the design by its name, and how many there are. */
export function ServersSection() {
  const config = useProject((s) => s.config);
  const reads = useProject((s) => s.servers);
  const update = useProject((s) => s.updateCluster);
  const changeRooms = useProject((s) => s.changeRooms);
  const removeServers = useProject((s) => s.removeServers);
  const inUse = useProject(isInUse);
  const changing = useProject((s) => !!s.change || !!s.preparing);
  /** So many are there today. */
  const running = useProject((s) => {
    const c = s.change?.before.cluster;
    return !c ? 0 : c.deployment === 'cluster' ? c.nodeCount : 1;
  });
  const reading = readsServers(config, readOverSsh(reads));
  // Without Proxmox VE there is no SSH: they start from the ISO of StrataProx and tell themselves.
  const bare =
    readsBare && !inUse && serverState(config) === 'bare' && !allInstalled(config, reads);
  // Read from the panel, also when nobody said that they are there.
  const { activeId } = useLibraryIndex();
  const waiting = useLoadedReads(activeId).length > 0;
  const link = useReadingState(bare ? activeId : null);
  const places = useReadPlaces(link.state?.machines ?? []);
  /** A machine that is in the design already, looked at again to say which one it is. */
  const [again, setAgain] = useState<string | null>(null);
  const [going, setGoing] = useState<{ count: number; only?: number; to?: number } | null>(null);
  const [each, setEach] = useState(false);
  const { outcomes } = useOutcomes();
  const t = useT();
  const l = t.serverList;
  const c = t.wizard.cluster;
  const { cluster } = config;
  const isCluster = cluster.deployment === 'cluster';
  const access = useAccess();
  const nodes = useMemo(() => allNodes(config), [config]);
  const count = nodes.length;
  const setCount = (n: number) =>
    update(n === 1 ? { deployment: 'standalone' } : { deployment: 'cluster', nodeCount: n });
  const isSet = (node: number) =>
    serverParts(config, node).length > 0 || reads[String(node)] !== undefined;

  /** What reported stands in the row of the server it becomes, until it is in the design. */
  const machineOf = (node: number) => places.placed.find((x) => x.node === node);
  const shown = (x: PlacedMachine) => x.state !== 'taken' || again === x.machine.id;
  const reported = (x: PlacedMachine) => (
    <ReadMachine
      placed={x}
      names={places.names}
      onPlace={(node) => places.choose(x.machine.id, node)}
      onForget={() => void link.act(() => forgetRead(x.machine.id))}
    />
  );
  const beyond = places.placed.filter((x) => x.node === 0 || x.node > count);

  // Another cluster of the customer has a server of that name already.
  const { others } = useOtherClusters(access.projects[activeId]?.customer ?? '', activeId);
  const taken = useMemo(
    () =>
      nodes.flatMap((n) => {
        const other = others.find((o) =>
          allNodes(o.config).some((x) => x.hostname.toLowerCase() === n.hostname.toLowerCase()),
        );
        return other ? [{ host: n.hostname, in: other.name }] : [];
      }),
    [nodes, others],
  );

  const plain = nodes.filter((n) => !isSet(n.index) && !machineOf(n.index));
  const together = !each && count > LISTED && plain.length > 2 ? plain : [];

  /** In an open change: one that runs today is asked about, one that only comes with it is not. */
  const leaveChange = (n: number) =>
    n < running ? setGoing({ count: count - n, only: n + 1, to: n }) : setCount(n);
  const fewer = (n: number) => {
    // In an open change, the last ones leave as before: its plan names every step.
    if (changing) return leaveChange(n);
    // One after the other, and with the same answer as the bin of the last one gives.
    if (inUse) return remove(count);
    const last = nodes.slice(n - count);
    if (nodes.some((x) => isSet(x.index))) setGoing({ count: count - n });
    else removeServers(last.map((x) => x.index));
  };
  /** Why this one cannot be taken away here, or null. */
  const stays = (node: number): string | null =>
    count === 1 ? l.stays.only : changing ? (node === count ? null : l.stays.changing) : null;
  const remove = (node: number) => {
    if (changing) return leaveChange(count - 1);
    if (inUse) {
      // The page of the changes says why it cannot go.
      if (!removable(config).includes(node) || removalBlocker(config, node))
        return goToElement(toHash({ view: 'change', remove: node }), [
          '[data-section="change-quick"]',
        ]);
      return setGoing({ count: 1, only: node });
    }
    if (isSet(node)) return setGoing({ count: 1, only: node });
    removeServers([node]);
  };

  return (
    <FormSection
      id="servers"
      field="cluster.deployment"
      title={t.wizard.guide.titles.servers}
      terms={['quorum']}
    >
      <div className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          {isCluster ? (
            <span data-field="cluster.clusterName">
              <EditableName
                name={cluster.clusterName}
                value={cluster.clusterName}
                parse={parseClusterName}
                onCommit={(clusterName) => update({ clusterName })}
                label={l.clusterName}
                note={c.clusterNameHint}
                className="text-base font-semibold"
              />
            </span>
          ) : (
            <span className="text-sm font-semibold">{l.single}</span>
          )}
          <OutcomeTags items={outcomes.servers} />
        </div>
        {isCluster && !inUse && (
          <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
            <Segmented
              label={c.sites.howMany}
              hint={c.sites.howManyHint}
              value={twoRoomsInUse(config) || config.rooms.both ? 'two' : 'one'}
              onChange={(rooms) =>
                changeRooms((x) =>
                  rooms === 'one'
                    ? withOneRoom(x)
                    : { ...x, rooms: { ...x.rooms, ...splitRooms(x), both: true } },
                )
              }
              options={(['one', 'two'] as const).map((value) => ({
                value,
                label: c.sites.howManyOf[value],
              }))}
            />
          </div>
        )}
        {bare && (
          <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
            <BareServers project={activeId} link={link} open={places.open} />
          </div>
        )}
        {(reading || waiting) && (
          <div
            data-field="inventory"
            className="border-t border-slate-200 px-4 py-3 dark:border-slate-800"
          >
            <CollectorPanel listed={false} />
          </div>
        )}
        <ReadyToTake
          places={places}
          planned={count}
          onTake={() => {
            places.take();
            setAgain(null);
          }}
        />
        {bare && places.open.length === 0 && (
          <NetworkQuestion key={activeId} project={activeId} placed={places.placed} />
        )}
        <ul className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {nodes
            .filter((n) => !together.includes(n))
            .map((n) => {
              const machine = machineOf(n.index);
              return (
                <ServerRow
                  key={n.index}
                  node={n.index}
                  later={bare && !isInstalled(reads[String(n.index)])}
                  {...(machine && shown(machine) && { reported: reported(machine) })}
                  {...(machine?.state === 'taken' && {
                    onWhich: () =>
                      setAgain(again === machine.machine.id ? null : machine.machine.id),
                  })}
                  // With none read, the line above says it for all.
                  reading={(reading || bare) && Object.keys(reads).length > 0}
                  stays={stays(n.index)}
                  onRemove={() => remove(n.index)}
                />
              );
            })}
          {beyond.map((x) => (
            <li key={x.machine.id} className="flex flex-col gap-2 px-4 py-2.5 text-sm">
              {x.node > 0 && (
                <span className="font-mono text-[13px]">{t.bare.machines.added(x.node)}</span>
              )}
              {reported(x)}
            </li>
          ))}
          {together.length > 0 && (
            <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 basis-60">
                <span className="font-semibold">{t.storage.disks.same(together.length)}</span>{' '}
                <span translate="no" className="font-mono wrap-anywhere">
                  {together.map((n) => n.hostname).join(', ')}
                </span>
              </span>
              <Button
                icon={<ChevronDown className="h-4 w-4" aria-hidden />}
                onClick={() => setEach(true)}
              >
                {l.showEach}
              </Button>
            </li>
          )}
        </ul>
        <div className="flex flex-col gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              icon={<Plus className="h-4 w-4" aria-hidden />}
              disabled={count >= MAX_NODES}
              onClick={() => setCount(count + 1)}
            >
              {l.add}
            </Button>
            <span
              data-field="cluster.nodeCount"
              className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"
            >
              {c.nodeCount}
              <NumberStepper
                value={count}
                min={1}
                max={MAX_NODES}
                onChange={(n) => (n < count ? fewer(n) : setCount(n))}
                ariaLabel={c.nodeCount}
              />
            </span>
          </div>
          {taken.length > 0 && (
            <p className="flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {l.nameTaken(taken.map((x) => `${x.host} (${x.in})`).join(', '))}
            </p>
          )}
          {followsCount(config) && (
            <p className="text-sm">
              {c.suggested[!isCluster ? 'one' : count === 2 ? 'two' : 'more']} {c.suggested.follows}
            </p>
          )}
          {count > 16 && (
            <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
              {c.nodeCountHintLarge}
            </p>
          )}
        </div>
      </div>
      {going && (
        <RemoveServers
          count={going.count}
          {...(going.only === undefined ? {} : { only: going.only })}
          running={inUse}
          {...(going.to === undefined ? {} : { onLeave: () => setCount(going.to!) })}
          onClose={() => setGoing(null)}
        />
      )}
    </FormSection>
  );
}

/** One server: its name, address, room and hardware, and whether it was read. */
function ServerRow({
  node,
  later,
  reading,
  stays,
  onRemove,
  reported,
  onWhich,
}: {
  node: number;
  /** Nothing is installed on it yet: its address is one of the plan. */
  later: boolean;
  /** The machine that reported and becomes this one. */
  reported?: ReactNode;
  /** It was read from the stick: shows which machine it is, to choose another server for it. */
  onWhich?: () => void;
  /** The servers are there, so whether it was read says something. */
  reading: boolean;
  /** Why it cannot be taken away. */
  stays: string | null;
  onRemove: () => void;
}) {
  const config = useProject((s) => s.config);
  const facts = useProject((s) => s.servers[String(node)]);
  const setName = useProject((s) => s.setDeviceName);
  const forget = useProject((s) => s.forgetServer);
  const change = useProject((s) => s.changeRooms);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const dates = useDateLocale();
  const t = useT();
  const l = t.serverList;
  const info = allNodes(config)[node - 1]!;
  const { hostname } = info;
  const pattern = patternName(config, node);
  const hw = nodeCompute(config, node);
  const at = facts && Date.parse(facts.collectedAt) ? new Date(facts.collectedAt) : null;
  return (
    <li className="flex flex-col gap-2 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <span
          className={`grid min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-1 text-sm ${later ? 'sm:grid-cols-[minmax(7rem,1fr)_11rem] lg:grid-cols-[minmax(7rem,1fr)_11rem_minmax(0,1.6fr)]' : 'sm:grid-cols-[minmax(7rem,1fr)_7.5rem] lg:grid-cols-[minmax(7rem,1fr)_7.5rem_minmax(0,1.6fr)]'}`}
        >
          <EditableName
            name={hostname}
            value={hostname === pattern ? '' : hostname}
            placeholder={pattern}
            // Empty = as the pattern says.
            parse={(text) =>
              text.trim() ? parseHost(text.toLowerCase()) : { ok: true as const, value: '' }
            }
            onCommit={(name) => setName(`server-${node}`, name)}
            label={t.wizard.names.nameOf(hostname)}
          />
          <span className="text-[13px]">
            {later ? (
              <button
                type="button"
                onClick={() => goToField('network', 'network.addressing.vlans.management.subnet')}
                title={t.bare.later.title}
                aria-label={t.bare.later.aria(hostname, roleIp(plan, 'management', info) ?? '')}
                className="cursor-pointer rounded-sm text-left underline decoration-dotted underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
              >
                {t.bare.later.word}{' '}
                <span className="font-mono">{roleIp(plan, 'management', info)}</span>
              </button>
            ) : (
              <span className="font-mono">{roleIp(plan, 'management', info)}</span>
            )}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            {twoRoomsInUse(config) && (
              <select
                aria-label={l.roomOf(hostname)}
                value={config.rooms.servers[node - 1] ?? 'a'}
                onChange={(e) => {
                  const room = e.target.value as 'a' | 'b';
                  change((c) => withDeviceRoom(c, `server-${node}`, room));
                }}
                className="h-7 rounded-sm border border-slate-300 bg-white px-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-950"
              >
                {(['a', 'b'] as const).map((r) => (
                  <option key={r} value={r}>
                    {t.wizard.cluster.sites.roomOption(roomName(config, r))}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={
                () =>
              goToField('cluster', differs(config, node) || (allNodes(config).length > 1 && hw.cores > 0) ? 'cluster.compute.nodes' : 'cluster.compute.coresPerSocket') // prettier-ignore
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-[13px] underline decoration-dotted underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
              aria-label={l.hardwareAria(hostname)}
            >
              {hw.cores > 0 || hw.ramPerNodeGb > 0
                ? l.hardware(hw.cores, hw.ramPerNodeGb)
                : l.hardwareOpen}
              <ArrowRight className="h-3 w-3" aria-hidden />
            </button>
            {facts ? (
              <span className="inline-flex items-center gap-1 text-[13px]">
                {at ? l.read(at.toLocaleDateString(dates, { dateStyle: 'medium' })) : l.readOnce}
                <Info of={hostname}>{identity(facts, locale)}</Info>
                <button
                  type="button"
                  onClick={() => forget(node)}
                  aria-label={t.wizard.inventory.forget(hostname)}
                  title={t.wizard.inventory.forget(hostname)}
                  className="cursor-pointer rounded-sm p-0.5 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
                {onWhich && (
                  <button
                    type="button"
                    onClick={onWhich}
                    aria-expanded={!!reported}
                    aria-label={t.bare.machines.which(hostname)}
                    title={t.bare.machines.which(hostname)}
                    className="cursor-pointer rounded-sm p-0.5 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
                  </button>
                )}
              </span>
            ) : (
              reading && !reported && <span className={muted}>{l.notRead}</span>
            )}
            {facts?.raid?.map((r) => (
              <RaidMark key={r.state} raid={r} />
            ))}
          </span>
        </span>
        {stays === null ? (
          <Button
            variant="danger"
            className="px-1.5! py-1.5!"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            aria-label={l.remove(hostname)}
            title={l.remove(hostname)}
            onClick={onRemove}
          />
        ) : (
          <Explained
            text={stays}
            ariaLabel={l.remove(hostname)}
            className="cursor-help rounded-sm p-1.5 text-slate-500 opacity-60 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400"
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Explained>
        )}
      </div>
      {reported}
    </li>
  );
}
