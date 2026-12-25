import { mainBridge } from '../../engine/mainBridge.ts';
import { guestVnet, untouchedVnets } from '../../engine/sdnGenerator.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { derive } from '../../model/derive.ts';
import { BridgeNameSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { GuestVlans } from './GuestVlans.tsx';
import { MoreBridges } from './MoreBridges.tsx';
import { SdnNetworks } from './SdnNetworks.tsx';

const parseBridge = zodParser(BridgeNameSchema);

/** “VM networks”: set up once for the cluster with SDN, or on each server. */
export function VmNetworksSection() {
  const config = useProject((s) => s.config);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const setBridge = useProject((s) => s.setBridge);
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { network } = config;
  const cluster = derive(config).nodeCount > 1;
  const aware = config.backup.features.vlanAwareBridges;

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
      {network.stack === 'sdn' ? (
        <SdnNetworks />
      ) : (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">{n.linuxNote}</p>
          <GuestVlans />
        </>
      )}
      <Field field="network.bridge" label={n.bridge} hint={n.bridgeHint} className="max-w-md">
        {(id, hint) => (
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={mainBridge(config)}
            parse={parseBridge}
            onCommit={setBridge}
            mono
          />
        )}
      </Field>
      <MoreBridges />
      <Fold title={t.wizard.backup.vlanAwareLabel} text={aware ? n.bridgeAware : n.bridgePlain}>
        <Toggle
          field="backup.features.vlanAwareBridges"
          label={t.wizard.backup.vlanAwareLabel}
          description={t.wizard.backup.vlanAwareDescription}
          checked={aware}
          onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
        />
      </Fold>
    </FormSection>
  );
}
