import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NetworkTable } from './NetworkTable.tsx';
import { AddVmNetwork } from './VmNetworkRows.tsx';
import { RouterQuestion } from './RouterQuestion.tsx';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);
const parseList = zodParser(
  NetworkSchema.shape.addressing.shape.timeServers.unwrap(),
  (s: string) => [...new Set(s.split(/[\s,;]+/).filter(Boolean))],
);
const parseTime = (text: string): ParseResult<string> => {
  const r = parseList(text);
  return r.ok ? { ok: true, value: r.value.join(', ') } : r;
};

/** “Networks”: all of them in one table, and below who routes between them. */
export function NetworksSection() {
  const t = useT();
  const config = useProject((s) => s.config);
  const updateAddressing = useProject((s) => s.updateAddressing);
  const plan = useNetworkPlan();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const a = config.network.addressing;
  return (
    <FormSection
      id="networks"
      title={g.titles.networks}
      question={g.questions.networks}
      terms={plan.derived.isCluster ? ['corosync', 'vlan', 'fullMesh', 'jumbo'] : ['vlan', 'jumbo']}
    >
      <SubPanel
        title={t.wizard.ipPlan.networks}
        field="network.addressing.networks"
        meta={<AddVmNetwork />}
      >
        <PanelRow cols={1} note={`${n.vlanTableNote} ${t.wizard.router.networksNote}`}>
          <NetworkTable />
        </PanelRow>
      </SubPanel>
      <RouterQuestion>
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
                parse={parseTime}
                onCommit={(list) => {
                  const servers = list.split(', ').filter(Boolean);
                  updateAddressing({ timeServers: servers.length > 0 ? servers : undefined });
                }}
                placeholder={n.timeServersEmpty}
                mono
              />
            )}
          </Field>
        </PanelRow>
      </RouterQuestion>
    </FormSection>
  );
}
