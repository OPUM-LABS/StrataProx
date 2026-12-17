import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL, derive } from '../../model/derive.ts';
import { TRAFFIC_ROLE_LABEL } from '../../model/labels.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  MAX_NODES,
  NIC_SPEEDS,
  NetworkSchema,
  TRAFFIC_ROLES,
  VlanSchema,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NicNamesSection } from './NicNamesSection.tsx';
import { SdnSection } from './SdnSection.tsx';

const A = NetworkSchema.shape.addressing.shape;
const parseIp = zodParser(A.gateway);
const parseDomain = zodParser(A.domain);
const parsePrefix = zodParser(A.nodeNamePrefix);
const parseSubnet = zodParser(VlanSchema.shape.subnet);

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
  const d = useMemo(() => derive(config), [config]);
  const a = network.addressing;
  const lastHost = a.firstHostId + d.nodeCount - 1;

  return (
    <>
      <FormSection
        field="network.nicGroups"
        title="Physical NICs per node"
        description="All nodes are assumed to have the same NICs. Add one row per speed class, e.g. 2× 1 GbE onboard + 2× 10 GbE add-in card."
      >
        <ul className="flex flex-col gap-2">
          {network.nicGroups.map((g, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3">
              <NumberStepper
                value={g.count}
                min={1}
                max={MAX_NICS_PER_GROUP}
                onChange={(count) => updateNicGroup(i, { count })}
                ariaLabel={`Number of NICs in row ${i + 1}`}
              />
              <span className="text-sm text-slate-600 dark:text-slate-400">×</span>
              <select
                aria-label={`NIC speed in row ${i + 1}`}
                value={g.speed}
                onChange={(e) => updateNicGroup(i, { speed: e.target.value as NicSpeed })}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              >
                {NIC_SPEEDS.map((sp) => (
                  <option key={sp} value={sp}>
                    {NIC_SPEED_LABEL[sp]}
                  </option>
                ))}
              </select>
              <Button
                variant="ghost"
                aria-label={`Remove row ${i + 1}`}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => removeNicGroup(i)}
                disabled={network.nicGroups.length <= 1}
              />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => addNicGroup()}
            disabled={network.nicGroups.length >= MAX_NIC_GROUPS}
          >
            Add NIC row
          </Button>
          <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
            {d.totalNics} NIC{d.totalNics === 1 ? '' : 's'} per node
          </span>
        </div>
      </FormSection>

      <NicNamesSection />

      <FormSection title="Switch capabilities">
        <Toggle
          field="network.switch.vlan8021q"
          label="VLAN support (IEEE 802.1Q)"
          description="Tagged VLANs let several traffic types share a link. Without them every traffic type needs its own NIC."
          checked={network.switch.vlan8021q}
          onChange={(vlan8021q) => updateSwitch({ vlan8021q })}
        />
        <Toggle
          field="network.switch.lacp8023ad"
          label="LACP / link aggregation (IEEE 802.3ad)"
          description="Enables bond-mode 802.3ad. Without it, bonds fall back to active-backup (failover only)."
          checked={network.switch.lacp8023ad}
          onChange={(lacp8023ad) => updateSwitch({ lacp8023ad })}
        />
        <Toggle
          field="network.switch.redundantSwitches"
          label="Redundant switches (MLAG / MC-LAG / stacking)"
          description="Two switches that can form one LACP bond across both. Removes the switch as a single point of failure."
          checked={network.switch.redundantSwitches}
          onChange={(redundantSwitches) => updateSwitch({ redundantSwitches })}
        />
      </FormSection>

      <FormSection title="Network stack">
        <Segmented
          field="network.stack"
          label="Preferred configuration approach"
          variant="cards"
          value={network.stack}
          onChange={(stack) => updateNetwork({ stack })}
          options={[
            {
              value: 'linux',
              label: 'Linux bridges & bonds',
              description:
                'Classic /etc/network/interfaces (ifupdown2). Simple, well understood, works everywhere.',
            },
            {
              value: 'sdn',
              label: 'Proxmox SDN',
              description:
                'Zones, VNets and subnets managed cluster-wide in the GUI. Still built on bridges/bonds defined per node.',
            },
          ]}
        />
        <Toggle
          field="network.jumboFramesStorage"
          label="Jumbo frames (MTU 9000) for storage traffic"
          description="Lower CPU overhead for Ceph/iSCSI/NFS. Must be configured end to end: NICs, bonds, bridges and every switch port."
          checked={network.jumboFramesStorage}
          onChange={(jumboFramesStorage) => updateNetwork({ jumboFramesStorage })}
        />
      </FormSection>

      {network.stack === 'sdn' && <SdnSection />}

      <details className="group rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4">
          <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
          <span className="text-sm font-semibold">Advanced: addressing & VLANs</span>
          <span className="ml-auto text-xs text-slate-600 dark:text-slate-400">
            Used for generated configs
          </span>
        </summary>
        <div className="flex flex-col gap-5 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Default gateway">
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
            <Field label="DNS server">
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
            <Field label="DNS domain" hint="home.arpa is reserved for home networks (RFC 8375).">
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
              label="Hostname prefix"
              hint={`Nodes: ${a.nodeNamePrefix}1 … ${a.nodeNamePrefix}${d.nodeCount}`}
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
              label="First host address"
              hint={`Node IPs end in .${a.firstHostId}${d.nodeCount > 1 ? ` – .${lastHost}` : ''} in every subnet.`}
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
                  <th className="w-32 pb-2 font-medium">Traffic</th>
                  <th className="w-28 pb-2 font-medium">VLAN ID</th>
                  <th className="pb-2 font-medium">Subnet</th>
                </tr>
              </thead>
              <tbody>
                {TRAFFIC_ROLES.map((role) => (
                  <tr key={role} className="align-top">
                    <td className="py-1 pr-3 whitespace-nowrap">{TRAFFIC_ROLE_LABEL[role]}</td>
                    <td className="py-1 pr-3">
                      <ValidatedInput
                        value={a.vlans[role].id}
                        parse={parseVlanId}
                        format={formatVlanId}
                        onCommit={(id) => updateVlan(role, { id })}
                        placeholder="untagged"
                        ariaLabel={`${TRAFFIC_ROLE_LABEL[role]} VLAN ID`}
                        mono
                      />
                    </td>
                    <td className="py-1">
                      <ValidatedInput
                        value={a.vlans[role].subnet}
                        parse={parseSubnet}
                        onCommit={(subnet) => updateVlan(role, { subnet })}
                        ariaLabel={`${TRAFFIC_ROLE_LABEL[role]} subnet`}
                        mono
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Leave the VLAN ID empty for untagged traffic. Roles that end up on a dedicated NIC
              ignore the VLAN ID.
            </p>
          </div>
        </div>
      </details>
    </>
  );
}
