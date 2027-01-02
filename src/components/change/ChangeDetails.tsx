// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { lineText, toOrder } from '../../engine/billOfMaterials.ts';
import { leftToOrder } from '../../lib/orderOfChange.ts';
import { restartedSince } from '../../engine/changeGuests.ts';
import { DEFAULT_SAFETY_MINUTES } from '../../engine/netback.ts';
import { CircleAlert } from 'lucide-react';
import { formatTb } from '../../engine/cephCapacity.ts';
import { interruptionOf, type ChangePlan } from '../../engine/changePlan.ts';
import type { NetworkRisk } from '../../engine/networkChange.ts';
import type { Finding } from '../../engine/rulesEngine.ts';
import type { StorageClass } from '../../engine/storageChange.ts';
import { MESSAGES, useLocale, useT } from '../../i18n/index.ts';
import type { Change } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { toHash } from '../../lib/hashNav.ts';
import { OrderDownloads } from '../output/OrderDownloads.tsx';
import { SEVERITY_STYLE } from '../health/severity.ts';

const RISKS: readonly NetworkRisk[] = ['cluster', 'server', 'none'];
const CLASSES: StorageClass[] = ['move', 'rewrite', 'settings'];
const CLASS_STYLE: Record<StorageClass, string> = {
  settings: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  rewrite: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  move: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
};

const RISK_STYLE: Record<NetworkRisk, string> = {
  none: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  server: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  cluster: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
};

