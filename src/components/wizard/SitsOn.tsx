import { useMemo } from 'react';
import { bridgePlaces, withBridgeOn } from '../../engine/bridgePorts.ts';
import { seatName, seatNow, seats } from '../../engine/serverNets.ts';
import { useT } from '../../i18n/index.ts';
import type { TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** The bridge, bond or port a network of the servers is on, on every server at once. */
export function SitsOn({ what }: { what: TrafficRole | { net: string } }) {
  const t = useT().wizard;
  const config = useProject((s) => s.config);
  const move = useProject((s) => s.moveServerNetwork);
  const all = useMemo(() => seats(config), [config]);
  const now = seatNow(config, what);
  const key = now ? seatName(now) : '';
  const known = all.some((s) => seatName(s) === key);
  return (
    <Field label={t.serverNets.sitsOn} hint={t.serverNets.hint}>
      {(id, hint) => (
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
              {seatName(s)} (
              {
                t.ipPlan.table.kinds[
                  'bridge' in s ? 'bridge' : s.link.startsWith('bond') ? 'bond' : 'port'
                ]
              }
              ) {/* prettier-ignore */}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** The port of a bridge, for each kind of server there is. */
export function BridgeSitsOn({ name, main = false }: { name: string; main?: boolean }) {
  const t = useT().wizard;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const places = useMemo(() => bridgePlaces(config, name), [config, name]);
  return places.map((p) => (
    <Field
      key={p.at.nodes.join()}
      label={places.length > 1 ? t.bridges.sitsOnAt(p.hosts.join(', ')) : t.serverNets.sitsOn}
      hint={main ? t.bridges.sitsOnMain : t.bridges.sitsOnHint}
    >
      {(id, hint) => (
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
              {`${o.name} (${t.ipPlan.table.kinds[o.kind]})`}
            </option>
          ))}
        </select>
      )}
    </Field>
  ));
}
