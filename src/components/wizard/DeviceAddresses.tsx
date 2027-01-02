// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  deviceField,
  networkName,
  placeOf,
  planDevices,
  type PlanDevice,
} from '../../engine/addressPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser, type ParseResult } from '../../lib/parsers.ts';
import { OwnDeviceSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { AddressLine } from './AddressLine.tsx';
import { parseDevice } from './parseDevice.ts';

const parseText = zodParser(OwnDeviceSchema.shape.name);

/** Every device beside the servers that needs an address, and those somebody added. */
export function DeviceAddresses() {
  const t = useT();
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const planned = useMemo(() => planDevices(config, plan, locale), [config, plan, locale]);
  /** The copy elsewhere is listed for its address; emptied to enter another one, it has to stay. */
  const [away, setAway] = useState<PlanDevice | null>(null);
  const offsite = planned.find((d) => d.ref.kind === 'offsite');
  if (offsite && offsite !== away) setAway(offsite);
  const devices = !offsite && away && config.backup.offsiteCopy ? [...planned, { ...away, address: '' }] : planned; // prettier-ignore
  const p = t.wizard.ipPlan;
  const setAddresses = useProject((s) => s.setDeviceAddresses);
  const open = devices.flatMap((d) =>
    d.suggestion ? [{ ref: d.ref, address: d.suggestion }] : [],
  );
  if (devices.length === 0)
    return (
      <li className="py-2 text-xs text-slate-600 dark:text-slate-400">
        {t.wizard.addressTable.none}
      </li>
    );
  return (
    <>
      {devices.map((d) => (
        <li key={d.key} className="py-2">
          <DeviceLine device={d} />
        </li>
      ))}
      {open.length > 0 && (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
          <Button onClick={() => setAddresses(open)}>{p.useSuggestions(open.length)}</Button>
          <span className="min-w-48 flex-1 text-xs text-slate-600 dark:text-slate-400">
            {p.suggestionNote}
          </span>
        </li>
      )}
    </>
  );
}

function DeviceLine({ device: d }: { device: PlanDevice }) {
  const t = useT();
  const x = t.wizard.addressTable;
  const p = t.wizard.ipPlan;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const setAddresses = useProject((s) => s.setDeviceAddresses);
  const rename = useProject((s) => s.renameDevice);
  const remove = useProject((s) => s.removeDevice);
  const list = config.network.devices;
  const own = d.ref.kind === 'own' ? list?.find((o) => o.id === d.key) : undefined;
  const parseName = (text: string): ParseResult<string> => {
    const r = parseText(text);
    return r.ok && !r.value ? { ok: false, error: x.nameNeeded } : r;
  };
  const place = placeOf(config, plan, d);
  const network =
    own && !d.address
      ? x.open
      : place.network === 'oob'
        ? t.wizard.network.oobNetwork
        : networkName(place, locale);
  return (
    <AddressLine
      name={
        own && !own.device ? (
          <ValidatedInput
            value={own.name}
            parse={parseName}
            onCommit={(name) => rename(own.id, name)}
            ariaLabel={x.nameAria(d.label)}
          />
        ) : (
          d.label
        )
      }
      network={network}
      address={
        <div data-field={deviceField(d.key)}>
          <ValidatedInput
            value={d.address}
            parse={parseDevice}
            onCommit={(address) => setAddresses([{ ref: d.ref, address }])}
            placeholder={d.suggestion ? p.suggestion(d.suggestion) : undefined}
            ariaLabel={p.addressAria(d.label)}
            onLeave
            mono
          />
        </div>
      }
      action={
        own && (
          <Button
            variant="ghost"
            className="px-1.5!"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            aria-label={x.removeAria(d.label)}
            title={x.removeAria(d.label)}
            onClick={() => remove(own.id)}
          />
        )
      }
    />
  );
}
