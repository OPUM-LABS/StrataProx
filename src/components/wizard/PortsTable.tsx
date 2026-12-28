import { Unplug } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  NetworkRow,
  NetworkTable as Table,
  PortState,
  TableLink,
  TablePort,
} from '../../engine/networkTable.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { useT } from '../../i18n/index.ts';
import { goToSection } from '../../lib/sections.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { Button } from '../ui/Button.tsx';
import { LooksList } from './LooksList.tsx';
import { ServerColumn } from './ServerColumn.tsx';
import {
  cellButton,
  cornerCell,
  rowHead,
  tableFrame,
  tableMuted as muted,
  tableWarn as warn,
  tableWidth,
} from './tableStyles.ts';

const TAG: Record<PortState, string> = {
  up: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  down: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  noCable: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  unread: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
};

/** What a row is called, and what runs on it. */
function useRowNames() {
  const t = useT();
  const roles = (r: NetworkRow) => r.roles.map((x) => t.common.labels.trafficRole[x]).join(', ');
  return (r: NetworkRow): { name: string; text: string } => {
    if (r.kind === 'free') return { name: t.wizard.portTable.free, text: '' };
    if (r.kind === 'mesh') return { name: t.wizard.portLayout.meshTitle, text: '' };
    if (r.name === '') return { name: roles(r) || r.key, text: '' };
    return { name: r.name, text: roles(r) || r.note || t.output.network.purpose.bridge };
  };
}

/** `2 × 10 GbE`, and the switches they go to. */
function usePortWords() {
  const config = useProject((s) => s.config);
  const t = useT();
  const s = t.wizard.portLayout;
  const speedOf = (p: TablePort) => t.common.num(NIC_SPEED_LABEL[p.speed]);
  const speeds = (ports: readonly TablePort[]) =>
    [...new Set(ports.map(speedOf))]
      .map((x) => {
        const n = ports.filter((p) => speedOf(p) === x).length;
        return n > 1 ? `${n} × ${x}` : x;
      })
      .join(' + ');
  const place = (ports: readonly TablePort[], exact: boolean) => {
    const at = [...new Set(ports.flatMap((p) => (p.switch === null ? [] : [p.switch])))].sort();
    if (at.length === 0) return '';
    const name = s.switchTo(at.map((i) => switchWord(config, i)).join(' + '), at.length);
    const [only] = ports;
    return exact && ports.length === 1 && only!.at ? t.wizard.portTable.port(name, only!.at) : name;
  };
  return { speeds, place };
}

/**
 * The networks of a running cluster: which port of each server they run on, the switch it goes to
 * and whether it has a link. Details of a cell come up under the table on a click.
 */
