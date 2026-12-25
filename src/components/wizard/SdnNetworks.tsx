import { Plus, Trash2 } from 'lucide-react';
import { useId, useMemo } from 'react';
import {
  SDN_ZONE_LABEL,
  planSdn,
  routesOnNode,
  sdnProblems,
  type SdnProblem,
} from '../../engine/sdnGenerator.ts';
import { usesVni } from '../../engine/networkGenerator.ts';
import { useT } from '../../i18n/index.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { hostIp } from '../../lib/ipv4.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import {
  MAX_VNETS,
  MAX_VNI,
  SDN_ZONE_TYPES,
  SdnIdSchema,
  SdnSchema,
  VnetSchema,
  type SdnZoneType,
  type Vnet,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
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
const peerSchema = SdnSchema.shape.corePeers;
/** Core router addresses: a comma- or space-separated list; empty = none. */
function parsePeers(text: string, error: string): ParseResult<string[]> {
  const list = text.split(/[\s,;]+/).filter(Boolean);
  const r = peerSchema.safeParse(list);
  return r.success ? { ok: true, value: [...new Set(r.data)] } : { ok: false, error };
}

/** The networks of the VMs with Proxmox SDN: the VNets, and the zone they are in. */
export function SdnNetworks() {
  const config = useProject((s) => s.config);
  const updateSdn = useProject((s) => s.updateSdn);
  const addVnet = useProject((s) => s.addVnet);
  const plan = useNetworkPlan();
  const sdn = config.network.sdn;
  const sdnPlan = useMemo(() => planSdn(config, plan), [config, plan]);
  const problems = useMemo(() => sdnProblems(config, plan), [config, plan]);
  const t = useT();
  const s = t.wizard.sdn;

  return (
    <div data-field="network.sdn" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">{s.vnets}</h3>
        {sdn.vnets.length === 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-400">{s.noVnets}</p>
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
            {s.addVnet}
          </Button>
        </div>
      </div>

      {problems.some((p) => !p.vnet) && (
        <Callout>
          {problems
            .filter((p) => !p.vnet)
            .map((p) => t.rules.network.sdnProblem(p.text))
            .join('; ')}
        </Callout>
      )}
      <Fold
        title={s.zoneTitle}
        text={`${SDN_ZONE_LABEL[sdn.zoneType]} · ${sdn.zoneId}`}
        startsOpen={sdn.zoneType !== 'vlan'}
      >
        <Segmented
          label={s.zoneType}
          variant="cards"
          columns={4}
          value={sdn.zoneType}
          onChange={(zoneType) => updateSdn({ zoneType })}
          options={SDN_ZONE_TYPES.map((z) => ({
            value: z,
            label: SDN_ZONE_LABEL[z],
            description: s.zoneDescription[z],
            badge: z === 'vlan' ? s.recommended : undefined,
          }))}
        />

        <div className="grid gap-5 sm:grid-cols-3">
          <Field label={s.zoneId} hint={s.zoneIdHint}>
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
              <Field label={s.asn} hint={s.asnHint}>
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
              <Field label={s.vrfVni} hint={s.vrfVniHint}>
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
        {sdn.zoneType === 'evpn' && (
          <div className="grid gap-5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field field="network.sdn.corePeers" label={s.corePeers} hint={s.corePeersHint}>
                {(id, hint) => (
                  <ValidatedInput
                    id={id}
                    describedBy={hint}
                    value={sdn.corePeers}
                    parse={(text) => parsePeers(text, s.corePeersError)}
                    format={(peers) => peers.join(', ')}
                    onCommit={(corePeers) => updateSdn({ corePeers })}
                    placeholder="10.10.10.2, 10.10.10.3"
                    mono
                  />
                )}
              </Field>
            </div>
            {sdn.corePeers.length > 0 && (
              <Field label={s.coreAsn} hint={s.coreAsnHint}>
                {(id, hint) => (
                  <ValidatedInput
                    id={id}
                    describedBy={hint}
                    value={sdn.coreAsn}
                    parse={parseAsn}
                    onCommit={(coreAsn) => updateSdn({ coreAsn })}
                    mono
                  />
                )}
              </Field>
            )}
          </div>
        )}

        {sdnPlan && (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {sdnPlan.type === 'vlan' && (
              <>
                {s.vlanBefore}
                <code translate="no">{sdnPlan.bridge}</code>
                {s.vlanAfter}
              </>
            )}
            {usesVni(sdnPlan.type) && (
              <>
                {s.tunnelsBefore}
                <code translate="no">{sdnPlan.peers.join(', ')}</code>
                {s.tunnelsMtu}
                <strong>{sdnPlan.mtu}</strong>
                {s.tunnelsEnd}
                {sdnPlan.type === 'evpn' && s.exitNodes(sdnPlan.exitNodes.join(', '))}
              </>
            )}
            {sdnPlan.type === 'simple' && s.simpleNote}
          </p>
        )}
      </Fold>
    </div>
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
  const t = useT();
  const s = t.wizard.sdn;
  const update = (patch: Partial<Vnet>) => updateVnet(index, patch);
  const vni = usesVni(zoneType);
  const parseTag = useMemo(
    () => (vni ? intParser(1, MAX_VNI, 'VNI') : intParser(1, 4094, 'VLAN tag')),
    [vni],
  );
  const cell = 'flex flex-col gap-1';
  const head = 'text-xs text-slate-600 dark:text-slate-400';

  return (
    <li className="@container bg-white dark:bg-slate-900 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="grid grid-cols-2 gap-3 @md:grid-cols-[10rem_1fr_6rem] @3xl:grid-cols-[7rem_1fr_6rem_10rem_9rem_auto]">
        <div className={cell}>
          <label htmlFor={`${base}-id`} className={head}>
            {s.vnetId}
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
            {s.vnetDescription}
          </label>
          <ValidatedInput
            id={`${base}-alias`}
            value={vnet.alias}
            parse={parseAlias}
            onCommit={(alias) => update({ alias })}
            placeholder={s.aliasPlaceholder}
          />
        </div>
        {zoneType !== 'simple' ? (
          <div className={cell}>
            <label htmlFor={`${base}-tag`} className={head}>
              {vni ? s.vni : s.vlanTag}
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
            {s.subnetOptional}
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
            {routesOnNode(zoneType) ? s.gateway : s.gatewayIpamOnly}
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
            aria-label={s.removeVnetAria(index + 1)}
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
              {t.rules.network.sdnProblem(p.text)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
