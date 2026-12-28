import { ArrowDownToLine, Check, X } from 'lucide-react';
import { useState } from 'react';
import { bootDisksOf } from '../../engine/bareDisks.ts';
import { placeOf, placesFor, sameHardware } from '../../engine/bareServers.ts';
import { installedRamGb } from '../../engine/collector.ts';
import { inventoryNicGroups, nicSummary } from '../../engine/inventory.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { diskOf } from '../../engine/realStorage.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { ReadMachine } from '../../lib/serviceTypes.ts';
import { MAX_NODES } from '../../model/schema.ts';
import type { ServerDisk } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import { useDisksText } from '../wizard/useDisksText.ts';
import { RaidMark } from './RaidMark.tsx';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
/** Not one of the servers of this design. */
const OUT = 0;

/**
 * The machines that reported, one line each: which server it becomes, and what is in it. One button
 * takes all of them into the design.
 */
export function ReadMachines({
  machines,
  onForget,
}: {
  machines: readonly ReadMachine[];
  onForget: (id: string) => void;
}) {
  const T = useT();
  const t = T.bare;
  const m = t.machines;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const take = useProject((s) => s.takeBareServers);
  const updateCluster = useProject((s) => s.updateCluster);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const nodes = allNodes(config);
  const out = machines.filter((x) => chosen[x.id] === OUT);
  const mine = machines.filter((x) => !out.includes(x));
  const places = placesFor(mine, servers, nodes.length, chosen);
  /** In the design as it was read last. */
  const taken = (x: ReadMachine) => {
    const node = placeOf(servers, x.facts, nodes.length);
    return node !== null && node === places[x.id] && sameHardware(servers[String(node)]!, x.facts);
  };
  const open = mine.filter((x) => !taken(x) && places[x.id]! <= MAX_NODES);
  const wanted = Math.max(nodes.length, ...open.map((x) => places[x.id]!));
  const choose = (id: string, node: number) => {
    // Two cannot be the same one: they change places.
    const other = mine.find((x) => x.id !== id && places[x.id] === node);
    const from = places[id];
    setChosen((c) => ({
      ...c,
      [id]: node,
      ...(other && node !== OUT && { [other.id]: from ?? wanted + 1 }),
    }));
  };
  return (
    <section aria-label={m.title} className="flex flex-col gap-3">
      <ul className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        {machines.map((x) => (
          <Machine
            key={x.id}
            machine={x}
            place={places[x.id] ?? OUT}
            names={Array.from({ length: Math.min(MAX_NODES, Math.max(wanted, machines.length)) }, (_, i) => nodes[i]?.hostname ?? m.added(i + 1))} // prettier-ignore
            state={out.includes(x) ? 'out' : taken(x) ? 'taken' : placeOf(servers, x.facts, nodes.length) !== null ? 'changed' : 'new'} // prettier-ignore
            onPlace={(node) => choose(x.id, node)}
            onForget={() => onForget(x.id)}
          />
        ))}
      </ul>
      {open.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            icon={<ArrowDownToLine className="h-4 w-4" aria-hidden />}
            onClick={() => {
              if (wanted > nodes.length)
                updateCluster({ deployment: 'cluster', nodeCount: wanted });
              take(open.map((x) => ({ node: places[x.id]!, facts: x.facts })));
            }}
          >
            {wanted > nodes.length ? t.takeAdding(open.length, wanted) : t.take(open.length)}
          </Button>
          <Info of={t.take(open.length)}>{t.takeText}</Info>
        </div>
      )}
    </section>
  );
}

function Machine({
  machine: { facts },
  place,
  names,
  state,
  onPlace,
  onForget,
}: {
  machine: ReadMachine;
  /** 0 = none. */
  place: number;
  names: string[];
  state: 'new' | 'taken' | 'changed' | 'out';
  onPlace: (node: number) => void;
  onForget: () => void;
}) {
  const T = useT();
  const m = T.bare.machines;
  const locale = useLocale();
  const disksText = useDisksText();
  const planned = useProject((s) => s.config.storage.bootDisk);
  const { hardware: h, cpu, memGib, disks } = facts;
  const name = [h.vendor, h.product].filter(Boolean).join(' ') || '–';
  const aria = [name, h.serial].filter(Boolean).join(' ');
  const boot = bootDisksOf(disks, planned);
  const data = disks.filter((d) => !boot.includes(d) && d.transport !== 'usb');
  const text = (list: ServerDisk[]) => disksText(list.map(diskOf));
  return (
    <li
      // On a phone, which somebody holds in front of the server, one below the other.
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1.5 px-3 py-2.5 text-sm md:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1.6fr)_auto] ${state === 'out' ? 'opacity-60' : ''}`}
    >
      <select
        aria-label={m.becomes(aria)}
        value={place}
        onChange={(e) => onPlace(Number(e.target.value))}
        className="h-8 w-full max-w-60 rounded-sm border border-slate-300 bg-white px-2 font-mono text-[13px] dark:border-slate-700 dark:bg-slate-950"
      >
        {names.map((n, i) => (
          <option key={n} value={i + 1}>
            {n}
          </option>
        ))}
        <option value={OUT}>{m.leaveOut}</option>
      </select>
      <span className="flex h-8 items-center gap-2 md:order-last">
        {state === 'taken' && (
          <span className="inline-flex items-center gap-1 text-[13px] text-emerald-800 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5" aria-hidden />
            {m.taken}
          </span>
        )}
        {state === 'changed' && (
          <span className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
            {m.changed}
          </span>
        )}
        <button
          type="button"
          onClick={onForget}
          aria-label={m.forget(aria)}
          title={m.forget(aria)}
          className="cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </span>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p className="font-medium wrap-anywhere">{name}</p>
        <p className={`${muted} wrap-anywhere`}>
          <span className="font-mono">{h.serial || m.noSerial}</span>{' '}
          {h.serial && <Info of={aria}>{m.serialWhere}</Info>}
        </p>
      </div>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p>
          {cpu &&
            memGib !== null &&
            m.inside(cpu.sockets, cpu.coresPerSocket, installedRamGb(memGib))}{' '}
          {/* prettier-ignore */}
          {' · '}
          {nicSummary(inventoryNicGroups({ ...facts, disks: [] }), locale)}
        </p>
        <p className={muted}>
          {disks.length === 0
            ? m.noDisks
            : [m.boot(text(boot)), data.length > 0 && m.data(text(data))]
                .filter(Boolean)
                .join(' · ')}
        </p>
        {facts.raid?.map((r) => (
          <span key={r.state} className="mt-1 block">
            <RaidMark raid={r} />
          </span>
        ))}
      </div>
    </li>
  );
}