/** What the change does to the network and the storage, what to order and what the review says. */
export function ChangeDetails({ plan, change }: { plan: ChangePlan; change: Change }) {
  const setMinutes = useProject((s) => s.setSafetyMinutes);
  const config = useProject((s) => s.config);
  const preparing = useProject((s) => s.preparing !== undefined);
  const locale = useLocale();
  const t = useT();
  const c = t.projects.change;
  const servers = useProject((x) => x.servers);
  const guests = useProject((x) => x.guests);
  const restarts = useProject((x) => restartedSince(x.guests, change.guests));
  const e = MESSAGES[locale].engine.change;
  const stands = interruptionOf({ ...plan, guestEdits: restarts > 0 });
  const network = plan.items.flatMap((i) => (i.kind === 'network' ? [i] : []));
  const storage = plan.items.flatMap((i) => (i.kind === 'storage' ? [i] : []));
  /** Only what is really a step below is announced. */
  const perServer = plan.change.some((s) => /^change\.net(-last)?\./.test(s.id));
  /** With the disks as they were read and the models somebody has entered: the same as in its files. */
  const wanted = useMemo(
    () => toOrder(leftToOrder(change, { config, servers, guests }, locale)),
    [change, config, servers, guests, locale],
  );
  const begun = change.sent !== undefined;
  return (
    <div>
      <p className="mt-3 text-sm">
        <span className="font-semibold">{e.interruption.title}</span>{' '}
        {restarts > 0 && `${e.interruption.restarts(restarts)} `}
        {restarts > 0 && ['none', 'guestEdits', 'slower'].includes(stands)
          ? e.interruption[stands === 'slower' ? 'slowerToo' : 'guestEdits']
          : e.interruption[stands]}{' '}
        {/* prettier-ignore */}
        {plan.vms.length > 0 &&
          ` ${e.interruption.vms(plan.vms.slice(0, 8).join(', ') + (plan.vms.length > 8 ? ` … (${plan.vms.length})` : ''))}`}
      </p>
      {network.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold">{c.network}</h3>
          {RISKS.filter((r) => network.some((n) => n.risk === r)).map((r) => (
            <div key={r} className="mt-2">
              <p className="text-sm">
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${RISK_STYLE[r]}`}>
                  {e.network.risk[r]}
                </span>{' '}
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {e.network.riskHint[r]}{' '}
                  {r === 'server'
                    ? perServer
                      ? e.network.planned
                      : e.network.plannedOnce
                    : r === 'none'
                      ? e.network.plannedNone
                      : network.some((n) => n.risk === 'cluster' && n.change.area !== 'zone')
                        ? `${e.network.plannedCluster}${network.some((n) => n.change.area === 'zone') ? ` ${e.network.zonePending}` : ''}`
                        : e.network.pending}
                </span>
              </p>
              {r === 'server' && perServer && (
                <label className="mt-1 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  {e.network.minutesLabel}
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={change.safetyMinutes ?? DEFAULT_SAFETY_MINUTES}
                    onChange={(ev) => setMinutes(Number(ev.target.value))}
                    className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              )}
              <ul className="mt-1 list-disc pl-5 text-sm">
                {network
                  .filter((n) => n.risk === r)
                  .map((n) => {
                    const text = e.network.describe(
                      n.change,
                      n.change.area === 'vlan' ? t.common.labels.trafficRole[n.change.role] : '',
                    );
                    return <li key={text}>{text}</li>;
                  })}
              </ul>
            </div>
          ))}
        </>
      )}
      {storage.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold">{c.storage}</h3>
          {CLASSES.filter((k) => storage.some((s) => s.class === k)).map((k) => (
            <div key={k} className="mt-2">
              <p className="text-sm">
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${CLASS_STYLE[k]}`}>
                  {e.storage.cls[k]}
                </span>{' '}
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {e.storage.clsHint[k]}
                </span>
              </p>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {storage
                  .filter((s) => s.class === k)
                  .map((s) => {
                    const text = e.storage.describe(s.change, t.common.labels.primaryStorage);
                    return (
                      <li key={text}>
                        {text}
                        <span className="block text-xs text-slate-600 dark:text-slate-400">
                          {e.storage.planned}
                        </span>
                        {s.space && (
                          <span
                            className={`block text-xs ${s.space.state === 'over' ? 'font-medium text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-400'}`}
                          >
                            {e.storage.space(s.space, formatTb)}
                          </span>
                        )}
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </>
      )}
      {begun && wanted.length === 0 && (
        <p id="change-order" className="mt-3 text-sm">
          {t.output.order.isOrdered}
        </p>
      )}
      {wanted.length > 0 && (
        <>
          <h3 id="change-order" className="mt-3 text-sm font-semibold">
            {begun ? c.orderRest : c.order}
          </h3>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {wanted.map((l) => (
              <li key={l.id}>
                {l.count}× {lineText(l)}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-col gap-1.5">
            <OrderDownloads
              lines={(l) => leftToOrder(change, { config, servers, guests }, l, true)}
              rest={begun}
            />
            {/* That page is about the cluster, not about what is only prepared. */}
            <p className="text-xs text-slate-600 dark:text-slate-400" hidden={preparing}>
              {t.output.order.changeNote}{' '}
              <a
                href={toHash({ view: 'output', tab: 'order' })}
                className="font-medium underline underline-offset-2"
              >
                {t.engine.bom.title}
              </a>
            </p>
          </div>
        </>
      )}
      {(plan.rules.added.length > 0 || plan.rules.resolved.length > 0) && (
        <>
          <h3 className="mt-3 text-sm font-semibold">{c.rules}</h3>
          <ul className="mt-1 flex flex-col gap-1 text-sm">
            {plan.rules.added.map((f) => (
              <RuleLine key={`+${f.ruleId}`} finding={f} tag={c.rulesNew} />
            ))}
            {plan.rules.resolved.map((f) => (
              <RuleLine key={`-${f.ruleId}`} finding={f} tag={c.rulesResolved} resolved />
            ))}
          </ul>
        </>
      )}
      {plan.unplanned.length > 0 && (
        <>
          <h3 className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
            <CircleAlert className="h-4 w-4" aria-hidden />
            {c.unplanned}
          </h3>
          <ul className="mt-1 list-disc pl-5 text-sm text-slate-700 dark:text-slate-300">
            {plan.unplanned.map((a) => (
              <li key={a}>{e.unplanned[a]}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function RuleLine({
  finding,
  tag,
  resolved,
}: {
  finding: Finding;
  tag: string;
  resolved?: boolean;
}) {
  const t = useT();
  const style = SEVERITY_STYLE[finding.severity];
  const Icon = style.icon;
  return (
    <li className="flex items-start gap-2">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${resolved ? 'text-slate-400' : style.text}`}
        aria-hidden
      />
      <span className={resolved ? 'text-slate-600 line-through dark:text-slate-400' : ''}>
        <span className="sr-only">{t.common.labels.severity[finding.severity]}: </span>
        {finding.title}
      </span>
      <span className="ml-auto shrink-0 rounded bg-slate-500/10 px-1.5 text-xs text-slate-700 dark:text-slate-300">
        {tag}
      </span>
    </li>
  );
}
