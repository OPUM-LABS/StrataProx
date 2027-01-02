// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { StepText } from '../ui/StepText.tsx';
import { StepBody } from '../output/PlanSteps.tsx';
import { osdSteps } from '../../lib/missingOsds.ts';
import {
  ArrowRight,
  CircleCheck,
  LoaderCircle,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { formatTb } from '../../engine/cephCapacity.ts';
import {
  cephNumbers,
  osdTrends,
  usedTrend,
  type CephNumbers,
  type OsdNumbers,
  type OsdTrend,
  type PoolNumbers,
} from '../../engine/cephNumbers.ts';
import { daysUntilFull, inDays, WARN_DAYS } from '../../engine/forecast.ts';
import type { TrendPoint } from '../../engine/readHistory.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { runningState } from '../../lib/operation.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { useProject } from '../../store/projectStore.ts';
import { ReadLine } from '../service/ReadLine.tsx';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { Banner } from '../ui/Banner.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Sparkline } from '../ui/Sparkline.tsx';
import { OperationPage } from './OperationPage.tsx';
import { useKeptDays } from './useOperation.ts';

const muted = 'text-slate-600 dark:text-slate-400';
const RED = 'text-red-700 dark:text-red-400';
const YELLOW = 'text-amber-700 dark:text-amber-400';
const GREEN = 'text-emerald-700 dark:text-emerald-400';
const link =
  'inline-flex items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** Numbers as this page writes them. */
function useNumbers() {
  const { common } = useT();
  return useMemo(() => {
    const n = (x: number, digits = 0) =>
      common.num(String(Math.round(x * 10 ** digits) / 10 ** digits));
    return {
      n,
      percent: (share: number) => n(share * 100),
      size: (bytes: number) => common.num(formatTb(bytes / 1e12)),
      ms: (x: number) => n(x, x < 10 ? 1 : 0),
    };
  }, [common]);
}

/** Ceph in numbers: how it is, each disk, each pool, and how they change over the nights. */
export function CephView() {
  const t = useT().ceph;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const away = useProject((s) => s.updateRound?.away !== undefined);
  const days = useKeptDays();
  const { runs, c } = useMemo(() => {
    const state = runningState({ config, servers, change, asRuns });
    return { runs: state.config, c: cephNumbers(state.config, state.servers) };
  }, [config, servers, change, asRuns]);
  const trends = useMemo(() => osdTrends(days), [days]);
  return (
    <OperationPage title={t.title} intro={t.intro}>
      {!c && !hasCeph(runs) ? (
        <Banner tone="info" title={t.none}>
          <p>{t.noneText}</p>
        </Banner>
      ) : (
        <>
          <ReadLine primary={!c?.detailed} />
          {!c?.detailed && (
            <Banner tone="info" title={t.noNumbers}>
              <p>{t.noNumbersText}</p>
            </Banner>
          )}
          {away && (
            <Banner tone="info" title={t.outNow}>
              <p>{t.outNowText}</p>
            </Banner>
          )}
          {c && (
            <>
              <Now c={c} trend={usedTrend(days)} />
              <MissingOsds />
              <Disks c={c} trends={trends} />
              {c.pools.length > 0 && <Pools pools={c.pools} />}
            </>
          )}
        </>
      )}
    </OperationPage>
  );
}

/** Disks of a server that are planned for Ceph and not in it, with the way in. */
function MissingOsds() {
  const t = useT().ceph;
  const locale = useLocale();
  const [now] = useState(() => Date.now());
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  // An open change has the step in its own plan.
  const open = useProject((s) => s.change !== undefined);
  const list = useMemo(
    () => (open ? [] : osdSteps({ config, servers, guests }, now, locale)),
    [open, config, servers, guests, now, locale],
  );
  return list.map(({ host, step }) => (
    <FormSection
      key={host}
      id={`ceph-missing-${host}`}
      title={t.missing.title(host)}
      description={t.missing.text}
    >
      <p className="text-sm">
        <StepText text={step.detail} />
      </p>
      <StepBody step={step} />
    </FormSection>
  ));
}

function Tile({
  title,
  icon: Icon,
  tone,
  value,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  tone?: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-sm border border-slate-200 p-3 dark:border-slate-800">
      <h3 className={`text-xs font-medium ${muted}`}>{title}</h3>
      <p className={`flex items-start gap-1.5 text-sm font-semibold ${tone ?? ''}`}>
        {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
        <span className="min-w-0">{value}</span>
      </p>
      <div className={`flex flex-col gap-1 text-xs ${muted}`}>{children}</div>
    </div>
  );
}

/** How full something is; the line marks where it becomes too much. */
function Bar({ share, limit, tone }: { share: number; limit?: number | null; tone: string }) {
  return (
    <span className="relative block h-2 w-full bg-slate-200 dark:bg-slate-800" aria-hidden>
      <span
        className={`block h-full ${tone}`}
        style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }}
      />
      {limit !== null && limit !== undefined && (
        <span
          className="absolute -top-0.5 h-3 w-0.5 bg-slate-900 dark:bg-slate-100"
          style={{ left: `${Math.min(100, limit * 100)}%` }}
        />
      )}
    </span>
  );
}

