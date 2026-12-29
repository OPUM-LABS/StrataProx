import { useMemo } from 'react';
import { SDN_ZONE_LABEL, planSdn, sdnProblems } from '../../engine/sdnGenerator.ts';
import { usesVni } from '../../engine/networkGenerator.ts';
import { useT } from '../../i18n/index.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { intParser, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { MAX_VNI, SDN_ZONE_TYPES, SdnIdSchema, SdnSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Callout } from './Callout.tsx';

const parseId = zodParser(SdnIdSchema);

const parseAsn = intParser(1, 4_294_967_295, 'AS number');
const parseVni = intParser(1, MAX_VNI, 'VNI');
const peerSchema = SdnSchema.shape.corePeers;
/** Core router addresses: a comma- or space-separated list; empty = none. */
function parsePeers(text: string, error: string): ParseResult<string[]> {
  const list = text.split(/[\s,;]+/).filter(Boolean);
  const r = peerSchema.safeParse(list);
  return r.success ? { ok: true, value: [...new Set(r.data)] } : { ok: false, error };
}

/** The zone of Proxmox SDN that carries the networks of the VMs; those are in the table above. */
export function SdnZone() {
  const config = useProject((s) => s.config);
  const updateSdn = useProject((s) => s.updateSdn);
  const plan = useNetworkPlan();
  const sdn = config.network.sdn;
  const sdnPlan = useMemo(() => planSdn(config, plan), [config, plan]);
  const problems = useMemo(() => sdnProblems(config, plan), [config, plan]);
  const t = useT();
  const s = t.wizard.sdn;

  return (
    <>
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
    </>
  );
}
