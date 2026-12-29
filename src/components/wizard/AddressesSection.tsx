import { addressRange, allNodes, ownAddresses } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { containsIp, hostIp, ipToInt, parseCidr } from '../../lib/ipv4.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { without } from '../../lib/records.ts';
import { MAX_NODES, NetworkSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceAddresses } from './DeviceAddresses.tsx';
import { OwnServers } from './OwnServers.tsx';

const parseIp = zodParser(NetworkSchema.shape.addressing.shape.gateway);
/** So many servers have to fit behind the first one. */
const LAST = 254 - MAX_NODES;

/** “Addresses”: which one each server and device has in the networks above. */
export function AddressesSection() {
  const t = useT();
  const n = t.wizard.network;
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateAddressing);
  const plan = useNetworkPlan();
  const a = config.network.addressing;
  const { subnet } = a.vlans.management;
  const servers = allNodes(config);
  const last = `.${a.firstHostId}${servers.length > 1 && !a.own && !a.hostIds ? ` – .${a.firstHostId + servers.length - 1}` : ''}`;
  const parse = (text: string): ParseResult<string> => {
    const ip = parseIp(text);
    if (!ip.ok) return ip;
    const id = containsIp(subnet, ip.value) ? ipToInt(ip.value) - parseCidr(subnet).network : 0;
    return id >= 1 && id <= LAST
      ? ip
      : { ok: false, error: n.firstHostWrong(hostIp(subnet, 1) ?? '', hostIp(subnet, LAST) ?? '') };
  };
  const ownRows = servers
    .filter((x) => x.own)
    .map((x) => ({
      node: x.index,
      host: x.hostname,
      lines: ownAddresses(config, plan, x).map(
        (y) => `${y.roles.map((q) => t.common.labels.trafficRole[q]).join(', ')}: ${y.address}`,
      ),
    }))
    .filter((x) => x.lines.length > 0);
  return (
    <FormSection
      id="addresses"
      title={t.wizard.guide.titles.addresses}
      question={t.wizard.guide.questions.addresses}
    >
      <SubPanel
        title={t.wizard.names.servers}
        meta={
          <span className="font-mono text-xs">
            {addressRange(config, plan, 'management') ?? ''}
          </span>
        }
      >
        <PanelRow note={n.firstHostHint(last)} always>
          <Field field="network.addressing.firstHostId" label={n.firstHost}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={hostIp(subnet, a.firstHostId) ?? ''}
                parse={parse}
                onCommit={(ip) => update({ firstHostId: ipToInt(ip) - parseCidr(subnet).network })}
                mono
              />
            )}
          </Field>
        </PanelRow>
      </SubPanel>
      <OwnServers
        title={t.wizard.ownServers.addresses}
        note={t.wizard.ownServers.addressesNote}
        field="network.addressing.own"
        rows={ownRows}
        onReset={(node) => update({ own: without(a.own, node) })}
      />
      <DeviceAddresses />
    </FormSection>
  );
}
