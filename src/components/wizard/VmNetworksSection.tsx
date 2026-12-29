import { guestVnet, untouchedVnets } from '../../engine/sdnGenerator.ts';
import { useT } from '../../i18n/index.ts';
import { derive } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { SdnZone } from './SdnZone.tsx';

/** How VMs reach their networks: once for the cluster with SDN, or over bridges on each server. */
export function VmNetworksSection() {
  const config = useProject((s) => s.config);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { network } = config;
  const cluster = derive(config).nodeCount > 1;

  return (
    <FormSection
      id="vm-networks"
      title={g.titles.vmNetworks}
      question={g.questions.vmNetworks}
      terms={['sdn', 'vnet']}
    >
      <Segmented
        field="network.stack"
        label={n.stackLabel}
        variant="cards"
        value={network.stack}
        onChange={(stack) =>
          updateNetwork(
            stack === 'sdn' && untouchedVnets(network.sdn.vnets)
              ? { stack, sdn: { ...network.sdn, vnets: [guestVnet(network.addressing.vlans)] } }
              : { stack },
          )
        }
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
      {network.stack === 'sdn' && <SdnZone />}
    </FormSection>
  );
}
