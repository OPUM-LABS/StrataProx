import { useT } from '../../i18n/index.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { OobSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useOutcomes } from './useOutcomes.ts';

const parseOobSubnet = zodParser(OobSchema.shape.subnet);

/** “Remote maintenance”: where the management controllers of the servers are connected. */
export function OobSection() {
  const { oob } = useProject((s) => s.config.network);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const n = useT().wizard.network;
  const { outcomes } = useOutcomes();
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
      <Outcomes items={outcomes.oob} />
    </FormSection>
  );
}
