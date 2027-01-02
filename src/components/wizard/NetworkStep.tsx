// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useContext, useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { TopologyPanel } from '../topology/TopologyPanel.tsx';
import { SectionInfoContext } from '../ui/sectionInfo.ts';
import { QuietContext } from '../ui/short.ts';
import { AddressesSection } from './AddressesSection.tsx';
import { NetworkHaveSection } from './NetworkHaveSection.tsx';
import { NetworksSection } from './NetworksSection.tsx';
import { NetworkWaysSection } from './NetworkWaysSection.tsx';
import { PageBlock } from './PageBlock.tsx';
import { PortsSection } from './PortsSection.tsx';
import { SwitchPortsSection } from './SwitchPortsSection.tsx';
import { useNetStart } from './useNetStart.ts';

/**
 * A plan starts with what is there and a way to cable it; all the rest follows from that and is
 * folded. Then in the order somebody stages it: first the plan on paper, then the switches, as a
 * server is plugged into networks that are there, then the servers.
 */
export function NetworkStep() {
  const T = useT();
  const b = T.wizard.network.blocks;
  const start = useNetStart();
  const infos = useContext(SectionInfoContext);
  const folded = useMemo(
    () =>
      start
        ? Object.fromEntries(Object.entries(infos).map(([id, i]) => [id, { ...i, folded: true }]))
        : infos,
    [start, infos],
  );
  return (
    <QuietContext value={true}>
      {start && <NetworkHaveSection />}
      {start && <NetworkWaysSection />}
      {start && <TopologyPanel step="network" />}
      {start && (
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{T.netStart.ways.below}</p>
      )}
      <SectionInfoContext value={folded}>
        <PageBlock n={1} {...b.plan}>
          <NetworksSection />
          <AddressesSection />
        </PageBlock>
        <PageBlock n={2} {...b.switches}>
          <SwitchPortsSection />
        </PageBlock>
        <PageBlock n={3} {...b.servers}>
          <PortsSection />
        </PageBlock>
      </SectionInfoContext>
    </QuietContext>
  );
}
