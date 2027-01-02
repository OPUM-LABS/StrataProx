// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { WereOn } from './WereOn.tsx';
import { wereOn } from '../../engine/deadServer.ts';
import { StraysNote } from './StraysNote.tsx';
import { urgencyOf } from '../../lib/verdict.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { nodeCompute } from '../../model/derive.ts';
import {
  Wrench,
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  ExternalLink,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { diskState } from '../../engine/measuredWear.ts';
import { purposeOf } from '../../engine/realStorage.ts';
import type { ServerView } from '../../engine/serverView.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { serverPlace } from '../../lib/filePlace.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { LineBox } from '../ui/Lines.tsx';
import { liveWarnings, problemsOf } from '../../lib/operation.ts';
import type { ServerIs } from '../../engine/serverState.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { FilesAt } from '../files/FilesAt.tsx';
import { useProjectFiles } from '../files/useProjectFiles.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { ServerLoss } from './ServerLoss.tsx';
import { ServiceHits } from '../services/ServiceHits.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { MemoryTable } from './MemoryTable.tsx';
import { OperationPage } from './OperationPage.tsx';
import { useClusterState, useDoubt } from './useOperation.ts';
import { useServerViews } from './useServerViews.ts';

const link =
  'font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
const muted = 'text-slate-600 dark:text-slate-400';
const th = 'py-1.5 pr-4 text-left text-xs font-medium text-slate-600 dark:text-slate-400';
const td = 'py-2 pr-4 align-top';
const row = 'border-b border-slate-200 last:border-0 dark:border-slate-800';

/** Every way a server can be has its sign here; the compiler asks for one that is missing. */
const STATE: Record<ServerIs, { icon: LucideIcon; className: string }> = {
  on: { icon: CircleCheck, className: 'text-emerald-700 dark:text-emerald-400' },
  off: { icon: CircleX, className: 'text-red-700 dark:text-red-400' },
  dead: { icon: CircleX, className: 'text-red-700 dark:text-red-400' },
  // Switched off on purpose: no fault, and no riddle either when StrataProx reads through it.
  out: { icon: Wrench, className: muted },
  new: { icon: CircleHelp, className: muted },
  outside: { icon: CircleHelp, className: muted },
  unread: { icon: CircleHelp, className: muted },
};

function State({ s }: { s: ServerView }) {
  const t = useT().servers;
  const dates = useDateLocale();
  const { at, doubt } = useDoubt();
  // Green is for what holds now. After a failed or old read nobody knows.
  if (doubt && (s.is === 'on' || s.is === 'off')) {
    const when = new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
    return (
      <span className={`inline-flex items-start gap-1.5 font-medium ${muted}`}>
        <CircleHelp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {t.was[s.is === 'on' ? 'online' : 'offline'](when)}
      </span>
    );
  }
  const { icon: Icon, className } = STATE[s.is];
  return (
    <span className={`inline-flex items-start gap-1.5 font-medium ${className}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {t.states[s.is]}
    </span>
  );
}

/** What the last read found wrong on it; the rest of it stands on Today. */
function Wrong({ lines }: { lines: readonly CheckLine[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="mt-1 text-xs">
      {lines.map((l) => (
        <li
          key={l.text}
          className={
            urgencyOf(l) === 'now'
              ? 'text-red-700 dark:text-red-400'
              : 'text-amber-800 dark:text-amber-300'
          }
        >
          {l.text.replace(`${l.host}: `, '').replace(`${l.host} `, '')}
        </li>
      ))}
    </ul>
  );
}

/** The RAM its running guests may take, as a bar and in words. */
function Load({ s }: { s: ServerView }) {
  const t = useT();
  const all = s.facts?.memGib ?? null;
  if (all === null || s.guestGb === null)
    return <span className={muted}>{t.servers.notKnown}</span>;
  const num = (n: number) => t.common.num(String(Math.round(n * 10) / 10));
  const share = Math.min(1, s.guestGb / all);
  return (
    <span className="flex min-w-32 flex-col gap-1">
      <span className="tabular-nums">{t.servers.loadOf(num(s.guestGb), num(all))}</span>
      <span aria-hidden className="block h-1.5 rounded-full bg-slate-200 dark:bg-slate-800">
        <span
          className={`block h-full rounded-full ${share > 0.9 ? 'bg-amber-500' : 'bg-emerald-600 dark:bg-emerald-500'}`}
          style={{ width: `${share * 100}%` }}
        />
      </span>
    </span>
  );
}

function Updates({ s }: { s: ServerView }) {
  const t = useT().servers;
  // One that is away tells nothing: what it had then is no longer of use.
  if (!s.updates || s.is !== 'on') return <span className={muted}>{t.notKnown}</span>;
  const { total, restart } = s.updates;
  const open = [total > 0 && t.packages(total), restart && t.restart].filter(Boolean);
  return open.length === 0 ? (
    <>{t.noUpdates}</>
  ) : (
    <span className="font-medium text-amber-800 dark:text-amber-300">{open.join(' · ')}</span>
  );
}

const version = (s: ServerView) => s.facts?.pveVersion.replace(/^pve-manager\//, '').split('/')[0];

/** All servers, or everything about one: address, load, guests, updates, disks and ports. */
export function ServersView({ node }: { node?: number | undefined }) {
  const t = useT().servers;
  const list = useServerViews();
  const one = list.find((s) => s.node === node);
  const problems = problemsOf(useClusterState());
  const { findings } = useEvaluation();
  /** Warnings name the server and the part: a worn disk waits here as well as on Today. */
  const wrongOn = (host: string): CheckLine[] => [
    ...problems.filter((l) => l.host === host),
    ...liveWarnings(findings).flatMap((f) => f.items.filter((i) => i.name.startsWith(`${host} `)).map((i): CheckLine => ({ state: 'fail', text: [i.name.slice(host.length + 1), i.note].filter(Boolean).join(': ') }))), // prettier-ignore
  ];
  return one ? (
    <One s={one} alone={list.length === 1} wrong={wrongOn(one.host)} />
  ) : (
    <OperationPage title={t.title} intro={t.intro}>
      <StraysNote />
      <FormSection id="op-servers" title={t.title}>
        <PhoneTable>
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                {[t.server, t.state, t.address, t.version, t.load, t.guests, t.updates].map((h) => (
                  <th key={h} scope="col" className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.node} className={row}>
                  <th scope="row" className={`${td} text-left`}>
                    <a href={toHash({ view: 'servers', node: s.node })} className={link}>
                      {s.host}
                    </a>
                    {s.label && (
                      <span className={`block text-xs font-normal ${muted}`}>{s.label}</span>
                    )}
                  </th>
                  <td className={td}>
                    <State s={s} />
                    <Wrong lines={wrongOn(s.host)} />
                  </td>
                  <td className={`${td} font-mono text-xs leading-5`}>
                    {s.address ?? '–'}
                    {!s.addressRead && (
                      <span className={`block font-sans ${muted}`}>{t.planned}</span>
                    )}
                  </td>
                  <td className={td}>
                    {version(s) ?? <span className={muted}>{t.notKnown}</span>}
                  </td>
                  <td className={td}>
                    <Load s={s} />
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {s.guests?.length ?? <span className={muted}>{t.notKnown}</span>}
                  </td>
                  <td className={td}>
                    <Updates s={s} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </PhoneTable>
        <ReadLine />
      </FormSection>
      <MemoryTable />
    </OperationPage>
  );
}

/** What is kept for this server, such as its delivery note: self-hosted only. */
function ServerFiles({ s }: { s: ServerView }) {
  const t = useT().files;
  const files = useProjectFiles();
  if (!files.list) return null;
  return (
    <FormSection id="server-files" title={t.title}>
      <FilesAt place={serverPlace(s.node, s.host)} of={files} />
    </FormSection>
  );
}

function One({ s, alone, wrong }: { s: ServerView; alone: boolean; wrong: CheckLine[] }) {
  const T = useT();
  const running = (s.guests ?? []).filter((g) => g.running);
  const allServers = useProject((x) => x.servers);
  const design = useProject((x) => x.config);
  /** It is off: who was on it, and where they are now, instead of who is. */
  const was = useMemo(
    () => !!wereOn(design, allServers, s.node)?.guests.length,
    [design, allServers, s.node],
  );
  const t = T.servers;
  const dates = useDateLocale();
  const f = s.facts;
  const servers = useProject((x) => x.servers);
  const config = useProject((x) => x.config);
  const num = (n: number) => T.common.num(String(Math.round(n * 10) / 10));
  const bytes = (n: number) =>
    n >= 1e12
      ? `${T.common.num(String(Math.round(n / 1e10) / 100))} TB`
      : `${Math.round(n / 1e9)} GB`;
  const gbps = (mbps: number | null) => (mbps ? num(mbps / 1000) : null);
  // The hardware keeps a little for itself: what is in the design is what was bought.
  const planned = useProject((x) => nodeCompute(x.config, s.node).ramPerNodeGb);
  const installed = f?.memGib && planned > f.memGib && f.memGib >= planned * 0.92 ? planned : null;
  const facts: [string, ReactNode][] = [
    [
      t.address,
      s.address && (
        <span className="font-mono">
          {s.address}
          {!s.addressRead && <span className={`font-sans ${muted}`}> ({t.planned})</span>}
        </span>
      ),
    ],
    [
      t.bmc,
      s.bmc &&
        (s.bmcReal ? (
          <a
            href={`https://${s.bmc}`}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-accent-700 underline underline-offset-2 dark:text-accent-400"
          >
            {s.bmc}
          </a>
        ) : (
          t.bmcPlanned(s.bmc)
        )),
    ],
    [t.version, version(s)],
    [t.model, f && [f.hardware.vendor, f.hardware.product].filter(Boolean).join(' ')],
    [t.serial, f?.hardware.serial && <span className="font-mono">{f.hardware.serial}</span>],
    [
      t.rack,
      s.rack ? (
        t.rackAt(s.rack.name, s.rack.from, s.rack.to)
      ) : (
        <a href={toHash({ view: 'wizard', step: 'rooms' })} className={link}>
          {t.toRack}
        </a>
      ),
    ],
    [t.cpu, f?.cpu && t.cpuText(f.cpu.model, f.cpu.sockets, f.cpu.sockets * f.cpu.coresPerSocket)],
    [
      t.ram,
      f?.memGib && (installed ? t.ramOf(num(installed), num(f.memGib)) : t.gb(num(f.memGib))),
    ],
    [t.bios, f?.hardware.bios],
    [
      t.readAt,
      f &&
        new Date(f.collectedAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
    ],
  ];
  const least = f?.memoryPeaks?.month?.ram ?? f?.memoryPeaks?.day?.ram;
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <a
            href={toHash({ view: 'servers' })}
            className={`inline-flex items-center gap-1 text-sm ${link}`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {t.back}
          </a>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight wrap-anywhere">{s.host}</h1>
          <p className="mt-1 text-sm">
            <State s={s} />
            {s.label && <span className={muted}> · {s.label}</span>}
          </p>
        </div>
        {s.address && (
          <a
            href={`https://${s.address}:8006`}
            target="_blank"
            rel="noreferrer"
            title={t.webTitle(s.host)}
            className="inline-flex items-center gap-2 rounded-sm border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
            {t.web}
          </a>
        )}
      </header>
      <StraysNote node={s.node} />
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {s.guests !== null && !alone && (
          <li>
            <a href={toHash({ view: 'maintenance', node: s.node })} className={link}>
              {T.guided.maintenance.short}
            </a>
          </li>
        )}
        <li>
          <a href={toHash({ view: 'trouble', node: s.node })} className={link}>
            {T.trouble.help}
          </a>
        </li>
        <li>
          <a
            href={toHash({ view: 'change', repair: { kind: 'server', node: s.node } })}
            className={link}
          >
            {T.trouble.replace}
          </a>
        </li>
      </ul>
      {wrong.length > 0 && (
        <FormSection id="server-wrong" title={T.output.operation.wrong(wrong.length)}>
          <LineBox>
            <CheckLines lines={wrong} rows />
          </LineBox>
        </FormSection>
      )}
      <FormSection id="server-facts" title={t.facts} {...(f ? {} : { description: t.notRead })}>
        <dl className="grid grid-cols-1 gap-x-8 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div
              key={k}
              className="flex justify-between gap-4 border-b border-slate-200 py-2 dark:border-slate-800"
            >
              <dt className={muted}>{k}</dt>
              <dd className="text-right wrap-anywhere">
                {v || <span className={muted}>{t.notKnown}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </FormSection>
      <FormSection
        id="server-guests"
        title={was ? t.guests : s.guests ? t.guestsOn(s.guests.length) : t.guests}
      >
        {!was && (
          <div className="max-w-md text-sm">
            <p className="mb-1 font-medium">{t.load}</p>
            <Load s={s} />
            <p className={`mt-1 text-xs ${muted}`}>{t.loadText}</p>
            {least && (
              <p className={`mt-1 text-xs ${muted}`}>
                {t.leastRam(
                  num(least.freeGb),
                  new Date(least.at).toLocaleDateString(dates, { dateStyle: 'medium' }),
                )}
              </p>
            )}
          </div>
        )}
        <WereOn node={s.node} />
        {was ? null : !s.guests ? (
          <p className="text-sm">{t.guestsUnknown}</p>
        ) : s.guests.length === 0 ? (
          <p className="text-sm">{t.noGuests}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {s.guests.map((g) => (
              <li key={g.id} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                <a href={toHash({ view: 'guests', guest: g.id })} className={link}>
                  {g.name || g.id} <span className="font-normal">({g.id})</span>
                </a>
                <span className={`tabular-nums ${muted}`}>
                  {[
                    g.running ? t.running : t.stopped,
                    `${g.cores} vCPU`,
                    t.gb(num(g.memoryGb)),
                    g.check?.ha && t.ha,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </FormSection>
      {s.guests !== null && !alone && (
        <FormSection id="server-services" title={T.services.hits.onServer}>
          <ServerLoss node={s.node} />
          <ServiceHits
            guests={running.map((g) => g.id)}
            names={new Map(running.map((g) => [g.id, g.name]))}
            fine={T.services.hits.onServerNone}
            after={(h) =>
              h.guests.every((id) => running.find((g) => g.id === id)?.check?.ha)
                ? T.services.hits.again
                : T.services.hits.byHand
            }
          />
        </FormSection>
      )}
      <ServerFiles s={s} />
      <FormSection id="server-updates" title={t.updates}>
        <p className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Updates s={s} />
          <a
            href={toHash({ view: 'updates' })}
            className={`inline-flex items-center gap-1 ${link}`}
          >
            {t.toUpdates}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </p>
      </FormSection>
      {f && f.disks.length > 0 && (
        <FormSection id="server-disks" title={t.disks(f.disks.length)}>
          <Table
            head={[t.disk, t.size, t.wear, t.usedFor, t.model, t.serial]}
            rows={f.disks.map((d) => [
              <span className="font-mono">{d.name}</span>,
              bytes(d.sizeBytes),
              typeof d.wear?.used === 'number'
                ? T.storage.step.ssdWear.life(String(Math.round(d.wear.used)))
                : d.rotational && (d.wear || d.asleep)
                  ? T.storage.step.ssdWear.states[diskState(d)]
                  : '–',
              purposeOf(config, Object.values(currentReads(servers ?? {})), f, d.name, {
                system: T.storage.disks.system,
                cephOdd: T.engine.report.inventory.cephOdd,
                cephLike: T.engine.report.inventory.cephLike,
              }) || (d.used ? t.used : t.free),
              d.model || '–',
              <span className="font-mono text-xs">{d.serial || '–'}</span>,
            ])}
          />
        </FormSection>
      )}
      {f && f.nics.length > 0 && (
        <FormSection id="server-ports" title={t.ports(f.nics.length)}>
          <Table
            head={[t.port, t.speed, t.goesTo, t.mac]}
            rows={f.nics.map((n) => {
              const to = f.live.neighbours?.find((x) => x.nic === n.name);
              return [
                <span className="font-mono">{n.name}</span>,
                t.speedText(gbps(n.speedMbps), gbps(n.maxMbps)),
                to ? [to.name, to.port].filter(Boolean).join(' · ') : '–',
                <span className="font-mono text-xs">{n.mac || '–'}</span>,
              ];
            })}
          />
        </FormSection>
      )}
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <PhoneTable>
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800">
            {head.map((h, i) => (
              <th key={i} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className={row}>
              {cells.map((c, j) => (
                <td key={j} className="py-1.5 pr-4 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </PhoneTable>
  );
}
