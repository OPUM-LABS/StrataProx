import { Trash2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  MAX_NICS_PER_GROUP,
  NIC_SPEEDS,
  type NicGroup,
  type NicSpeed,
} from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { RowCable } from './RowCable.tsx';

/** Ports slower than this have no RDMA, so nobody is asked. */
const RDMA_GBPS = 25;

/** The ports of a server, one row for each speed and connector. */
export function PortRows({
  groups,
  nodes,
  hosts,
  onRow,
  onRemove,
}: {
  groups: readonly NicGroup[];
  /** Servers with ports of their own; missing = the ports all others share. */
  nodes?: readonly number[];
  /** Their names, for screen readers. */
  hosts?: string;
  onRow: (index: number, patch: Partial<NicGroup>) => void;
  onRemove: (index: number) => void;
}) {
  const t = useT();
  const n = t.wizard.network;
  const of = hosts ? `, ${hosts}` : '';
  return (
    <ul className="flex flex-col gap-2">
      {groups.map((group, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-3">
          <NumberStepper
            value={group.count}
            min={1}
            max={MAX_NICS_PER_GROUP}
            onChange={(count) => onRow(i, { count })}
            ariaLabel={n.nicCountAria(i + 1) + of}
          />
          <span className="text-sm text-slate-600 max-sm:hidden dark:text-slate-400">×</span>
          <select
            aria-label={n.nicSpeedAria(i + 1) + of}
            value={group.speed}
            onChange={(e) => onRow(i, { speed: e.target.value as NicSpeed })}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm sm:px-3 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          >
            {NIC_SPEEDS.map((sp) => (
              <option key={sp} value={sp}>
                {t.common.num(NIC_SPEED_LABEL[sp])}
              </option>
            ))}
          </select>
          <RowCable index={i} group={group} of={of} {...(nodes && { nodes })} />
          {(NIC_SPEED_GBPS[group.speed] >= RDMA_GBPS || group.rdma) && (
            <label
              className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400"
              title={n.rdmaHint}
            >
              <input
                type="checkbox"
                checked={group.rdma ?? false}
                onChange={(e) => onRow(i, { rdma: e.target.checked })}
                aria-label={n.rdmaAria(i + 1) + of}
                className="accent-accent-500"
              />
              <span className="font-mono">RDMA</span>
            </label>
          )}
          <Button
            variant="ghost"
            aria-label={n.removeRowAria(i + 1) + of}
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => onRemove(i)}
            disabled={groups.length <= 1}
          />
        </li>
      ))}
    </ul>
  );
}
