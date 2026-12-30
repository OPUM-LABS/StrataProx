import { useMemo } from 'react';
import { bridgePlaces, withBridgeOn } from '../../engine/bridgePorts.ts';
import { seatName, seatNow, seats, seatsNow, seatUses, withSeat } from '../../engine/serverNets.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import type { TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { useAskForVms, useSafeEdit } from './useSafeEdit.ts';

/** The bridge, bond or port a network of the servers is on, on every server at once. */
export function SitsOn({ what }: { what: TrafficRole | { net: string } }) {
  const t = useT().wizard;
  const config = useProject((s) => s.config);
  const move = useProject((s) => s.moveServerNetwork);
  const ask = useAskForVms();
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
              if (to && ask((c) => withSeat(c, what, to))) move(what, to);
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
export function BridgeSitsOn({ name, main = false }: { name: string; main?: boolean }) {
  const t = useT().wizard;
  const config = useProject((s) => s.config);
  const change = useSafeEdit();
  const locale = useLocale();
  const places = useMemo(() => bridgePlaces(config, name, locale), [config, name, locale]);
  return places.map((p) => (
    <Field
      key={p.at.nodes.join()}
      label={places.length > 1 ? t.bridges.sitsOnAt(p.hosts.join(', ')) : t.serverNets.sitsOn}
      hint={main ? t.bridges.sitsOnMain : t.bridges.sitsOnHint}
    >
      {(id, hint) => (
        <>
          <select
            id={id}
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
      )}
    </Field>
  ));
}
