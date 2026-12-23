import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import { containsIp } from '../../lib/ipv4.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { OobSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseOobSubnet = zodParser(OobSchema.shape.subnet);

/** “Remote maintenance”: where the management controllers of the servers are connected. */
export function OobSection() {
  const config = useProject((s) => s.config);
  const { oob } = config.network;
  const updateNetwork = useProject((s) => s.updateNetwork);
  const n = useT().wizard.network;
  const { outcomes } = useOutcomes();
  // Those outside the subnet do not count, as after a change of it.
  const own = allNodes(config).flatMap((node) => {
    const ip = oob.addresses?.[String(node.index)];
    return ip && containsIp(oob.subnet, ip) ? [`${node.hostname} ${ip}`] : [];
  });
  return (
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
      {oob.placement !== 'none' && own.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span>
            {n.oobOwn} <span className="font-mono">{own.join(', ')}</span>
          </span>
          <Button
            variant="ghost"
            onClick={() => updateNetwork({ oob: { ...oob, addresses: undefined } })}
          >
            {n.oobCount}
          </Button>
        </p>
      )}
      <Outcomes items={outcomes.oob} />
    </FormSection>
  );
}
