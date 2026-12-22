import { useMemo } from 'react';
import { without } from '../../lib/records.ts';
import { OwnServers } from './OwnServers.tsx';
import { addressRange, allNodes, ownAddresses } from '../../engine/networkRenderer.ts';
import { planDevices } from '../../engine/addressPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { networkCidr } from '../../lib/ipv4.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { derive } from '../../model/derive.ts';
import {
  DeviceAddressSchema,
  MAX_NODES,
  NetworkSchema,
  TRAFFIC_ROLES,
  VlanSchema,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const A = NetworkSchema.shape.addressing.shape;
const parseIp = zodParser(A.gateway);
const parseSubnet = zodParser(VlanSchema.shape.subnet);
const parseDevice = zodParser(DeviceAddressSchema);

/** “IP plan”: networks, servers, and every other device that needs an address. */
export function IpPlanSection() {
  const t = useT();
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const updateAddressing = useProject((s) => s.updateAddressing);
  const plan = useNetworkPlan();
  const a = config.network.addressing;
  const n = t.wizard.network;
  const p = t.wizard.ipPlan;
  const count = derive(config).nodeCount;
  const lastHost = a.firstHostId + count - 1;
  const range = addressRange(config, plan, 'management');
  const devices = useMemo(() => planDevices(config, plan, locale), [config, plan, locale]);

  return (
    <FormSection id="addressing" title={p.title} question={p.question} description={p.description}>
      <SubPanel title={p.networks} field="network.addressing.networks">
        <PanelRow>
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
        </PanelRow>
        <PanelRow cols={1} note={n.vlanTableNote}>
          <VlanTable />
        </PanelRow>
      </SubPanel>

      <SubPanel title={p.servers}>
        <PanelRow note={range && p.serverRange(range)}>
          <Field
            field="network.addressing.firstHostId"
            label={n.firstHost}
            hint={n.firstHostHint(
              `.${a.firstHostId}${count > 1 && !a.own && !a.hostIds ? ` – .${lastHost}` : ''}`,
            )}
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
        </PanelRow>
      </SubPanel>

      <OwnServers
        title={t.wizard.ownServers.addresses}
        note={t.wizard.ownServers.addressesNote}
        field="network.addressing.own"
        rows={allNodes(config)
          .filter((node) => node.own)
          .map((node) => ({
            node: node.index,
            host: node.hostname,
            lines: ownAddresses(config, plan, node).map(
              (x) =>
                `${x.roles.map((r) => t.common.labels.trafficRole[r]).join(', ')}: ${x.address}`,
            ),
          }))
          .filter((r) => r.lines.length > 0)}
        onReset={(node) => updateAddressing({ own: without(a.own, node) })}
      />

      {devices.length > 0 && <DevicesPanel devices={devices} />}
    </FormSection>
  );
}

function VlanTable() {
  const t = useT();
  const n = t.wizard.network;
  const roleLabel = t.common.labels.trafficRole;
  const vlans = useProject((s) => s.config.network.addressing.vlans);
  const updateVlan = useProject((s) => s.updateVlan);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const { stack, sdn, oneCorosyncLink } = useProject((s) => s.config.network);
  const mode = useProject((s) => s.config.meta.mode);
  return (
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
              {role === 'corosync1' && oneCorosyncLink ? (
                <td colSpan={2} className="py-2.5">
                  {n.oneCorosync}{' '}
                  <button
                    type="button"
                    className="text-left underline underline-offset-2 hover:text-accent-700 dark:hover:text-accent-400"
                    onClick={() => updateNetwork({ oneCorosyncLink: undefined })}
                  >
                    {n.addCorosync}
                  </button>
                </td>
              ) : role === 'vm' && stack === 'sdn' ? (
                // The VNets are the VM networks; the values here wait for a plan without SDN.
                <>
                  <td translate="no" className="py-2.5 pr-3 font-mono">
                    {(sdn.zoneType === 'vlan' && sdn.vnets.map((v) => v.tag).join(', ')) || '—'}
                  </td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      className="text-left underline underline-offset-2 hover:text-accent-700 dark:hover:text-accent-400"
                      onClick={() => goToField('network', 'network.sdn', mode)}
                    >
                      {t.wizard.ipPlan.vnetsDefine}
                    </button>
                  </td>
                </>
              ) : (
                <>
                  <td className="py-1 pr-3">
                    <ValidatedInput
                      value={vlans[role].id}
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
                      value={vlans[role].subnet}
                      parse={parseSubnet}
                      onCommit={(subnet) => updateVlan(role, { subnet })}
                      ariaLabel={n.subnetAria(roleLabel[role])}
                      mono
                    />
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DevicesPanel({ devices }: { devices: ReturnType<typeof planDevices> }) {
  const t = useT();
  const p = t.wizard.ipPlan;
  const setAddresses = useProject((s) => s.setDeviceAddresses);
  const open = devices.flatMap((d) =>
    d.suggestion ? [{ ref: d.ref, address: d.suggestion }] : [],
  );
  return (
    <SubPanel title={p.devices} field="network.addressing.devices">
      <PanelRow
        cols={1}
        note={open.length > 0 ? `${p.suggestionNote} ${p.devicesNote}` : p.devicesNote}
      >
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                <th className="pb-2 font-medium">{p.colDevice}</th>
                <th className="hidden w-36 pb-2 font-medium sm:table-cell">{p.colNetwork}</th>
                <th className="w-44 pb-2 font-medium sm:w-52">{p.colAddress}</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.key} className="align-top">
                  <td className="py-2.5 pr-3">{d.label}</td>
                  <td className="hidden py-2.5 pr-3 text-xs text-slate-600 sm:table-cell dark:text-slate-400">
                    {d.network ? (
                      <>
                        {t.common.labels.trafficRole[d.network.role]}
                        <span translate="no" className="block font-mono">
                          {networkCidr(d.network.subnet)}
                        </span>
                      </>
                    ) : (
                      t.engine.network.ipPlan.elsewhere
                    )}
                  </td>
                  <td className="py-1">
                    <ValidatedInput
                      value={d.address}
                      parse={parseDevice}
                      onCommit={(address) => setAddresses([{ ref: d.ref, address }])}
                      placeholder={d.suggestion ? p.suggestion(d.suggestion) : undefined}
                      ariaLabel={p.addressAria(d.label)}
                      mono
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {open.length > 0 && (
          <Button className="w-fit" onClick={() => setAddresses(open)}>
            {p.useSuggestions(open.length)}
          </Button>
        )}
      </PanelRow>
    </SubPanel>
  );
}
