// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { derive } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { Segmented } from '../ui/Segmented.tsx';
import { SdnZone } from './SdnZone.tsx';

/** How VMs reach their networks: once for the cluster with SDN, or over bridges on each server. */
export function VmStack() {
  const config = useProject((s) => s.config);
  const setStack = useProject((s) => s.setStack);
  const n = useT().wizard.network;
  const cluster = derive(config).nodeCount > 1;
  return (
    <>
      <Segmented
        field="network.stack"
        label={n.stackLabel}
        variant="cards"
        value={config.network.stack}
        onChange={setStack}
        options={[
          {
            value: 'sdn',
            label: n.sdnLabel,
            description: n.sdnDescription,
            badge: cluster ? n.recommendedCluster : undefined,
          },
          {
            value: 'linux',
            label: n.linuxLabel,
            description: n.linuxDescription,
            badge: cluster ? undefined : n.recommendedSingle,
          },
        ]}
      />
      {config.network.stack === 'sdn' && <SdnZone />}
    </>
  );
}
