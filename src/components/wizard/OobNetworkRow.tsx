import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { OobSchema } from '../../model/schema.ts';
import { onlyForMaintenance } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedBy } from './RoutedBy.tsx';
import { useVlanColor } from './useVlanColor.ts';

const parseSubnet = zodParser(OobSchema.shape.subnet);
const link =
  'cursor-pointer text-left text-sm underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400';

/** The network of the management controllers; where they are plugged in is at the switches. */
export function OobNetworkRow() {
  const t = useT();
  const n = t.wizard.network;
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateNetwork);
  const { oob } = config.network;
  const color = useVlanColor(onlyForMaintenance(config) ? null : oob.vlan);
  const where = (label: string) => (
    <button
      type="button"
      className={link}
      onClick={() => goToField('network', 'network.oob.placement')}
    >
      {label}
    </button>
  );
  if (oob.placement === 'none')
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-slate-600 dark:text-slate-400">{n.oobNone}</span>
        {where(n.oobPlan)}
      </p>
    );
  return (
    <NetworkLine
      name={n.oobNetwork}
      color={color}
      vlan={
        onlyForMaintenance(config) ? (
          // Its switch carries nothing else.
          <span
            className="text-xs text-slate-600 dark:text-slate-400"
            data-field="network.oob.vlan"
          >
            {n.untagged}
          </span>
        ) : (
          <div data-field="network.oob.vlan">
            <ValidatedInput
              value={oob.vlan}
              parse={parseVlanId}
              format={formatVlanId}
              onCommit={(vlan) => update({ oob: { ...oob, vlan } })}
              placeholder={n.untagged}
              ariaLabel={n.vlanIdAria(n.oobTitle)}
              mono
            />
          </div>
        )
      }
      subnet={
        <div data-field="network.oob.subnet">
          <ValidatedInput
            value={oob.subnet}
            parse={parseSubnet}
            onCommit={(subnet) => update({ oob: { ...oob, subnet } })}
            ariaLabel={n.subnetAria(n.oobTitle)}
            mono
          />
        </div>
      }
      routed={<RoutedBy of="oob" name={n.oobTitle} />}
    />
  );
}
