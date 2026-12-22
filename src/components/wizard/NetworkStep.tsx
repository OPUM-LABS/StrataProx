import { InventoryButton } from './InventoryDialog.tsx';
import { Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { formatVlanId, integerParser, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL, derive, isHomelab } from '../../model/derive.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  NIC_SPEEDS,
  OobSchema,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { guestVnet, untouchedVnets } from '../../engine/sdnGenerator.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { IpPlanSection } from './IpPlanSection.tsx';
import { OwnPorts } from './OwnPorts.tsx';
import { NamesSection } from './NamesSection.tsx';
import { StorageNetworkSection } from './StorageNetworkSection.tsx';
import { NicNamesSection } from './NicNamesSection.tsx';
import { PortLayoutSection } from './PortLayoutSection.tsx';
import { SdnSection } from './SdnSection.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseOobSubnet = zodParser(OobSchema.shape.subnet);

export function NetworkStep() {
  const config = useProject((s) => s.config);
  const updateNetwork = useProject((st) => st.updateNetwork);
  const updateMeta = useProject((st) => st.updateMeta);
  const updateSwitch = useProject((st) => st.updateSwitch);
  const addNicGroup = useProject((st) => st.addNicGroup);
  const updateFeatures = useProject((st) => st.updateFeatures);
  const updateNicGroup = useProject((st) => st.updateNicGroup);
  const removeNicGroup = useProject((st) => st.removeNicGroup);

  const { network } = config;
  const { oob } = network;
  const d = useMemo(() => derive(config), [config]);
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();

  return (
    <>
      <FormSection
        id="ports"
        field="network.nicGroups"
        title={g.titles.ports}
        question={g.questions.ports}
        // Wrong for an imported cluster whose servers differ: they are listed below.
        description={network.nodePorts ? undefined : n.nicsDescription}
        terms={['bond']}
      >
        <ul className="flex flex-col gap-2">
          {network.nicGroups.map((g, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3">
              <NumberStepper
                value={g.count}
                min={1}
                max={MAX_NICS_PER_GROUP}
                onChange={(count) => updateNicGroup(i, { count })}
                ariaLabel={n.nicCountAria(i + 1)}
              />
              <span className="text-sm text-slate-600 dark:text-slate-400">×</span>
              <select
                aria-label={n.nicSpeedAria(i + 1)}
                value={g.speed}
                onChange={(e) => updateNicGroup(i, { speed: e.target.value as NicSpeed })}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              >
                {NIC_SPEEDS.map((sp) => (
                  <option key={sp} value={sp}>
                    {t.common.num(NIC_SPEED_LABEL[sp])}
                  </option>
                ))}
              </select>
              <label
                className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400"
                title={n.rdmaHint}
              >
                <input
                  type="checkbox"
                  checked={g.rdma ?? false}
                  onChange={(e) => updateNicGroup(i, { rdma: e.target.checked })}
                  aria-label={n.rdmaAria(i + 1)}
                  className="accent-accent-500"
                />
                <span className="font-mono">RDMA</span>
              </label>
              <Button
                variant="ghost"
                aria-label={n.removeRowAria(i + 1)}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => removeNicGroup(i)}
                disabled={network.nicGroups.length <= 1}
              />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => addNicGroup()}
            disabled={network.nicGroups.length >= MAX_NIC_GROUPS}
          >
            {n.addNicRow}
          </Button>
          <div data-section="read-servers" className="scroll-mt-64">
            <InventoryButton />
          </div>
          <span className="ml-auto font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
            {n.nicsPerNode(d.totalNics)}
          </span>
        </div>
        {d.totalNics === 1 && !isHomelab(config) && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600 dark:text-slate-400">
            {t.wizard.purpose.onePort}
            <Button onClick={() => updateMeta({ purpose: 'homelab' })}>
              {t.wizard.purpose.itIsHomelab}
            </Button>
          </p>
        )}
        <PortLayoutSection outcomes={outcomes.ports} />
        <OwnPorts />
      </FormSection>

      <FormSection
        id="switches"
        title={g.titles.switches}
        question={g.questions.switches}
        terms={['vlan', 'lacp', 'mlag']}
      >
        <Field
          field="network.switch.redundantSwitches"
          label={n.switchCount}
          hint={n.switchCountHint}
        >
          {(id, hint) => (
            <NumberStepper
              id={id}
              describedBy={hint}
              value={network.switch.redundantSwitches ? 2 : 1}
              min={1}
              max={2}
              onChange={(count) => updateSwitch({ redundantSwitches: count === 2 })}
            />
          )}
        </Field>
        <Toggle
          field="network.switch.vlan8021q"
          label={n.vlanLabel}
          description={n.vlanDescription}
          checked={network.switch.vlan8021q}
          onChange={(vlan8021q) => updateSwitch({ vlan8021q })}
        />
        <Toggle
          field="network.switch.lacp8023ad"
          label={n.lacpLabel}
          description={network.switch.redundantSwitches ? n.lacpTwoSwitches : n.lacpDescription}
          checked={network.switch.lacp8023ad}
          onChange={(lacp8023ad) => updateSwitch({ lacp8023ad })}
        />
        <Field
          field="network.switch.portsPerSwitch"
          label={n.portsPerSwitch}
          hint={n.portsPerSwitchHint}
        >
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={network.switch.portsPerSwitch}
              parse={integerParser(0, 1024, { emptyAs: 0 })}
              format={(v) => (v === 0 ? '' : String(v))}
              onCommit={(portsPerSwitch) => updateSwitch({ portsPerSwitch })}
              className="max-w-32"
              mono
            />
          )}
        </Field>
        <Outcomes items={outcomes.switches} />
      </FormSection>

      <StorageNetworkSection />

      <FormSection id="oob" title={n.oobTitle} description={n.oobDescription} terms={['bmc']}>
        <Segmented
          field="network.oob.placement"
          label={n.oobLabel}
          variant="cards"
          value={oob.placement}
          onChange={(placement) => updateNetwork({ oob: { ...oob, placement } })}
          options={[
            { value: 'separate', label: n.oobSeparate, description: n.oobSeparateDescription },
            { value: 'shared', label: n.oobShared, description: n.oobSharedDescription },
            { value: 'none', label: n.oobNone, description: n.oobNoneDescription },
          ]}
        />
        {oob.placement !== 'none' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field field="network.oob.subnet" label={n.oobSubnet} hint={n.oobSubnetHint}>
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={oob.subnet}
                  parse={parseOobSubnet}
                  onCommit={(subnet) => updateNetwork({ oob: { ...oob, subnet } })}
                  mono
                />
              )}
            </Field>
            {oob.placement === 'shared' && (
              <Field field="network.oob.vlan" label={n.oobVlan} hint={n.oobVlanHint}>
                {(id, hint) => (
                  <ValidatedInput
                    id={id}
                    describedBy={hint}
                    value={oob.vlan}
                    parse={parseVlanId}
                    format={formatVlanId}
                    onCommit={(vlan) => updateNetwork({ oob: { ...oob, vlan } })}
                    placeholder={n.untagged}
                    className="max-w-32"
                    mono
                  />
                )}
              </Field>
            )}
          </div>
        )}
        <Outcomes items={outcomes.oob} />
      </FormSection>

      <NicNamesSection />

      <FormSection id="stack" title={n.stackTitle} terms={['sdn']}>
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
              value: 'linux',
              label: n.linuxLabel,
              description: n.linuxDescription,
              badge: d.nodeCount > 1 ? undefined : n.recommendedSingle,
            },
            {
              value: 'sdn',
              label: n.sdnLabel,
              description: n.sdnDescription,
              badge: d.nodeCount > 1 ? n.recommendedCluster : undefined,
            },
          ]}
        />
        <Toggle
          field="backup.features.vlanAwareBridges"
          label={t.wizard.backup.vlanAwareLabel}
          description={t.wizard.backup.vlanAwareDescription}
          checked={config.backup.features.vlanAwareBridges}
          onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
        />
      </FormSection>

      {network.stack === 'sdn' && <SdnSection />}

      <NamesSection />

      <IpPlanSection />
    </>
  );
}
