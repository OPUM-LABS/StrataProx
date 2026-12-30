import { oobCollision } from '../../engine/networks.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { OobSchema } from '../../model/schema.ts';
import { onlyForMaintenance } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { RoutedField, TextField, VlanField } from './NetworkFields.tsx';
import { NetworkLine } from './NetworkLine.tsx';
import { RoutedText } from './RoutedBy.tsx';

const parseSubnet = zodParser(OobSchema.shape.subnet);
const link =
  'cursor-pointer text-left underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400';

/** The network of the management controllers; where they are plugged in is at the switches. */
export function OobNetworkRow() {
  const t = useT();
  const n = t.wizard.network;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const update = useProject((s) => s.updateNetwork);
  const { oob } = config.network;
  const alone = onlyForMaintenance(config);
  const other = oobCollision(config, plan, locale);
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
      <NetworkLine
        row="oob"
        name={n.oobNetwork}
        note={
          <>
            {n.oobNone} {where(n.oobPlan)}
          </>
        }
      />
    );
  return (
    <NetworkLine
      row="oob"
      name={n.oobNetwork}
      vlan={alone || oob.vlan === null ? n.untagged : String(oob.vlan)}
      color={alone ? null : oob.vlan}
      subnet={oob.subnet}
      routed={<RoutedText of="oob" />}
      linked
      alert={
        other && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-500/10"
          >
            <span className="min-w-48 flex-1">
              {t.wizard.ipPlan.table.sameVlan(other.name, other.vlan)}
            </span>
            <Button onClick={() => update({ oob: { ...oob, vlan: other.free } })}>
              {t.wizard.ipPlan.table.useVlan(other.free)}
            </Button>
          </div>
        )
      }
    >
      {alone ? (
        // Its switch carries nothing else.
        <div className="flex flex-col gap-1.5 text-sm" data-field="network.oob.vlan">
          <span className="font-medium text-slate-700 dark:text-slate-200">{n.colVlanId}</span>
          <span className="py-1.5 text-slate-600 dark:text-slate-400">{n.untagged}</span>
        </div>
      ) : (
        <VlanField
          of={n.oobTitle}
          field="network.oob.vlan"
          vlan={oob.vlan}
          value={oob.vlan}
          parse={parseVlanId}
          format={formatVlanId}
          onCommit={(vlan) => update({ oob: { ...oob, vlan } })}
          placeholder={n.untagged}
        />
      )}
      <TextField
        label={n.colSubnet}
        of={n.oobTitle}
        field="network.oob.subnet"
        value={oob.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => update({ oob: { ...oob, subnet } })}
        mono
      />
      <RoutedField of="oob" name={n.oobTitle} />
    </NetworkLine>
  );
}
