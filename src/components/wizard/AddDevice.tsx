// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId, useMemo, useState } from 'react';
import {
  addressNetworks,
  freeAddressIn,
  networkName,
  type AddressPlace,
} from '../../engine/addressPlan.ts';
import { handDevices } from '../../engine/handDevices.ts';
import { withoutAddress } from '../../engine/ownDevices.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { OwnDeviceSchema } from '../../model/schema.ts';
import { zodParser } from '../../lib/parsers.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { parseDevice } from './parseDevice.ts';

const parseName = zodParser(OwnDeviceSchema.shape.name);

/** One more device with an address: one of the design that has none yet, or anything else. */
export function AddDevice({ onClose }: { onClose: () => void }) {
  const t = useT();
  const x = t.wizard.addressTable;
  const locale = useLocale();
  const plan = useNetworkPlan();
  const config = useProject((s) => s.config);
  const add = useProject((s) => s.addDevice);
  const noted = useProject((s) => s.devices);
  const known = useMemo(() => withoutAddress(config, locale), [config, locale]);
  const networks = useMemo(() => addressNetworks(config, plan), [config, plan]);
  const [device, setDevice] = useState('');
  const [name, setName] = useState('');
  /** Its place in the list; -1 = in none of them. */
  const [at, setAt] = useState(0);
  /** null = the suggested one. */
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState<{ name?: string; address?: string }>({});
  const errors = useId();
  const network = networks[at];
  const free = useMemo(
    () => (network ? (freeAddressIn(config, plan, network.subnet) ?? '') : ''),
    [config, plan, network],
  );
  const address = typed ?? free;
  // As the table of networks calls it.
  const title = (n: AddressPlace) =>
    `${n.network === 'oob' ? t.wizard.network.oobNetwork : networkName(n, locale)} · ${n.subnet}`;
  const save = () => {
    const said = parseName(name);
    const ip = parseDevice(address.trim());
    const next = {
      ...(!device && !(said.ok && said.value) && { name: said.ok ? x.nameNeeded : said.error }),
      ...(!ip.ok && { address: ip.error }),
    };
    setWrong(next);
    if (!ip.ok || !said.ok || next.name) return;
    // The name stays as a note of what it was, should the device leave the design.
    const picked = known.find((d) => d.key === device);
    add(
      picked ? { name: picked.name.slice(0, 40).trim(), device: picked.key } : { name: said.value },
      ip.value,
    );
    onClose();
  };
  const problem = (id: string, text?: string) =>
    text && (
      <p id={id} role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">
        {t.common.validationError(text)}
      </p>
    );
  return (
    <form
      aria-label={x.addTitle}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="@container flex flex-col gap-4 bg-slate-50 px-4 py-3.5 dark:bg-slate-800/50"
    >
      <div className="grid items-start gap-x-6 gap-y-4 @lg:grid-cols-2">
        <Field label={x.which}>
          {(id) => (
            <select
              id={id}
              autoFocus
              value={device}
              onChange={(e) => setDevice(e.target.value)}
              className={inputClass}
            >
              <option value="">{x.another}</option>
              {known.length > 0 && (
                <optgroup label={x.ofDesign}>
                  {known.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
        </Field>
        {!device && (
          <Field label={x.name}>
            {(id) => (
              <>
                <datalist id={`${errors}-noted`}>
                  {handDevices(noted).map((d) => (
                    <option key={d.name} value={d.name} />
                  ))}
                </datalist>
                <input
                  id={id}
                  list={`${errors}-noted`}
                  value={name}
                  maxLength={40}
                  placeholder={x.namePlaceholder}
                  aria-invalid={wrong.name !== undefined}
                  aria-describedby={wrong.name ? `${errors}-name` : undefined}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                />
                {problem(`${errors}-name`, wrong.name)}
              </>
            )}
          </Field>
        )}
        <Field label={x.inNetwork}>
          {(id) => (
            <select
              id={id}
              value={network ? at : -1}
              onChange={(e) => {
                setAt(Number(e.target.value));
                setTyped(null);
              }}
              className={inputClass}
            >
              {networks.map((n, i) => (
                <option key={i} value={i}>
                  {title(n)}
                </option>
              ))}
              <option value={-1}>{x.otherNetwork}</option>
            </select>
          )}
        </Field>
        <Field label={t.wizard.ipPlan.colAddress}>
          {(id) => (
            <>
              <input
                id={id}
                value={address}
                inputMode="decimal"
                aria-invalid={wrong.address !== undefined}
                aria-describedby={wrong.address ? `${errors}-address` : undefined}
                onChange={(e) => setTyped(e.target.value)}
                className={`${inputClass} font-mono`}
              />
              {problem(`${errors}-address`, wrong.address)}
              {!wrong.address && network && typed === null && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{x.free}</p>
              )}
            </>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {x.save}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {x.cancel}
        </Button>
      </div>
    </form>
  );
}
