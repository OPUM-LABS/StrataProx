import { Star, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { formatTb } from '../../engine/cephCapacity.ts';
import { diskState } from '../../engine/measuredWear.ts';
import { unusedDisks, type RealUse } from '../../engine/realStorage.ts';
import {
  limitOf,
  shareOf,
  type Look,
  type StorageTable as Table,
  type TableColumn,
  type TableRow,
} from '../../engine/storageTable.ts';
import { useT } from '../../i18n/index.ts';
import { goToSection } from '../../lib/sections.ts';
import { currentReads, type ServerDisk } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { Button } from '../ui/Button.tsx';
import { HEALTH_TAG, useDiskHealth } from './useDiskHealth.ts';
import { useDisksText } from './useDisksText.ts';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
const warn = 'text-amber-800 dark:text-amber-300';
const link =
  'cursor-pointer text-left font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** `3.14 of 7.52 TB · 42 %`: the unit once where it is the same. */
function useRoom() {
  const t = useT();
  return (u: { usedBytes: number; sizeBytes: number }) => {
    const tb = (bytes: number) => t.common.num(formatTb(bytes / 1e12));
    const [used, all] = [tb(u.usedBytes), tb(u.sizeBytes)];
    const unit = all.split(' ').at(-1)!;
    const short = used.endsWith(` ${unit}`) ? used.slice(0, -unit.length - 1) : used;
    const percent = Math.round((u.usedBytes / u.sizeBytes) * 100);
    // A number and its unit stay together.
    return t.storage.real.used(short, all, percent).replace(/ (?=(?:%|[GT]B)(?:$| ))/g, '\u00a0');
  };
}

/** How full, as a line and as a bar. */
function Room({ of, limit }: { of: Parameters<ReturnType<typeof useRoom>>[0]; limit: number }) {
  const room = useRoom();
  const share = of.usedBytes / of.sizeBytes;
  const full = share >= limit;
  return (
    <>
      <span className={`block text-[13px] tabular-nums ${full ? `font-medium ${warn}` : muted}`}>
        {room(of)}
      </span>
      {/* The line above says the same. */}
      <span aria-hidden className="mt-1 block h-1 bg-slate-200 dark:bg-slate-700">
        <span
          className={`block h-full ${full ? 'bg-amber-500' : 'bg-emerald-600'}`}
          style={{ width: `${Math.min(100, share * 100).toFixed(1)}%` }}
        />
      </span>
    </>
  );
}
const told = (u: RealUse): u is RealUse & { usedBytes: number; sizeBytes: number } =>
  shareOf(u) !== null;

/** The fullest one stands for all servers of a column. */
const fullest = (cell: readonly RealUse[]) =>
  cell.reduce((a, b) => ((shareOf(b) ?? -1) > (shareOf(a) ?? -1) ? b : a));

/**
 * The storages of a running cluster: what needs a look, then one table with every fact once. What
 * belongs to a cell comes up under it on a click; the settings of a storage are further below.
 */
export function StorageTable({
  table,
  onSettings,
}: {
  table: Table;
  /** Opens the settings of a storage, or of the system (''). */
  onSettings: (id: string) => void;
}) {
  const { rows, columns, looks } = table;
  const servers = useProject((s) => s.servers);
  const t = useT();
  const r = t.storage.real;
  const l = t.storage.list;
  const disksText = useDisksText();
  const room = useRoom();
  const [chosen, setChosen] = useState<{ row: string; column: number } | null>(null);
  const details = useRef<HTMLDivElement>(null);
  const columnOf = (node: number) => columns.findIndex((c) => c.servers.some((s) => s.node === node)); // prettier-ignore
  const nameOf = (row: TableRow | undefined) => row?.name || t.storage.disks.system;
  const choose = (row: string, column: number) => {
    const same = chosen?.row === row && chosen.column === column;
    setChosen(same ? null : { row, column });
    if (!same) window.setTimeout(() => details.current?.scrollIntoView({ block: 'nearest' }), 0);
  };
  const free = columns.flatMap((c) =>
    c.servers.flatMap(({ node, host }) => {
      const disks = unusedDisks(servers, node);
      return disks.length > 0 ? [`${host}: ${disksText(disks)}`] : [];
    }),
  );
  const kindOf = (row: TableRow): string => {
    const [first] = row.cells.flat();
    if (row.kind === 'system') return [r.proxmox, ...row.storages].join(', ');
    if (row.kind === 'beside') return r.kinds[first!.kind as 'zfs'];
    return row.kind === 'ceph' ? row.storages.join(', ') : row.kind === 'shared' ? r.shared : '';
  };
  const row = rows.find((x) => x.key === chosen?.row);
  const cell = chosen && row?.cells[chosen.column];
  return (
    <div className="flex flex-col gap-4">
      {looks.length > 0 && (
        <Looks
          looks={looks}
          nameOf={(key) => nameOf(rows.find((x) => x.key === key))}
          onChoose={(x) => x.node !== null && setChosen({ row: x.row, column: columnOf(x.node) })}
        />
      )}
      {/* `relative`: what only a screen reader hears must not stand out of it. */}
      <div data-field="storage.ceph.nodes" className="relative overflow-x-auto">
        <table
          className="w-full table-fixed border-separate border-spacing-1 text-sm"
          style={{ minWidth: `${9 + columns.length * 9}rem` }}
        >
          <thead>
            <tr>
              <td className="sticky left-0 z-[1] w-[6.5rem] bg-white sm:w-[9rem] dark:bg-slate-900" />
              {columns.map((c) => (
                <th
                  key={c.servers[0]!.node}
                  scope="col"
                  className="px-2 pb-1 text-left align-bottom font-mono text-[13px] font-semibold"
                >
                  <ColumnName column={c} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.key}>
                <th
                  scope="row"
                  className="sticky left-0 z-[1] bg-white py-1.5 pr-2 text-left align-middle font-normal dark:bg-slate-900"
                >
                  {x.kind === 'beside' ? (
                    <span translate="no" className="font-medium wrap-anywhere">
                      {x.name}
                    </span>
                  ) : (
                    <button
                      type="button"
                      title={r.settingsOf(nameOf(x))}
                      onClick={() => onSettings(x.kind === 'system' ? '' : x.storages[0]!)}
                      className={`wrap-anywhere ${link}`}
                    >
                      {nameOf(x)}
                    </button>
                  )}
                  {x.main && (
                    <span className="flex items-center gap-1 text-[13px]">
                      <Star className="h-3 w-3 shrink-0" aria-hidden />
                      {l.newVms}
                    </span>
                  )}
                  {x.kind === 'ceph' && x.all && (
                    <span className={`block tabular-nums ${muted}`}>{room(x.all)}</span>
                  )}
                  {kindOf(x) && <span className={`block wrap-anywhere ${muted}`}>{kindOf(x)}</span>}
                </th>
                {x.kind === 'shared' ? (
                  <td colSpan={columns.length} className="px-2.5 py-2">
                    {x.all ? (
                      <Room of={x.all} limit={limitOf({ kind: 'volume' })} />
                    ) : (
                      <span className={muted}>{r.spaceOpen}</span>
                    )}
                  </td>
                ) : (
                  x.cells.map((c, i) => (
                    <td key={i} className={c.length === 0 ? 'align-middle' : 'align-top'}>
                      {c.length === 0 ? (
                        <span className={`block text-center ${muted}`}>
                          <span aria-hidden>–</span>
                          <span className="sr-only">
                            {columns[i]!.unread ? r.unread : r.notHere}
                          </span>
                        </span>
                      ) : (
                        <Cell
                          uses={c}
                          name={`${nameOf(x)}, ${columns[i]!.servers.map((s) => s.host).join(', ')}`}
                          look={looks.filter(
                            (k) => k.row === x.key && c.some((u) => u.node === k.node),
                          )}
                          open={chosen?.row === x.key && chosen.column === i}
                          onClick={() => choose(x.key, i)}
                        />
                      )}
                    </td>
                  ))
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div ref={details} aria-live="polite" className="scroll-mb-4 empty:hidden">
        {cell && cell.length > 0 && (
          <Details
            uses={cell}
            name={nameOf(row)}
            {...(row!.kind !== 'beside' && {
              onSettings: () => onSettings(row!.kind === 'system' ? '' : row!.storages[0]!),
            })}
          />
        )}
      </div>
      {free.length > 0 && <p className={muted}>{r.unused(free.join(' · '))}</p>}
      <ReadLine />
    </div>
  );
}

/** One server, or how many alike. */
function ColumnName({ column: { servers, unread } }: { column: TableColumn }) {
  const r = useT().storage.real;
  const names = servers.map((s) => s.host);
  return (
    <span
      translate="no"
      title={names.length > 1 ? names.join(', ') : undefined}
      className="wrap-anywhere"
    >
      {names.length > 2 ? `${names[0]} … ${names.at(-1)} (${names.length})` : names.join(', ')}
      {unread && <span className={`block font-sans font-normal ${muted}`}>{r.unread}</span>}
    </span>
  );
}

function Cell({
  uses,
  name,
  look,
  open,
  onClick,
}: {
  uses: RealUse[];
  name: string;
  look: readonly Look[];
  open: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const r = t.storage.real;
  const disksText = useDisksText();
  const one = fullest(uses);
  const layout = one.layout && one.layout !== 'single' ? r.short[one.layout] : '';
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onClick}
      className={`h-full w-full cursor-pointer rounded-sm border px-2.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-accent-500 ${open ? 'border-accent-500 bg-accent-500/10' : 'border-slate-300 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'}`}
    >
      <span className="sr-only">{name}: </span>
      <span className="flex items-start justify-between gap-1">
        <span className="min-w-0 wrap-anywhere">
          {[one.set.length > 0 ? disksText(one.set) : r.disksOpen, layout]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {look.length > 0 && (
          <TriangleAlert
            role="img"
            aria-label={r.look}
            className={`mt-0.5 h-4 w-4 shrink-0 ${look.some((x) => x.bad) ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}
          />
        )}
      </span>
      {uses.length > 1 && told(one) && <span className={muted}>{r.fullest(one.host)}</span>}
      {told(one) ? (
        <Room of={one} limit={limitOf(one)} />
      ) : (
        one.kind !== 'ceph' && <span className={`block ${muted}`}>{r.spaceOpen}</span>
      )}
    </button>
  );
}

/** What needs somebody, one line each; a click shows where it is. */
function Looks({
  looks,
  nameOf,
  onChoose,
}: {
  looks: readonly Look[];
  nameOf: (row: string) => string;
  onChoose: (look: Look) => void;
}) {
  const r = useT().storage.real;
  const { main, errors, left, states } = useDiskHealth();
  const say = (x: Look): string => {
    if (x.what === 'full') return r.isFull(x.percent);
    if (x.what === 'pool') return r.poolBad;
    const { disk, state, years } = x;
    const why =
      state === 'failing'
        ? states.failing
        : errors(disk) || (disk.rotational || state === 'worn' ? main(disk) : left(years));
    return `${disk.name}, ${why}`;
  };
  return (
    <section
      aria-label={r.looks(looks.length)}
      className="rounded-sm border-l-4 border-amber-500 bg-amber-50 px-4 py-2.5 text-sm dark:bg-amber-500/10"
    >
      <h3 className="font-semibold">{r.looks(looks.length)}</h3>
      <ul>
        {looks.map((x, i) => (
          <li key={i} className="py-0.5">
            <button
              type="button"
              onClick={() => onChoose(x)}
              className="cursor-pointer text-left hover:underline focus-visible:outline-2 focus-visible:outline-accent-500"
            >
              <span className="font-medium">
                {x.host ? r.on(nameOf(x.row), x.host) : nameOf(x.row)}
              </span>
              {`: ${say(x)}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What belongs to one cell: each disk with its health, the layout, and who uses it. */
function Details({
  uses,
  name,
  onSettings,
}: {
  uses: readonly RealUse[];
  name: string;
  onSettings?: () => void;
}) {
  const stored = useProject((s) => s.servers);
  const t = useT();
  const r = t.storage.real;
  const { main, errors, states } = useDiskHealth();
  const disksText = useDisksText();
  const room = useRoom();
  /** Of one of several servers: how full, and how its disks are. */
  const summary = (u: RealUse, disks: readonly ServerDisk[]) => {
    const by = new Map<string, number>();
    for (const d of disks) by.set(states[diskState(d)], (by.get(states[diskState(d)]) ?? 0) + 1);
    return [told(u) ? room(u) : '', ...[...by].map(([state, n]) => r.disksAre(n, state))]
      .filter(Boolean)
      .join(' · ');
  };
  return (
    <div className="flex flex-col gap-3 rounded-sm border border-accent-500 px-4 py-3 text-sm">
      {uses.map((u) => {
        const f = currentReads(stored)[String(u.node)];
        const disks = f?.disks.filter((d) => u.disks.includes(d.name)) ?? [];
        const names = [...new Set(u.guests.map((g) => g.name || String(g.id)))];
        return (
          <section key={u.node} aria-label={r.on(name, u.host)}>
            <h3 className="font-semibold">{r.on(name, u.host)}</h3>
            {uses.length === 1 && u.layout && u.layout !== 'single' && <p>{r.layouts[u.layout]}</p>}
            {names.length > 0 && (
              <p>
                {r.usedBy(names.join(', '))}
                {u.storages.length === 0 && ` ${r.noBackupText}`}
              </p>
            )}
            {uses.length > 1 ? (
              <p className={muted}>{summary(u, disks)}</p>
            ) : (
              <ul className="mt-1.5 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
                {disks.map((d) => {
                  const state = diskState(d);
                  const size = { sizeTb: d.sizeBytes / 1e12, media: d.transport === 'nvme' ? 'nvme' : d.rotational ? 'hdd' : 'ssd', bus: d.transport } as const; // prettier-ignore
                  return (
                    <li key={d.name} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1">
                      <span translate="no" className="font-mono text-[13px]">
                        {d.name}
                      </span>
                      <span className="min-w-0 flex-1 basis-40 text-[13px] wrap-anywhere">
                        {[d.model, disksText([size]), main(d), errors(d)]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      <span
                        className={`rounded-xs px-2 py-0.5 text-xs font-medium ${HEALTH_TAG[state]}`}
                      >
                        {states[state]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {onSettings && (
          <Button className="px-2! py-1!" onClick={onSettings}>
            {r.settingsOf(name)}
          </Button>
        )}
        <Button className="px-2! py-1!" onClick={() => goToSection('ssd-wear')}>
          {r.allDisks}
        </Button>
      </div>
    </div>
  );
}
