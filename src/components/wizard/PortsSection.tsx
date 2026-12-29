import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { storageNetwork } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { scrollBehavior } from '../../lib/scroll.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, derive, isHomelab } from '../../model/derive.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  NIC_SPEEDS,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Bridges } from './Bridges.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { NicNames } from './NicNames.tsx';
import { OwnPorts } from './OwnPorts.tsx';
import { PortPicture } from './PortPicture.tsx';
import { PortsTable } from './PortsTable.tsx';
import { useNetworkTable } from './useNetworkTable.ts';
import { nicNamesGiven } from './sectionInfos.ts';
import { RowCable } from './RowCable.tsx';
import { StorageTraffic } from './StorageTraffic.tsx';
import { useOutcomes } from './useOutcomes.ts';

/** Ports slower than this have no RDMA, so nobody is asked. */
const RDMA_GBPS = 25;

/** Of a cluster that was read: as its servers are, or the picture to change them. */
type View = 'servers' | 'change';
/** Shows the ports to change, for a link that leads to one of them (lib/focusField.ts). */
const CHANGE = 'ports-change';

/** “Server ports”: which ones there are, what each carries, and the switch it goes to. */
export function PortsSection() {
  const config = useProject((s) => s.config);
  const updateMeta = useProject((s) => s.updateMeta);
  const addNicGroup = useProject((s) => s.addNicGroup);
  const updateNicGroup = useProject((s) => s.updateNicGroup);
  const removeNicGroup = useProject((s) => s.removeNicGroup);
  const { network } = config;
  const d = useMemo(() => derive(config), [config]);
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const given = nicNamesGiven(network);
  const plan = useNetworkPlan();
  const storageOn = storageNetwork(config, plan);
  const storage = [
    plan.mesh
      ? g.outcome.fullMesh
      : storageOn.links.length === 0
        ? g.summary.none
        : storageOn.shared
          ? g.summary.sharedNetwork
          : g.summary.ownNetwork,
    ...(plan.assignments.some((a) => a.mtu >= 9000) ? [g.summary.jumbo] : []),
  ].join(' · ');

  const table = useNetworkTable();
  const [host, setHost] = useState<string | null>(null);
  const [view, setView] = useState<View>('servers');
  const picture = useRef<HTMLDivElement>(null);
  const arrange = (of: string) => {
    setHost(of);
    setView('change');
    window.setTimeout(
      () => picture.current?.scrollIntoView({ block: 'center', behavior: scrollBehavior() }),
      0,
    );
  };
  const settings = (
    <>
      <SubPanel
        title={n.portsTitle}
        field="network.nicGroups"
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <ServerMark field="network.nicGroups" />
            <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
              {n.nicsPerNode(d.totalNics)}
            </span>
          </span>
        }
      >
        {/* Wrong for an imported cluster whose servers differ: they are listed below. */}
        <PanelRow cols={1} note={network.nodePorts ? undefined : n.nicsDescription}>
          <ul className="flex flex-col gap-2">
            {network.nicGroups.map((group, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-3">
                <NumberStepper
                  value={group.count}
                  min={1}
                  max={MAX_NICS_PER_GROUP}
                  onChange={(count) => updateNicGroup(i, { count })}
                  ariaLabel={n.nicCountAria(i + 1)}
                />
                <span className="text-sm text-slate-600 max-sm:hidden dark:text-slate-400">×</span>
                <select
                  aria-label={n.nicSpeedAria(i + 1)}
                  value={group.speed}
                  onChange={(e) => updateNicGroup(i, { speed: e.target.value as NicSpeed })}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm sm:px-3 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                >
                  {NIC_SPEEDS.map((sp) => (
                    <option key={sp} value={sp}>
                      {t.common.num(NIC_SPEED_LABEL[sp])}
                    </option>
                  ))}
                </select>
                <RowCable index={i} group={group} />
                {(NIC_SPEED_GBPS[group.speed] >= RDMA_GBPS || group.rdma) && (
                  <label
                    className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400"
                    title={n.rdmaHint}
                  >
                    <input
                      type="checkbox"
                      checked={group.rdma ?? false}
                      onChange={(e) => updateNicGroup(i, { rdma: e.target.checked })}
                      aria-label={n.rdmaAria(i + 1)}
                      className="accent-accent-500"
                    />
                    <span className="font-mono">RDMA</span>
                  </label>
                )}
                <Button
                  variant="ghost"
                  aria-label={n.removeRowAria(i + 1)}
                  icon={<Trash2 className="h-4 w-4" />}
                  onClick={() => removeNicGroup(i)}
                  disabled={network.nicGroups.length <= 1}
                />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={<Plus className="h-4 w-4" />}
              onClick={() => addNicGroup()}
              disabled={network.nicGroups.length >= MAX_NIC_GROUPS}
            >
              {n.addNicRow}
            </Button>
            <div data-section="read-servers" className="scroll-mt-64">
              <InventoryButton />
            </div>
          </div>
        </PanelRow>
        {d.totalNics === 1 && !isHomelab(config) && (
          <PanelRow cols={1}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600 dark:text-slate-400">
              {t.wizard.purpose.onePort}
              <Button onClick={() => updateMeta({ purpose: 'homelab' })}>
                {t.wizard.purpose.itIsHomelab}
              </Button>
            </p>
          </PanelRow>
        )}
      </SubPanel>
      <OwnPorts />
      <div ref={picture}>
        <PortPicture host={host} onHost={setHost} />
      </div>
    </>
  );
  return (
    <FormSection
      id="ports"
      title={g.titles.ports}
      question={g.questions.ports}
      terms={['bond', 'lacp']}
    >
      {table ? (
        <div className="group/views flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Segmented<View>
              label={t.wizard.portTable.view}
              hideLabel
              value={view}
              onChange={setView}
              options={[
                { value: 'servers', label: t.wizard.portTable.asItRuns },
                { value: 'change', label: t.wizard.portTable.change },
              ]}
            />
            {/* What is marked there would not be seen. */}
            <span
              aria-hidden
              className="hidden h-2 w-2 rounded-full bg-amber-500 group-has-[[data-opened-by][hidden]_[data-finding]]/views:block group-has-[[data-opened-by][hidden]_[data-finding=critical]]/views:bg-red-500"
            />
            <button id={CHANGE} type="button" hidden onClick={() => setView('change')} />
          </div>
          <div data-field="network.noCable" hidden={view !== 'servers'}>
            <PortsTable table={table} onArrange={arrange} />
          </div>
          <div
            data-opened-by={CHANGE}
            hidden={view !== 'change'}
            className={view === 'change' ? 'flex flex-col gap-4' : undefined}
          >
            {settings}
          </div>
        </div>
      ) : (
        <div data-field="network.noCable" className="flex flex-col gap-4">
          {settings}
        </div>
      )}
      <Bridges />
      <Fold title={t.storage.step.networkTitle} text={storage}>
        <StorageTraffic />
      </Fold>
      <Fold
        title={t.wizard.nicNames.title}
        text={given > 0 ? g.summary.namesGiven(given) : g.summary.namesAuto}
      >
        <NicNames />
        {/* What stands there is how the servers are; new names need a restart of each. */}
        {config.meta.running && (
          <p className="mt-3 text-sm">
            {t.guided.nics.short}{' '}
            <a
              href={toHash({ view: 'nic-names' })}
              className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {t.guided.nics.open}
            </a>
          </p>
        )}
      </Fold>
      <Outcomes items={outcomes.ports} />
    </FormSection>
  );
}