function Now({ c, trend }: { c: CephNumbers; trend: TrendPoint[] }) {
  const t = useT().ceph;
  const locale = useLocale();
  const dates = useDateLocale();
  const f = useNumbers();
  const well = c.health === 'HEALTH_OK';
  const over = c.used !== null && c.limit !== null && c.used > c.limit;
  const left = daysUntilFull(trend);
  const mb = (bytes: number) => f.n(bytes / 1e6, bytes < 1e7 ? 1 : 0);
  const day = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' });
  const DATA = {
    good: { icon: CircleCheck, tone: GREEN },
    works: { icon: LoaderCircle, tone: YELLOW },
    bad: { icon: OctagonAlert, tone: RED },
  } as const;
  return (
    <FormSection
      id="ceph-now"
      title={t.at}
      description={t.asOf(
        new Date(c.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          title={t.health}
          icon={well ? CircleCheck : c.health === 'HEALTH_ERR' ? OctagonAlert : TriangleAlert}
          tone={well ? GREEN : c.health === 'HEALTH_ERR' ? RED : YELLOW}
          value={<span className="font-mono">{c.health ?? '–'}</span>}
        >
          {c.problems.length === 0
            ? well && <p>{t.healthOk}</p>
            : c.problems.map((p) => (
                <p key={p} className="wrap-anywhere" translate="no">
                  {p}
                </p>
              ))}
        </Tile>
        {c.used !== null && (
          <Tile
            title={t.space}
            {...(over ? { icon: TriangleAlert, tone: RED } : {})}
            value={
              trend.length > 1 ? (
                <Sparkline
                  points={trend}
                  value={`${f.percent(c.used)} %`}
                  label={(p) => t.point(day(p.day), `${f.n(p.value, 1)} %`)}
                  from={0}
                  to={100}
                />
              ) : (
                `${f.percent(c.used)} %`
              )
            }
          >
            <Bar share={c.used} limit={c.limit} tone={over ? 'bg-red-600' : 'bg-accent-500'} />
            {c.limit !== null && (
              <p>{(over ? t.spaceOver : t.spaceLimit)(f.percent(c.limit), c.heals)}</p>
            )}
            {left !== null && (
              <p className={left <= WARN_DAYS ? `font-medium ${RED}` : ''}>
                {t.trendFull(inDays(left, locale))}
              </p>
            )}
          </Tile>
        )}
        {c.data && (
          <Tile title={t.data} {...DATA[c.data.state]} value={t.dataState[c.data.state]}>
            <p>{t.parts(f.n(c.data.parts))}</p>
            {c.degraded > 0 && <p>{t.degraded(f.n(c.degraded * 100, 1))}</p>}
            {c.misplaced > 0 && <p>{t.misplaced(f.n(c.misplaced * 100, 1))}</p>}
            {c.data.state !== 'good' && (
              <ul translate="no" className="font-mono">
                {c.data.states.map((s) => (
                  <li key={s.state} className="wrap-anywhere">
                    {s.count} {s.state}
                  </li>
                ))}
              </ul>
            )}
          </Tile>
        )}
        {c.traffic && (
          <Tile title={t.traffic} value={t.writes(mb(c.traffic.written), f.n(c.traffic.writes))}>
            <p>{t.reads(mb(c.traffic.read), f.n(c.traffic.reads))}</p>
            {c.traffic.repaired > 0 && <p>{t.repairs(mb(c.traffic.repaired))}</p>}
          </Tile>
        )}
      </div>
    </FormSection>
  );
}

type Sort = 'server' | 'full' | 'slow';
/** As they are written elsewhere; a kind somebody made up stays as it is. */
const KIND: Record<string, string> = { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' };
const byServer = (a: OsdNumbers, b: OsdNumbers) =>
  a.host.localeCompare(b.host, 'en', { numeric: true }) || a.id - b.id;
const SORT: Record<Sort, (a: OsdNumbers, b: OsdNumbers) => number> = {
  server: byServer,
  full: (a, b) => (b.used ?? -1) - (a.used ?? -1) || byServer(a, b),
  slow: (a, b) => (b.ms ?? -1) - (a.ms ?? -1) || byServer(a, b),
};
const head = `py-1.5 pr-4 text-xs font-medium ${muted}`;
const row = 'border-b border-slate-200 align-top last:border-0 dark:border-slate-800';

function Disks({ c, trends }: { c: CephNumbers; trends: ReadonlyMap<number, OsdTrend> }) {
  const t = useT().ceph;
  const f = useNumbers();
  const [sort, setSort] = useState<Sort>('server');
  const list = useMemo(() => [...c.osds].sort(SORT[sort]), [c.osds, sort]);
  const slow = c.osds.some((o) => o.marks.includes('slow'));
  return (
    <FormSection id="ceph-disks" title={t.disks} description={t.disksText} terms={['osd']}>
      {c.uneven && (
        <p className="flex max-w-prose items-start gap-2 text-sm">
          <TriangleAlert className={`mt-0.5 h-4 w-4 shrink-0 ${YELLOW}`} aria-hidden />
          <span>
            <InlineCode text={t.uneven(f.percent(c.uneven.from), f.percent(c.uneven.to))} />
          </span>
        </p>
      )}
      {c.detailed && (
        <Segmented
          label={t.sort}
          size="sm"
          value={sort}
          options={(['server', 'full', 'slow'] as const).map((v) => ({
            value: v,
            label: t.sorts[v],
          }))}
          onChange={setSort}
        />
      )}
      {/* `relative`: what is only for screen readers scrolls with the table. */}
      <PhoneTable>
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              {[t.disk, t.server, t.used, t.time, t.pgs, t.state].map((h) => (
                <th key={h} scope="col" className={head}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((o) => (
              <Disk key={o.id} o={o} trend={trends.get(o.id)} />
            ))}
          </tbody>
        </table>
      </PhoneTable>
      {slow && <p className={`max-w-prose text-sm ${muted}`}>{t.slowTodo}</p>}
      {c.osds.some((o) => o.marks.length > 0) && (
        <a href={toHash({ view: 'change' })} className={link}>
          {t.replace}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      )}
    </FormSection>
  );
}

function Disk({ o, trend }: { o: OsdNumbers; trend: OsdTrend | undefined }) {
  const t = useT().ceph;
  const f = useNumbers();
  const full = o.marks.includes('full');
  const slow = o.marks.includes('slow');
  const often = trend && trend.reads > 1 && trend.slow > 0;
  return (
    <tr className={row} data-osd={o.id}>
      <th scope="row" className="py-2 pr-4 text-left font-normal">
        <span className="font-mono" translate="no">
          osd.{o.id}
        </span>
        <span className={`block text-xs ${muted}`}>
          {[KIND[o.kind] ?? o.kind, o.sizeBytes === null ? '' : f.size(o.sizeBytes)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </th>
      <td className="py-2 pr-4 font-mono">{o.host}</td>
      <td className="w-40 py-2 pr-4 tabular-nums">
        {o.used === null ? (
          '–'
        ) : (
          <span className="flex flex-col gap-1">
            <span className={full ? `font-medium ${RED}` : ''}>{f.percent(o.used)} %</span>
            <Bar share={o.used} tone={full ? 'bg-red-600' : 'bg-accent-500'} />
          </span>
        )}
      </td>
      <td className="py-2 pr-4 tabular-nums">
        {o.ms === null ? (
          '–'
        ) : (
          <span className={slow ? `font-medium ${RED}` : ''}>{f.ms(o.ms)} ms</span>
        )}
        {slow && o.usual !== undefined && (
          <span className={`block text-xs ${muted}`}>{t.usual(f.ms(o.usual))}</span>
        )}
        {often && (
          <span className={`block text-xs ${muted}`}>{t.often(trend.slow, trend.reads)}</span>
        )}
      </td>
      <td className="py-2 pr-4 tabular-nums">{o.pgs === null ? '–' : f.n(o.pgs)}</td>
      <td className="py-2">
        {o.marks.length === 0 ? (
          <span className={`inline-flex items-center gap-1 ${GREEN}`}>
            <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
            {t.well}
          </span>
        ) : (
          <span
            className={`inline-flex items-start gap-1 font-medium ${o.marks[0] === 'out' ? YELLOW : RED}`}
          >
            <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {o.marks.map((m) => t.marks[m]).join(', ')}
          </span>
        )}
      </td>
    </tr>
  );
}

function Pools({ pools }: { pools: PoolNumbers[] }) {
  const t = useT().ceph;
  const f = useNumbers();
  return (
    <FormSection id="ceph-pools" title={t.pools}>
      <PhoneTable>
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              {[t.pool, t.copies, t.stored, t.used, t.free, t.pgs].map((h) => (
                <th key={h} scope="col" className={head}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pools.map((p) => (
              <tr key={p.name} className={row}>
                <th scope="row" className="py-2 pr-4 text-left font-mono font-normal">
                  {p.name}
                </th>
                <td className="py-2 pr-4">{t.copiesOf(p.size, p.minSize)}</td>
                <td className="py-2 pr-4 tabular-nums">
                  {p.storedBytes === null ? '–' : f.size(p.storedBytes)}
                </td>
                <td className="w-40 py-2 pr-4 tabular-nums">
                  {p.used === null ? (
                    '–'
                  ) : (
                    <span className="flex flex-col gap-1">
                      {f.percent(p.used)} %
                      <Bar share={p.used} tone={p.used >= 0.85 ? 'bg-red-600' : 'bg-accent-500'} />
                    </span>
                  )}
                </td>
                <td className="py-2 pr-4 tabular-nums">
                  {p.freeBytes === null ? '–' : f.size(p.freeBytes)}
                </td>
                <td className="py-2 tabular-nums">{p.pgs === null ? '–' : f.n(p.pgs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PhoneTable>
    </FormSection>
  );
}
