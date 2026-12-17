import { Plus, Trash2 } from 'lucide-react';
import { useId, useMemo } from 'react';
import {
  SDN_ZONE_LABEL,
  planSdn,
  routesOnNode,
  sdnProblems,
  type SdnProblem,
  usesVni,
} from '../../engine/sdnGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { hostIp } from '../../lib/ipv4.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import {
  MAX_VNETS,
  MAX_VNI,
  SDN_ZONE_TYPES,
  SdnIdSchema,
  VnetSchema,
  type SdnZoneType,
  type Vnet,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Callout } from './Callout.tsx';

const parseId = zodParser(SdnIdSchema);
const parseAlias = zodParser(VnetSchema.shape.alias);
const parseSubnet = zodParser(VnetSchema.shape.subnet);
const parseGateway = zodParser(VnetSchema.shape.gateway);

function intParser(min: number, max: number, what: string) {
  return (text: string): ParseResult<number> => {
    const t = text.trim();
    if (!/^\d+$/.test(t)) return { ok: false, error: `${what} must be a whole number` };
    const n = Number(t);
    return n < min || n > max
      ? { ok: false, error: `${what} must be between ${min} and ${max}` }
      : { ok: true, value: n };
  };
}
const parseAsn = intParser(1, 4_294_967_295, 'AS number');
const parseVni = intParser(1, MAX_VNI, 'VNI');

const ZONE_DESCRIPTION: Record<SdnZoneType, string> = {
  vlan: 'Tags guest traffic with 802.1Q VLANs on the VM bridge. Simplest choice when the switches carry the VLANs.',
  vxlan:
    'Layer-2 tunnels between the nodes over the existing network; no switch VLANs needed. Guests need a 50-byte smaller MTU.',
  evpn: 'VXLAN plus BGP-EVPN: routed VNets with an anycast gateway on every node. For larger multi-tenant setups.',
  simple:
    'An isolated bridge per node with optional SNAT. No cross-node traffic — for labs and single hosts.',
};

export function SdnSection() {
  const config = useProject((s) => s.config);
  const updateSdn = useProject((s) => s.updateSdn);
  const addVnet = useProject((s) => s.addVnet);
  const plan = useNetworkPlan();
  const sdn = config.network.sdn;
  const sdnPlan = useMemo(() => planSdn(config, plan), [config, plan]);
  const problems = useMemo(() => sdnProblems(config, plan), [config, plan]);

  return (
    <FormSection
      field="network.sdn"
      title="SDN zone & VNets"
      description="Guest networks managed cluster-wide by Proxmox SDN. The commands are generated in the Config preview."
    >
      <Segmented
        label="Zone type"
        variant="cards"
        columns={4}
        value={sdn.zoneType}
        onChange={(zoneType) => updateSdn({ zoneType })}
        options={SDN_ZONE_TYPES.map((t) => ({
          value: t,
          label: SDN_ZONE_LABEL[t],
          description: ZONE_DESCRIPTION[t],
          badge: t === 'vlan' ? 'Recommended' : undefined,
        }))}
      />

      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Zone ID" hint="Up to 8 lowercase letters/digits.">
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={sdn.zoneId}
              parse={parseId}
              onCommit={(zoneId) => updateSdn({ zoneId })}
              mono
            />
          )}
        </Field>
        {sdn.zoneType === 'evpn' && (
          <>
            <Field label="BGP AS number" hint="Private range 64512–65534 or 4200000000+.">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={sdn.evpnAsn}
                  parse={parseAsn}
                  onCommit={(evpnAsn) => updateSdn({ evpnAsn })}
                  mono
                />
              )}
            </Field>
            <Field label="VRF VNI" hint="Routes between the VNets; must differ from VNet VNIs.">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={sdn.evpnVrfVni}
                  parse={parseVni}
                  onCommit={(evpnVrfVni) => updateSdn({ evpnVrfVni })}
                  mono
                />
              )}
            </Field>
          </>
        )}
      </div>

      {sdnPlan && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {sdnPlan.type === 'vlan' && (
            <>
              VNets are created on <code translate="no">{sdnPlan.bridge}</code>; allow their VLAN
              tags on the switch ports.
            </>
          )}
          {usesVni(sdnPlan.type) && (
            <>
              Tunnels run between the management addresses{' '}
              <code translate="no">{sdnPlan.peers.join(', ')}</code>; guest MTU{' '}
              <strong>{sdnPlan.mtu}</strong>.
              {sdnPlan.type === 'evpn' &&
                ` Exit nodes: ${sdnPlan.exitNodes.join(', ')} (route traffic out of the overlay).`}
            </>
          )}
          {sdnPlan.type === 'simple' &&
            'Each node gets its own isolated bridge; the gateway lives on the node itself.'}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-slate-700 dark:text-slate-200">VNets</h3>
        {sdn.vnets.length === 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No VNets yet — add one for each guest network.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {sdn.vnets.map((v, i) => (
            <VnetRow
              key={i}
              index={i}
              vnet={v}
              zoneType={sdn.zoneType}
              problems={problems.filter((p) => p.vnet === v.id)}
            />
          ))}
        </ul>
        <div>
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => addVnet()}
            disabled={sdn.vnets.length >= MAX_VNETS}
          >
            Add VNet
          </Button>
        </div>
      </div>

      {problems.some((p) => !p.vnet) && (
        <Callout>
          {problems
            .filter((p) => !p.vnet)
            .map((p) => p.message)
            .join('; ')}
        </Callout>
      )}
    </FormSection>
  );
}

