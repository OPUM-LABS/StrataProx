// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo, useState } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { OpenRow } from './openRow.ts';
import { NetworkTable } from './NetworkTable.tsx';
import { AddVmNetwork } from './VmNetworkRows.tsx';
import { parseTimeServers, timeServerList } from './parseTimeServers.ts';
import { FirewallPanel, KnownRouter } from './RouterQuestion.tsx';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);

/** “Networks”: all of them in one table, with who routes each, and below what belongs to that. */
export function NetworksSection() {
  const t = useT();
  const config = useProject((s) => s.config);
  const updateAddressing = useProject((s) => s.updateAddressing);
  const plan = useNetworkPlan();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const a = config.network.addressing;
  const r = t.wizard.router;
  const kinds = [r.kinds.router, r.kinds.firewall, r.kinds.switch];
  const note = (
    <span className="flex flex-col gap-1.5">
      {[n.vlanTableNote, r.text, ...kinds.map((k) => `${k.label}: ${k.text}`), r.networksNote].map(
        (x) =>
          // prettier-ignore
          <span key={x}>{x}</span>,
      )}
    </span>
  );
  const [open, show] = useState<string | null>(null);
  const row = useMemo(() => ({ open, show }), [open]);
  return (
    <OpenRow value={row}>
      <FormSection
        id="networks"
        title={g.titles.networks}
        question={g.questions.networks}
        terms={
          plan.derived.isCluster
            ? [
                'corosync',
                'vlan',
                'bridge',
                'linuxVlan',
                'bond',
                'sdn',
                'vnet',
                'fullMesh',
                'jumbo',
              ]
            : ['vlan', 'bridge', 'linuxVlan', 'bond', 'vnet', 'jumbo']
        }
      >
        <SubPanel
          title={t.wizard.ipPlan.networks}
          field="network.addressing.networks"
          meta={
            <span data-field="network.add">
              <AddVmNetwork />
            </span>
          }
        >
          <PanelRow cols={1} note={note}>
            <KnownRouter />
            {/* Where the box of the firewall is, a link leads there. */}
            <div
              {...(config.network.router?.kind !== 'firewall' && {
                'data-field': 'network.router',
              })}
            >
              <NetworkTable />
            </div>
          </PanelRow>
        </SubPanel>
        <FirewallPanel />
        <SubPanel title={t.wizard.router.gatewayTitle}>
          <PanelRow>
            <Field label={n.gateway} field="network.addressing.gateway">
              {(id) => (
                <ValidatedInput
                  id={id}
                  value={a.gateway}
                  parse={parseIp}
                  onCommit={(gateway) =>
                    // The DNS server was the same machine: it goes along.
                    updateAddressing({
                      gateway,
                      ...(a.dnsServer === a.gateway ? { dnsServer: gateway } : {}),
                    })
                  }
                  mono
                />
              )}
            </Field>
            <Field label={n.dnsServer} field="network.addressing.dnsServer">
              {(id) => (
                <ValidatedInput
                  id={id}
                  value={a.dnsServer}
                  parse={parseIp}
                  onCommit={(dnsServer) => updateAddressing({ dnsServer })}
                  mono
                />
              )}
            </Field>
            <Field
              label={n.timeServers}
              hint={n.timeServersHint}
              field="network.addressing.timeServers"
            >
              {(id) => (
                <ValidatedInput
                  id={id}
                  value={(a.timeServers ?? []).join(', ')}
                  parse={parseTimeServers}
                  onCommit={(list) => updateAddressing({ timeServers: timeServerList(list) })}
                  placeholder={n.timeServersEmpty}
                  mono
                />
              )}
            </Field>
          </PanelRow>
        </SubPanel>
      </FormSection>
    </OpenRow>
  );
}
