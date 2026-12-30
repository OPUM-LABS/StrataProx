import { canDeploy } from '../../lib/service.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useReadingState } from '../reading/useReadingState.ts';
import { Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { sharedPortNodes } from '../../engine/ownPorts.ts';
import { storageNetwork } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { scrollBehavior } from '../../lib/scroll.ts';
import { derive, isHomelab } from '../../model/derive.ts';
import { MAX_NIC_GROUPS } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Bridges } from './Bridges.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { NicNames } from './NicNames.tsx';
import { OtherPorts, OwnPorts } from './OwnPorts.tsx';
import { PortRows } from './PortRows.tsx';
import { PortPicture } from './PortPicture.tsx';
import { PortsTable } from './PortsTable.tsx';
import { useNetworkTable } from './useNetworkTable.ts';
import { nicNamesGiven } from './sectionInfos.ts';
import { StorageTraffic } from './StorageTraffic.tsx';
import { useOutcomes } from './useOutcomes.ts';

/** Of a cluster that was read: as its servers are, or the picture to change them. */
type View = 'servers' | 'change';
/** Shows the ports to change, for a link that leads to one of them (lib/focusField.ts). */
const CHANGE = 'ports-change';

/** “Server ports”: which ones there are, what each carries, and the switch it goes to. */
export function PortsSection() {
  const { activeId } = useLibraryIndex();
  const liveNow = (useReadingState(canDeploy ? activeId : null).state?.live.length ?? 0) > 0;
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

  const shared = useMemo(() => sharedPortNodes(config), [config]);
  const own = shared.length < d.nodeCount;
  const hosts = allNodes(config);
  const sharedHosts = shared.map((i) => hosts[i - 1]!.hostname).join(', ');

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
            {/* With other ports on some, it says whom the rows below are about. */}
            <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
              {own ? sharedHosts : n.nicsPerNode(d.totalNics)}
            </span>
          </span>
        }
      >
        <PanelRow cols={1} note={shared.length > 0 ? n.nicsDescription : n.nicsForNew}>
          <PortRows groups={network.nicGroups} onRow={updateNicGroup} onRemove={removeNicGroup} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={<Plus className="h-4 w-4" />}
              onClick={() => addNicGroup()}
              disabled={network.nicGroups.length >= MAX_NIC_GROUPS}
            >
              {n.addNicRow}
            </Button>
            <OtherPorts />
            <div data-section="read-servers" className="scroll-mt-64">
              <InventoryButton />
            </div>
          </div>
        </PanelRow>
        <OwnPorts />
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
        // A server is on and tells what happens at its ports: that is what somebody came for.
        key={String(liveNow)}
        startsOpen={liveNow}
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
