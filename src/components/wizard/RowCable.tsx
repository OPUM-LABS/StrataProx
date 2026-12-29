import { cableKinds, cablesOfPort } from '../../engine/cables.ts';
import { sharedPortNodes } from '../../engine/ownPorts.ts';
import { plugName, plugOf } from '../../engine/plugs.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import type { CableKind, NicGroup } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { PlugMark } from '../ui/PlugMark.tsx';

/**
 * The connector of the ports in a row, with the cable that goes into them: it decides which ports
 * of a switch they fit. Single ports are changed in the picture below.
 */
export function RowCable({
  index,
  group,
  nodes,
  of = '',
}: {
  index: number;
  group: NicGroup;
  /** Servers with ports of their own; missing = the ports all others share. */
  nodes?: readonly number[];
  of?: string;
}) {
  const t = useT().wizard;
  const config = useProject((s) => s.config);
  const set = useProject((s) => s.setPortCables);
  const refs = Array.from({ length: group.count }, (_, i) => `${index}.${i}`);
  const plan = useNetworkPlan();
  const at = nodes ?? sharedPortNodes(config);
  const kinds = new Set(
    refs.flatMap((ref) => cablesOfPort(config, plan, ref, group.speed, at).map((x) => x.kind)),
  );
  const [kind] = kinds;
  const same = kinds.size === 1;
  const name = (k: CableKind) => `${plugName(plugOf(k), group.speed)}, ${t.cable.row[k]}`;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <PlugMark plug={plugOf(kind!)} className="max-sm:hidden text-slate-600 dark:text-slate-400" />
      <select
        aria-label={t.network.nicCableAria(index + 1) + of}
        value={same ? kind : ''}
        onChange={(e) => {
          const kind = e.target.value as CableKind;
          if (nodes) nodes.forEach((node) => set(refs, { kind }, node));
          else set(refs, { kind });
        }}
        className="min-w-0 rounded-md sm:w-56 border border-slate-300 bg-white px-2 py-1.5 text-sm sm:px-3 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
      >
        {!same && (
          <option value="" disabled>
            {t.faces.different}
          </option>
        )}
        {cableKinds(group.speed).map((k) => (
          <option key={k} value={k}>
            {name(k)}
          </option>
        ))}
      </select>
    </span>
  );
}
