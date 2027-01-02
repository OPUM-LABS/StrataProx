// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { PortList } from '../health/PortList.tsx';
import { canDeploy } from '../../lib/service.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useReadingState } from '../reading/useReadingState.ts';
import { useMemo, useRef, useState } from 'react';
import { portKey } from '../../engine/portStates.ts';
import { portSets } from '../../engine/serverPorts.ts';
import { storageNetwork, storageWays } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { besideStorage, storageSharedOn } from '../../engine/networkUse.ts';
import { toHash } from '../../lib/hashNav.ts';
import { derive, isHomelab } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { DevicePorts } from './DevicePorts.tsx';
import { LooksList } from './LooksList.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { NicNames } from './NicNames.tsx';
import { OtherPorts, ServerPorts } from './ServerPorts.tsx';
import { usePortStates } from './usePortStates.ts';
import { nicNamesGiven } from './sectionInfos.ts';
import { StorageTraffic } from './StorageTraffic.tsx';
import { useOutcomes } from './useOutcomes.ts';

/** “Server ports”: which ones there are, what each carries, and the switch it goes to. */
export function PortsSection() {
  const { activeId } = useLibraryIndex();
  const liveNow = (useReadingState(canDeploy ? activeId : null).state?.live.length ?? 0) > 0;
  const config = useProject((s) => s.config);
  const updateMeta = useProject((s) => s.updateMeta);
  const { network } = config;
  const d = useMemo(() => derive(config), [config]);
  const t = useT();
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const given = nicNamesGiven(network);
  const plan = useNetworkPlan();
  const storageOn = storageNetwork(config, plan);
  const ways = storageWays(config, plan);
  const locale = useLocale();
  const beside = besideStorage(config, plan, locale);
  const sharing = storageSharedOn(config, plan);
  const storage = [
    plan.mesh
      ? g.outcome.fullMesh
      : storageOn.links.length === 0
        ? g.summary.none
        : ways.length > 0
          ? ways.map((w) => `${w.roles.map((r) => t.common.labels.trafficRole[r]).join(', ')}: ${w.withVms ? t.engine.summary.values.withVms(w.link) : w.link}`).join('; ') // prettier-ignore
          : storageOn.shared
            ? g.summary.sharedNetwork
            : beside.length > 0
              ? `${g.summary.besideNetwork(beside.join(', '))}${sharing.length > 0 ? ` (${sharing.join(', ')})` : ''}` // prettier-ignore
              : g.summary.ownNetwork,
    ...(plan.assignments.some((a) => a.mtu >= 9000) ? [g.summary.jumbo] : []),
  ].join(' · ');

  const sets = useMemo(() => portSets(config), [config]);

  const found = usePortStates();
  /** Of servers that share a picture, the one it is about. */
  const [host, setHost] = useState<string | null>(null);
  const pictures = useRef<HTMLDivElement>(null);
  /** The dialog of a port, once its server is the one in the picture. */
  const open = (of: string, port: string) => {
    setHost(of);
    window.setTimeout(() => {
      const el = pictures.current?.querySelector<HTMLElement>(`[data-cables~="server-${CSS.escape(port)}"]`); // prettier-ignore
      if (el?.getAttribute('aria-pressed') !== 'true') el?.click();
    }, 0);
  };
  return (
    <FormSection
      id="ports"
      title={g.titles.ports}
      question={g.questions.ports}
      terms={['bond', 'lacp']}
    >
      <div data-field="network.noCable" className="flex flex-col gap-4">
        {found && (
          <LooksList
            looks={found.looks.map((x) => ({
              where: x.host,
              what: t.wizard.portTable.hasNoLink(x.names.join(', ')),
              onChoose: () => open(x.host, portKey(x.node, x.refs[0]!)),
            }))}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <OtherPorts />
          {/* One way to read them: again, or for the first time. */}
          <div data-section="read-servers" className="scroll-mt-64">
            {found ? <ReadLine /> : <InventoryButton />}
          </div>
          <ServerMark field="network.nicGroups" />
        </div>
        {/* Beside the page where there is room for it. */}
        <details className="lg:hidden">
          <summary className="cursor-pointer text-sm font-medium">
            {t.health.sidebar.portList.asList}
          </summary>
          <div className="mt-2">
            <PortList />
          </div>
        </details>
        <div ref={pictures} data-field="network.portLayout" className="flex flex-col gap-4">
          {sets.map((at) => (
            <ServerPorts
              key={`${at.own} ${at.nodes[0]}`}
              at={at}
              host={host}
              onHost={setHost}
              states={found?.states ?? null}
            />
          ))}
        </div>
        {d.totalNics === 1 && !isHomelab(config) && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600 dark:text-slate-400">
            {t.wizard.purpose.onePort}
            <Button onClick={() => updateMeta({ purpose: 'homelab' })}>
              {t.wizard.purpose.itIsHomelab}
            </Button>
          </p>
        )}
        <DevicePorts />
      </div>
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
