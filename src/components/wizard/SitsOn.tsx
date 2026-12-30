import { ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import type { InterfaceKind } from '../../engine/serverInterfaces.ts';
import { seatName, seatNow, seats } from '../../engine/serverNets.ts';
import { useT } from '../../i18n/index.ts';
import type { TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** `vmbr1.99 · Linux VLAN`: the interface of the servers, which opens what it sits on. */
export function InterfaceLine({
  names,
  kind,
  label,
  open,
  onOpen,
}: {
  names: readonly string[];
  kind: InterfaceKind | null;
  /** Of the network. */
  label: string;
  open: boolean;
  /** Left out = it cannot be moved here. */
  onOpen?: (() => void) | undefined;
}) {
  const t = useT().wizard;
  const all = names.join(', ');
  const text = (
    // Its kind goes to a second line rather than being cut off.
    <span className="flex min-w-0 flex-wrap gap-x-1 text-left">
      <span translate="no" className="max-w-full truncate font-mono">
        {all}
      </span>
      {kind && <span className="whitespace-nowrap">· {t.ipPlan.table.kinds[kind]}</span>}
    </span>
  );
  if (!onOpen)
    return (
      <span title={all} className={`mt-0.5 flex ${muted}`}>
        {text}
      </span>
    );
  return (
    <button
      type="button"
      title={all}
      aria-expanded={open}
      aria-label={t.serverNets.details(label)}
      onClick={onOpen}
      className="mt-0.5 flex max-w-full cursor-pointer items-center gap-1 rounded-sm text-xs text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
    >
      {text}
      <ChevronDown
        className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        aria-hidden
      />
    </button>
  );
}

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
    <div className="border-l-2 border-slate-300 pl-3 dark:border-slate-700">
      <Field label={t.serverNets.sitsOn} hint={t.serverNets.hint} className="max-w-sm">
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
    </div>
  );
}
