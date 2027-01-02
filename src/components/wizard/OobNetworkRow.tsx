// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { oobCollision } from '../../engine/networks.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { OobSchema } from '../../model/schema.ts';
import { onlyForMaintenance } from '../../model/switches.ts';
import { inManagement, sharesAddressesOnly, withManagementNet } from '../../model/maintenance.ts'; // prettier-ignore
import { withOwnMaintenanceNet } from '../../engine/networks.ts';
import { withWaysKept } from '../../engine/plugIn.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { RoutedField, VlanField } from './NetworkFields.tsx';
import { SubnetField } from './SubnetField.tsx';
import { NetworkLine } from './NetworkLine.tsx';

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
  const change = useProject((s) => s.changeSwitches);
  const role = t.common.labels.trafficRole;
  const x = t.wizard.ipPlan.table;
  /** A switch for it alone needs a cable to the others then. */
  const toManagement = () => change((c) => withWaysKept(c, withManagementNet(c)));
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
      >
        <Button className="w-fit self-end" data-field="network.oob.uses" onClick={toManagement}>
          {n.oobUseManagement}
        </Button>
      </NetworkLine>
    );
  if (inManagement(config))
    return (
      <NetworkLine row="oob" name={n.oobNetwork} note={`${x.usesOf} ${role.management}`}>
        <div data-field="network.oob.uses">
          <Button
            className="w-fit"
            aria-label={`${x.own}: ${n.oobNetwork}`}
            onClick={() => change(withOwnMaintenanceNet)}
          >
            {x.own}
          </Button>
        </div>
      </NetworkLine>
    );
  const sameNet = sharesAddressesOnly(config);
  return (
    <NetworkLine
      row="oob"
      name={n.oobNetwork}
      vlan={alone || oob.vlan === null ? n.untagged : String(oob.vlan)}
      color={alone ? null : oob.vlan}
      subnet={oob.subnet}
      routed={'oob'}
      linked
      alert={
        sameNet ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm dark:bg-red-500/10"
          >
            <span className="min-w-48 flex-1">{n.oobSame}</span>
            <Button onClick={toManagement}>{n.oobUseManagement}</Button>
          </div>
        ) : (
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
      <SubnetField
        of={n.oobTitle}
        field="network.oob.subnet"
        value={oob.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => update({ oob: { ...oob, subnet } })}
      />
      <RoutedField of="oob" name={n.oobTitle} />
      <Button className="w-fit self-end" data-field="network.oob.uses" onClick={toManagement}>
        {n.oobUseManagement}
      </Button>
    </NetworkLine>
  );
}
