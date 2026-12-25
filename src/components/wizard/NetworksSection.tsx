import { storageNetwork } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NetworkTable } from './NetworkTable.tsx';
import { PortPicture } from './PortPicture.tsx';
import { RouterQuestion } from './RouterQuestion.tsx';
import { StorageTraffic } from './StorageTraffic.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);

/** “Networks”: which ones the servers have and the port each runs on; how, only when asked. */
export function NetworksSection() {
  const t = useT();
  const config = useProject((s) => s.config);
  const updateAddressing = useProject((s) => s.updateAddressing);
  const plan = useNetworkPlan();
  const { outcomes } = useOutcomes();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const a = config.network.addressing;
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

  return (
    <FormSection
      id="networks"
      title={g.titles.networks}
      question={g.questions.networks}
      terms={plan.derived.isCluster ? ['corosync', 'bond', 'fullMesh', 'jumbo'] : ['bond', 'jumbo']}
    >
      <SubPanel title={t.wizard.ipPlan.networks} field="network.addressing.networks">
        <PanelRow cols={1} note={n.vlanTableNote}>
          <NetworkTable />
        </PanelRow>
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
        </PanelRow>
      </SubPanel>
      <RouterQuestion />
      <PortPicture />
      <Outcomes items={outcomes.ports} />
      <Fold title={t.storage.step.networkTitle} text={storage}>
        <StorageTraffic />
      </Fold>
    </FormSection>
  );
}
