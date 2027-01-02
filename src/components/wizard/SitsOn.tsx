// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Fragment, useMemo } from 'react';
import { withBridgeOn, type BridgePlace } from '../../engine/bridgePorts.ts';
import { seatName, seatNow, seats, seatsNow, seatUses } from '../../engine/serverNets.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import type { TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';

/** The bridge, bond or port a network of the servers is on, on every server at once. */
export function SitsOn({ what }: { what: TrafficRole | { net: string } }) {
  const t = useT().wizard;
  const config = useProject((s) => s.config);
  const move = useProject((s) => s.moveServerNetwork);
  const locale = useLocale();
  const all = useMemo(() => seats(config), [config]);
  const uses = useMemo(() => seatUses(config, locale), [config, locale]);
  const now = seatNow(config, what);
  const key = now ? seatName(now) : '';
  const known = all.some((s) => seatName(s) === key);
  return (
    <Field label={t.serverNets.sitsOn} hint={t.serverNets.hint}>
      {(id, hint) => (
        <>
          <select
            id={id}
            aria-describedby={hint}
            className={inputClass}
            value={key}
            onChange={(e) => {
              const to = all.find((s) => seatName(s) === e.target.value);
              if (to) move(what, to);
            }}
          >
            {!known && <option value={key}>{key || t.serverNets.differs}</option>}
            {all.map((s) => (
              <option key={seatName(s)} value={seatName(s)}>
                {optionText(
                  seatName(s),
                  t.ipPlan.table.kinds['bridge' in s ? 'bridge' : s.link.startsWith('bond') ? 'bond' : 'port'], // prettier-ignore
                  'bridge' in s ? (uses.get(seatName(s)) ?? []) : (uses.get(seatName(s)) ?? []).length > 0 ? uses.get(seatName(s))! : [t.serverNets.free], // prettier-ignore
                )}
              </option>
            ))}
          </select>
          {!now && (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {seatsNow(config, what)}
            </p>
          )}
        </>
      )}
    </Field>
  );
}

/** `nic1 (port) · Management, Corosync link1`: what is there already is part of the choice. */
const optionText = (name: string, kind: string, uses: readonly string[]) =>
  [`${name} (${kind})`, uses.join(', ')].filter(Boolean).join(' · ');

/** The port of a bridge, for each kind of server there is. */
export function BridgeSitsOn({
  name,
  main = false,
  places,
}: {
  name: string;
  main?: boolean;
  places: readonly BridgePlace[];
}) {
  const t = useT().wizard;
  const several = places.length > 1;
  const about = main ? t.bridges.sitsOnMain : t.bridges.sitsOnHint;
  const change = useProject((s) => s.changeHardware);
  const choice = (p: BridgePlace, id?: string, hint?: string) => (
    <>
      <select
        id={id}
        aria-label={several ? t.bridges.sitsOnAt(p.hosts.join(', ')) : undefined}
        aria-describedby={hint}
        className={inputClass}
        value={p.now ?? ''}
        onChange={(e) => {
          const ref = e.target.value || null;
          change((c) => withBridgeOn(c, p.at, name, ref));
        }}
      >
        {(!main || p.now === null) && <option value="">{t.bridges.internal}</option>}
        {p.options.map((o) => (
          <option key={o.ref} value={o.ref}>
            {optionText(
              o.name,
              t.ipPlan.table.kinds[o.kind],
              o.uses.length > 0
                ? o.uses.filter((u) => u.split(' ')[0] !== name)
                : [t.serverNets.free],
            )}
          </option>
        ))}
      </select>
      {p.now === null && !p.options.some((o) => o.uses.length === 0) && (
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          {t.bridges.noneFree}{' '}
          <button
            type="button"
            className="cursor-pointer underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400"
            onClick={() => goToField('network', 'network.nicGroups')}
          >
            {t.bridges.morePorts}
          </button>
        </p>
      )}
    </>
  );
  if (!several)
    return places.map((p) => (
      <Field key={p.at.nodes.join()} label={t.serverNets.sitsOn} hint={about}>
        {(id, hint) => choice(p, id, hint)}
      </Field>
    ));
  // The servers under each other: what differs is seen at a glance.
  return (
    <fieldset className="col-span-full min-w-0">
      <legend className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">
        {t.serverNets.sitsOn}
        <Info of={t.serverNets.sitsOn}>{about}</Info>
      </legend>
      <div className="grid max-w-2xl grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-1.5">
        {places.map((p) => (
          <Fragment key={p.at.nodes.join()}>
            <span translate="no" className="py-1.5 font-mono text-[13px] wrap-anywhere">
              {p.hosts.join(', ')}
            </span>
            <div className="min-w-0">{choice(p)}</div>
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}