export function PortsTable({
  table: { rows, columns, looks },
  onArrange,
}: {
  table: Table;
  /** Opens the picture of this server's ports, to change them. */
  onArrange: (host: string) => void;
}) {
  const t = useT();
  const r = t.storage.real;
  const p = t.wizard.portTable;
  const names = useRowNames();
  const [chosen, setChosen] = useState<{ row: string; column: number } | null>(null);
  const details = useRef<HTMLDivElement>(null);
  const show = (row: string, column: number) => {
    setChosen({ row, column });
    window.setTimeout(() => details.current?.scrollIntoView({ block: 'nearest' }), 0);
  };
  const row = rows.find((x) => x.key === chosen?.row);
  const cell = chosen && row?.cells[chosen.column];
  return (
    <div className="flex flex-col gap-4">
      <LooksList
        looks={looks.map((x) => ({
          where: r.on(names(rows.find((k) => k.key === x.row)!).name, x.host),
          what: p.hasNoLink(x.ports.join(', ')),
          onChoose: () =>
            show(
              x.row,
              columns.findIndex((c) => c.servers.some((s) => s.node === x.node)),
            ),
        }))}
      />
      {/* `relative`: what only a screen reader hears must not stand out of it. */}
      <div className="relative overflow-x-auto">
        <table className={tableFrame} style={tableWidth(columns.length)}>
          <thead>
            <tr>
              <td className={cornerCell} />
              {columns.map((c) => (
                <ServerColumn key={c.servers[0]!.node} column={c} />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => {
              const { name, text } = names(x);
              return (
                <tr key={x.key}>
                  <th scope="row" className={rowHead}>
                    <span
                      {...(x.name && { translate: 'no' })}
                      className={`font-medium wrap-anywhere ${x.name ? 'font-mono text-[13px]' : ''}`}
                    >
                      {name}
                    </span>
                    {text && <span className={`block ${muted}`}>{text}</span>}
                  </th>
                  {x.cells.map((links, i) => (
                    <td key={i} className={links.length === 0 ? 'align-middle' : 'align-top'}>
                      {links.length === 0 ? (
                        <span className={`block text-center ${muted}`}>
                          <span aria-hidden>–</span>
                          <span className="sr-only">{r.notHere}</span>
                        </span>
                      ) : (
                        <Cell
                          link={links[0]!}
                          exact={links.length === 1}
                          watched={x.kind !== 'free'}
                          label={`${name}, ${columns[i]!.servers.map((s) => s.host).join(', ')}`}
                          open={chosen?.row === x.key && chosen.column === i}
                          onClick={() =>
                            chosen?.row === x.key && chosen.column === i
                              ? setChosen(null)
                              : show(x.key, i)
                          }
                        />
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div ref={details} aria-live="polite" className="scroll-mb-4 empty:hidden">
        {row && cell && cell.length > 0 && (
          <Details
            links={cell}
            name={names(row).name}
            watched={row.kind !== 'free'}
            onArrange={onArrange}
          />
        )}
      </div>
      <ReadLine />
    </div>
  );
}

function Cell({
  link: { bond, ports },
  exact,
  watched,
  label,
  open,
  onClick,
}: {
  link: TableLink;
  /** One server only: then its port at the switch can be named. */
  exact: boolean;
  /** A free port may be without a link. */
  watched: boolean;
  label: string;
  open: boolean;
  onClick: () => void;
}) {
  const p = useT().wizard.portTable;
  const { speeds, place } = usePortWords();
  const of = (state: PortState) => (watched ? ports.filter((x) => x.state === state) : []);
  const [down, noCable] = [of('down'), of('noCable')];
  /** Of several ports, which one. */
  const which = (list: readonly TablePort[]) =>
    ports.length > 1 ? `${list.map((x) => x.name).join(', ')}: ` : '';
  return (
    <button type="button" aria-expanded={open} onClick={onClick} className={cellButton(open)}>
      <span className="sr-only">{label}: </span>
      <span translate="no" className="block font-mono text-[13px] wrap-anywhere">
        {bond || ports.map((x) => x.name).join(', ')}
      </span>
      <span className={`block ${muted}`}>
        {[speeds(ports), place(ports, exact)].filter(Boolean).join(' · ')}
      </span>
      {down.length > 0 && (
        <span className={`flex items-start gap-1 text-[13px] font-medium ${warn}`}>
          <Unplug className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 wrap-anywhere">{which(down) + p.states.down}</span>
        </span>
      )}
      {noCable.length > 0 && (
        <span className={`block ${muted}`}>{which(noCable) + p.states.noCable}</span>
      )}
    </button>
  );
}

/** The ports of one cell, each with its link, and what can be said or changed about them. */
function Details({
  links,
  name,
  watched,
  onArrange,
}: {
  links: readonly TableLink[];
  name: string;
  watched: boolean;
  onArrange: (host: string) => void;
}) {
  const setNoCable = useProject((s) => s.setNoCable);
  const t = useT();
  const p = t.wizard.portTable;
  const { speeds, place } = usePortWords();
  const all = links.flatMap((l) => l.ports);
  const has = (state: PortState) => watched && all.some((x) => x.state === state);
  return (
    <div className="flex flex-col gap-3 rounded-sm border border-accent-500 px-4 py-3 text-sm">
      {/* Servers of one column are alike: once is enough, unless something can be said of each. */}
      {(has('down') || has('noCable') ? links : links.slice(0, 1)).map((l) => (
        <section key={l.node}>
          <h3 className="font-semibold">
            {t.storage.real.on(
              name,
              has('down') || has('noCable') ? l.host : links.map((x) => x.host).join(', '),
            )}
          </h3>
          <ul className="mt-1 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {l.ports.map((x) => (
              <li key={x.ref} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5">
                <span translate="no" className="font-mono text-[13px]">
                  {x.name}
                </span>
                <span className="min-w-0 flex-1 basis-40 text-[13px]">
                  {[speeds([x]), place([x], links.length === 1)].filter(Boolean).join(' · ')}
                </span>
                <span
                  className={`rounded-xs px-2 py-0.5 text-xs font-medium ${TAG[x.state === 'down' && !watched ? 'unread' : x.state]}`}
                >
                  {p.states[x.state]}
                </span>
                {watched && (x.state === 'down' || x.state === 'noCable') && (
                  <Button
                    className="px-2! py-1!"
                    onClick={() => setNoCable(l.node, x.ref, x.state === 'down')}
                  >
                    {x.state === 'down' ? p.confirm : p.takeBack}
                    <span className="sr-only">: {`${l.host} ${x.name}`}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {has('down') && <p className={muted}>{p.downText}</p>}
      {has('noCable') && <p className={muted}>{p.noCableText}</p>}
      <div className="flex flex-wrap gap-2">
        <Button className="px-2! py-1!" onClick={() => onArrange(links[0]!.host)}>
          {p.arrange}
        </Button>
        <Button className="px-2! py-1!" onClick={() => goToSection('switch-ports')}>
          {p.toSwitches}
        </Button>
      </div>
    </div>
  );
}
