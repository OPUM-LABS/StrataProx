// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useProject } from '../../store/projectStore.ts';
import { QuietContext } from '../ui/short.ts';
import { BasicsSection } from './BasicsSection.tsx';
import { NamesSection } from './NamesSection.tsx';
import { ServersSection } from './ServersSection.tsx';
import { VotesSection } from './VotesSection.tsx';

/** The first step of every project: what it is for, which servers there are, what they are called, and who decides. */
export function ServersStep() {
  const isCluster = useProject((s) => s.config.cluster.deployment === 'cluster');
  return (
    <QuietContext value={true}>
      <BasicsSection />
      <ServersSection />
      <NamesSection />
      {isCluster && <VotesSection />}
    </QuietContext>
  );
}