function VnetRow({
  index,
  vnet,
  zoneType,
  problems,
}: {
  index: number;
  vnet: Vnet;
  zoneType: SdnZoneType;
  problems: SdnProblem[];
}) {
  const updateVnet = useProject((s) => s.updateVnet);
  const removeVnet = useProject((s) => s.removeVnet);
  const base = useId();
  const update = (patch: Partial<Vnet>) => updateVnet(index, patch);
  const vni = usesVni(zoneType);
  const parseTag = useMemo(
    () => (vni ? intParser(1, MAX_VNI, 'VNI') : intParser(1, 4094, 'VLAN tag')),
    [vni],
  );
  const label = (s: string) => `${s} of VNet ${index + 1}`;
  const cell = 'flex flex-col gap-1';
  const head = 'text-xs text-slate-600 dark:text-slate-400';

  return (
    <li className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[7rem_1fr_6rem] lg:grid-cols-[7rem_1fr_6rem_10rem_9rem_auto]">
        <div className={cell}>
          <label htmlFor={`${base}-id`} className={head}>
            VNet ID
          </label>
          <ValidatedInput
            id={`${base}-id`}
            value={vnet.id}
            parse={parseId}
            onCommit={(id) => update({ id })}
            mono
          />
        </div>
        <div className={cell}>
          <label htmlFor={`${base}-alias`} className={head}>
            Description
          </label>
          <ValidatedInput
            id={`${base}-alias`}
            value={vnet.alias}
            parse={parseAlias}
            onCommit={(alias) => update({ alias })}
            placeholder="Servers"
          />
        </div>
        {zoneType !== 'simple' ? (
          <div className={cell}>
            <label htmlFor={`${base}-tag`} className={head}>
              {vni ? 'VNI' : 'VLAN tag'}
            </label>
            <ValidatedInput
              id={`${base}-tag`}
              value={vnet.tag}
              parse={parseTag}
              onCommit={(tag) => update({ tag })}
              mono
            />
          </div>
        ) : (
          <div />
        )}
        <div className={cell}>
          <label htmlFor={`${base}-subnet`} className={head}>
            Subnet (optional)
          </label>
          <ValidatedInput
            id={`${base}-subnet`}
            value={vnet.subnet}
            parse={parseSubnet}
            onCommit={(subnet) => update({ subnet })}
            placeholder="10.20.0.0/24"
            mono
          />
        </div>
        <div className={cell}>
          <label htmlFor={`${base}-gw`} className={head}>
            Gateway{routesOnNode(zoneType) ? '' : ' (IPAM only)'}
          </label>
          <ValidatedInput
            id={`${base}-gw`}
            value={vnet.gateway}
            parse={parseGateway}
            onCommit={(gateway) => update({ gateway })}
            placeholder={(vnet.subnet && hostIp(vnet.subnet, 1)) || '10.20.0.1'}
            mono
          />
        </div>
        <div className="flex items-end justify-end gap-3">
          {routesOnNode(zoneType) && (
            <label className="flex items-center gap-1.5 pb-2 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={vnet.snat}
                onChange={(e) => update({ snat: e.target.checked })}
                className="h-4 w-4 accent-accent-500"
              />
              SNAT
            </label>
          )}
          <Button
            variant="ghost"
            aria-label={label('Remove')}
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => removeVnet(index)}
          />
        </div>
      </div>
      {problems.length > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5 text-xs">
          {problems.map((p) => (
            <li
              key={p.message}
              className={
                p.severity === 'critical'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-amber-800 dark:text-amber-400'
              }
            >
              {p.message}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
