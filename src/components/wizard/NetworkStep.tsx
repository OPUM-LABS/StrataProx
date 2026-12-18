import { ServerMark } from '../ui/ServerMark.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { formatVlanId, integerParser, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL, derive } from '../../model/derive.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  MAX_NODES,
  NIC_SPEEDS,
  NetworkSchema,
  OobSchema,
  TRAFFIC_ROLES,
  VlanSchema,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { guestVnet } from '../../engine/sdnGenerator.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { Advanced } from '../ui/Advanced.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NicNamesSection } from './NicNamesSection.tsx';
import { PortLayoutSection } from './PortLayoutSection.tsx';
import { SdnSection } from './SdnSection.tsx';
import { useOutcomes } from './useOutcomes.ts';
import { useInactive } from './useInactive.ts';

const A = NetworkSchema.shape.addressing.shape;
const parseIp = zodParser(A.gateway);
const parseDomain = zodParser(A.domain);
const parsePrefix = zodParser(A.nodeNamePrefix);
const parseSubnet = zodParser(VlanSchema.shape.subnet);
const parseOobSubnet = zodParser(OobSchema.shape.subnet);

export function NetworkStep() {
  const config = useProject((s) => s.config);
  const updateNetwork = useProject((st) => st.updateNetwork);
  const updateSwitch = useProject((st) => st.updateSwitch);
  const updateAddressing = useProject((st) => st.updateAddressing);
  const updateVlan = useProject((st) => st.updateVlan);
  const addNicGroup = useProject((st) => st.addNicGroup);
  const updateNicGroup = useProject((st) => st.updateNicGroup);
  const removeNicGroup = useProject((st) => st.removeNicGroup);

  const { network } = config;
  const { oob } = network;
  const d = useMemo(() => derive(config), [config]);
  const a = network.addressing;
  const lastHost = a.firstHostId + d.nodeCount - 1;
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { outcomes, advanced } = useOutcomes();
  const off = useInactive();
  const roleLabel = t.common.labels.trafficRole;

  return (
    <>
      <FormSection
        field="network.nicGroups"
        title={g.questions.ports}
        description={n.nicsDescription}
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
          <InventoryButton />
          <span className="ml-auto font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
            {n.nicsPerNode(d.totalNics)}
          </span>
        </div>
        <PortLayoutSection outcomes={outcomes.ports} />
      </FormSection>

      <FormSection title={g.questions.switches} terms={['vlan', 'lacp', 'mlag']}>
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
          description={n.lacpDescription}
          checked={network.switch.lacp8023ad}
          onChange={(lacp8023ad) => updateSwitch({ lacp8023ad })}
        />
        <Toggle
          field="network.switch.redundantSwitches"
          label={n.redundantLabel}
          description={n.redundantDescription}
          checked={network.switch.redundantSwitches}
          onChange={(redundantSwitches) => updateSwitch({ redundantSwitches })}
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

      <FormSection title={n.oobTitle} description={n.oobDescription} terms={['bmc']}>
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

      <Advanced summary={advanced.network}>
        <NicNamesSection />

        <FormSection title={n.stackTitle} terms={['sdn', 'jumbo']}>
          <Segmented
            field="network.stack"
            label={n.stackLabel}
            variant="cards"
            value={network.stack}
            onChange={(stack) =>
              updateNetwork(
                stack === 'sdn' && network.sdn.vnets.length === 0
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
            field="network.jumboFramesStorage"
            label={n.jumboLabel}
            description={n.jumboDescription}
            checked={network.jumboFramesStorage}
            onChange={(jumboFramesStorage) => updateNetwork({ jumboFramesStorage })}
            inactive={off('network.jumboFramesStorage')}
          />
        </FormSection>

        {network.stack === 'sdn' && <SdnSection />}

        <FormSection title={n.advancedTitle} description={n.advancedNote}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={n.gateway} field="network.addressing.gateway">
              {(id) => (
                <ValidatedInput
                  id={id}
                  value={a.gateway}
                  parse={parseIp}
                  onCommit={(gateway) => updateAddressing({ gateway })}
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
            <Field label={n.dnsDomain} hint={n.dnsDomainHint} field="network.addressing.domain">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={a.domain}
                  parse={parseDomain}
                  onCommit={(domain) => updateAddressing({ domain })}
                  mono
                />
              )}
            </Field>
            <Field
              field="network.addressing.nodeNamePrefix"
              label={n.hostnamePrefix}
              hint={n.hostnamePrefixHint(
                `${a.nodeNamePrefix}1`,
                `${a.nodeNamePrefix}${d.nodeCount}`,
              )}
            >
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={a.nodeNamePrefix}
                  parse={parsePrefix}
                  onCommit={(nodeNamePrefix) => updateAddressing({ nodeNamePrefix })}
                  mono
                />
              )}
            </Field>
            <Field
              field="network.addressing.firstHostId"
              label={n.firstHost}
              hint={n.firstHostHint(`.${a.firstHostId}${d.nodeCount > 1 ? ` – .${lastHost}` : ''}`)}
            >
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={a.firstHostId}
                  min={1}
                  max={254 - MAX_NODES}
                  onChange={(firstHostId) => updateAddressing({ firstHostId })}
                />
              )}
            </Field>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] table-fixed text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                  <th className="w-32 pb-2 font-medium">{n.colTraffic}</th>
                  <th className="w-28 pb-2 font-medium">{n.colVlanId}</th>
                  <th className="pb-2 font-medium">{n.colSubnet}</th>
                </tr>
              </thead>
              <tbody>
                {TRAFFIC_ROLES.map((role) => (
                  <tr key={role} className="align-top">
                    <td className="py-1 pr-3 whitespace-nowrap">
                      {roleLabel[role]}
                      {role === 'management' && (
                        <span className="mt-1 block">
                          <ServerMark field="network.addressing.vlans.management.subnet" />
                        </span>
                      )}
                    </td>
                    <td className="py-1 pr-3">
                      <ValidatedInput
                        value={a.vlans[role].id}
                        parse={parseVlanId}
                        format={formatVlanId}
                        onCommit={(id) => updateVlan(role, { id })}
                        placeholder={n.untagged}
                        ariaLabel={n.vlanIdAria(roleLabel[role])}
                        mono
                      />
                    </td>
                    <td className="py-1">
                      <ValidatedInput
                        value={a.vlans[role].subnet}
                        parse={parseSubnet}
                        onCommit={(subnet) => updateVlan(role, { subnet })}
                        ariaLabel={n.subnetAria(roleLabel[role])}
                        mono
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{n.vlanTableNote}</p>
          </div>
        </FormSection>
      </Advanced>
    </>
  );
}
