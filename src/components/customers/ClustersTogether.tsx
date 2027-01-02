// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { openPage } from '../../lib/hashNav.ts';
import { ArrowRight, CircleCheck, ShieldCheck, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  clusterFit,
  FIT_ROWS,
  fitCell,
  freeCell,
  freeStart,
  guestIdsOf,
  ROW_KINDS,
  type FitCluster,
  type FitFinding,
  type FitPlace,
} from '../../engine/clusterFit.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { FIT_LINKS, isCompared, type FitChange } from '../../lib/customerFit.ts';
import { goToField } from '../../lib/focusField.ts';
import { changeFit } from '../../lib/serviceApi.ts';
import { createDefaultConfig } from '../../model/defaults.ts';
import { withStartValues } from '../../model/startValues.ts';
import { makesFor, startValuesOf, useAccess, type Access } from '../../store/access.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { SEVERITY_STYLE } from '../health/severity.ts';
import { Box } from '../ui/Box.tsx';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import { QuietContext } from '../ui/short.ts';
import { Segmented } from '../ui/Segmented.tsx';
import type { CustomerProject } from './useCustomerCards.ts';
import { Unfold } from '../ui/Unfold.tsx';

const muted = 'text-[13px] text-slate-600 dark:text-slate-400';
/** Of a long list, so many are written out. */
const SHOWN = 4;
/** What stands in every design first; the free values are counted from it. */

/** What the clusters of one customer do to each other, and what a further one could use. */
export function ClustersTogether({
  customer,
  projects,
  onResult,
}: {
  customer: Access['customers'][number];
  projects: readonly CustomerProject[];
  onResult: (result: LibraryResult) => void;
}) {
  const t = useT();
  const f = t.fit;
  const { fit } = customer;
  const link = fit?.link ?? null;
  const may = customer.right === 'edit';
  const [failed, setFailed] = useState(false);
  const say = (change: FitChange) => {
    setFailed(false);
    changeFit(customer.id, change).then(
      () => void serviceProjects()?.pass(),
      () => setFailed(true),
    );
  };
  const clusters = useMemo(
    () =>
      projects
        .filter((p) => isCompared(fit, customer.id, p.entry.id))
        .map(({ entry, data }): FitCluster => ({
          ...{ id: entry.id, name: entry.name, config: data.config },
          guestIds: guestIdsOf(data),
        })),
    [projects, fit, customer.id],
  );
  const findings = useMemo(() => clusterFit(clusters, link), [clusters, link]);
  const accepted = (x: FitFinding) => fit?.accepted?.[x.key]?.print === x.print;
  const open = findings.filter((x) => !accepted(x));
  const done = findings.filter(accepted);
  const [showDone, setShowDone] = useState(false);
  const names = new Map(projects.map((p) => [p.entry.id, p.entry.name]));
  return (
    <QuietContext value={true}>
      <Box title={f.title}>
        <div className="flex flex-col gap-3">
          <fieldset disabled={!may} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <legend className="float-left mr-2 inline-flex items-center gap-1 text-sm font-medium">
              {f.compared} <Info of={f.compared}>{f.comparedHint}</Info>
            </legend>
            {projects.map(({ entry }) => (
              <label key={entry.id} className="inline-flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-accent-500"
                  checked={isCompared(fit, customer.id, entry.id)}
                  onChange={(e) => say({ projects: { [entry.id]: e.target.checked } })}
                />
                <span className="wrap-anywhere">{entry.name}</span>
              </label>
            ))}
          </fieldset>
          {clusters.length > 1 && (
            <Segmented
              label={f.link}
              hint={f.linkHint}
              value={link}
              onChange={(next) => say({ link: next })}
              options={FIT_LINKS.map((value) => ({
                value,
                label: f.links[value],
                disabled: !may,
              }))}
            />
          )}
          {failed && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {f.failed}
            </p>
          )}
          {fit?.partial && <p className="text-sm">{f.partial}</p>}
          {clusters.length < 2 ? (
            <p className={muted}>{f.tooFew}</p>
          ) : (
            link === null && (
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">{f.askLink}</p>
            )
          )}
        </div>
        {clusters.length > 1 && (
          <>
            {open.length > 0 ? (
              <ul className="flex flex-col divide-y divide-slate-200 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
                {open.map((x) => (
                  <FindingRow
                    key={x.key}
                    finding={x}
                    names={names}
                    onResult={onResult}
                    {...(may
                      ? { onAccept: () => say({ accept: { key: x.key, print: x.print } }) }
                      : {})}
                  />
                ))}
              </ul>
            ) : (
              link !== null && (
                <p className="flex items-center gap-2 text-sm font-medium">
                  <CircleCheck
                    className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                    aria-hidden
                  />
                  {f.well}
                </p>
              )
            )}
            {done.length > 0 && (
              <div className="flex flex-col gap-2">
                <Button
                  variant="ghost"
                  className="w-fit"
                  icon={<ShieldCheck className="h-4 w-4" aria-hidden />}
                  aria-expanded={showDone}
                  onClick={() => setShowDone(!showDone)}
                >
                  {f.accepted(done.length)}
                </Button>
                <Unfold open={showDone}>
                  <ul className="flex flex-col divide-y divide-slate-200 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
                    {done.map((x) => (
                      <FindingRow
                        key={x.key}
                        finding={x}
                        names={names}
                        onResult={onResult}
                        by={fit!.accepted![x.key]!}
                        {...(may
                          ? { onRevoke: () => say({ accept: { key: x.key, print: null } }) }
                          : {})}
                      />
                    ))}
                  </ul>
                </Unfold>
              </div>
            )}
            <SideBySide clusters={clusters} findings={open} customer={customer.id} />
          </>
        )}
      </Box>
    </QuietContext>
  );
}

function FindingRow({
  finding: x,
  names,
  onResult,
  onAccept,
  onRevoke,
  by,
}: {
  finding: FitFinding;
  names: ReadonlyMap<string, string>;
  onResult: (result: LibraryResult) => void;
  onAccept?: () => void;
  onRevoke?: () => void;
  by?: { by: string; at: string };
}) {
  const t = useT();
  const f = t.fit;
  const dates = useDateLocale();
  const { activeId } = useLibraryIndex();
  const style = SEVERITY_STYLE[by ? 'accepted' : x.severity];
  const Icon = style.icon;
  const tb = (n: number) => t.common.num(formatTb(n));
  const w = f.findings;
  const text =
    x.kind === 'backup'
      ? w.backup.text(x.ids ?? 0)
      : x.kind === 'backupSpace'
        ? w.backupSpace.text(tb(x.needTb!), tb(x.hasTb!))
        : w[x.kind].text;
  const netName = (p: FitPlace) =>
    p.use === undefined
      ? ''
      : p.use === 'guests' || p.use === 'oob'
        ? f.uses[p.use]
        : t.common.labels.trafficRole[p.use];
  const place = (p: FitPlace) => {
    const what = [netName(p), p.label].filter(Boolean).join(' ');
    return `${names.get(p.project) ?? ''}${what ? ` (${what})` : ''}`;
  };
  const involved = [...new Set(x.items.flatMap((i) => i.in.map((p) => p.project)))];
  const go = (project: string) => {
    if (project !== activeId) {
      const r = projectLibrary().switchTo(project);
      onResult(r);
      if (!r.ok) return;
    }
    // To the VM itself, where its number is changed.
    const id = x.kind === 'vmid' ? Number(x.items[0]?.what) : 0;
    if (id) openPage({ view: 'guests', guest: id });
    else goToField(x.at.step, x.at.field);
  };
  return (
    <li className="flex items-start gap-3 px-3 py-3 text-sm">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.text}`} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="font-semibold">
          <span className="sr-only">{t.common.labels.severity[x.severity]}: </span>
          {w[x.kind].title}
        </h3>
        <p>{text}</p>
        <ul className={muted}>
          {x.items.slice(0, SHOWN).map((i) => (
            <li key={i.what} className="wrap-anywhere">
              <span translate="no" className="font-mono">
                {x.kind === 'vlan' ? f.vlan(i.what) : i.what}
              </span>
              : {i.in.map(place).join(', ')}
            </li>
          ))}
          {x.items.length > SHOWN && <li>{f.more(x.items.length - SHOWN)}</li>}
        </ul>
        {by && (
          <p className={muted}>
            {f.acceptedBy(
              by.by,
              new Date(by.at).toLocaleDateString(dates, { dateStyle: 'medium' }),
            )}
          </p>
        )}
        <div className="mt-1 flex flex-wrap gap-2">
          {involved.map((id) => (
            <Button
              key={id}
              className="px-2! py-1!"
              icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => go(id)}
            >
              {f.open(names.get(id) ?? '')}
            </Button>
          ))}
          {onAccept && (
            <Button
              className="px-2! py-1!"
              icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden />}
              onClick={onAccept}
            >
              {f.accept}
            </Button>
          )}
          {onRevoke && (
            <Button
              className="px-2! py-1!"
              icon={<Undo2 className="h-3.5 w-3.5" aria-hidden />}
              onClick={onRevoke}
            >
              {f.revoke}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

/** What each has, and what the next one could take. */
function SideBySide({
  clusters,
  findings,
  customer,
}: {
  clusters: readonly FitCluster[];
  findings: readonly FitFinding[];
  customer: string;
}) {
  const access = useAccess();
  const fresh = withStartValues(createDefaultConfig(), startValuesOf(customer, access));
  const f = useT().fit.table;
  // Only they make the next one, and only they are told what it begins with.
  const makes = makesFor(access).some((c) => c.id === customer);
  const free = freeStart(clusters, fresh);
  const cell = 'px-3 py-2 text-left align-top';
  const wrong = (row: (typeof FIT_ROWS)[number], project: string) =>
    findings.some(
      (x) =>
        ROW_KINDS[row].includes(x.kind) &&
        x.severity !== 'info' &&
        x.items.some((i) => i.in.some((p) => p.project === project)),
    );
  return (
    <div className="relative overflow-x-auto rounded-sm border border-slate-300 dark:border-slate-700">
      <table className="w-full min-w-max text-[13px]">
        <caption className="sr-only">{f.title}</caption>
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800">
            <td className={cell} />
            {clusters.map((c) => (
              <th key={c.id} scope="col" className={`${cell} max-w-64 font-semibold wrap-anywhere`}>
                {c.name}
              </th>
            ))}
            {makes && (
              <th scope="col" className={`${cell} font-semibold`}>
                {f.free}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
          {FIT_ROWS.map((row) => (
            <tr key={row}>
              <th scope="row" className={`${cell} font-normal whitespace-nowrap`}>
                {f.rows[row]}
              </th>
              {clusters.map((c) => (
                <td
                  key={c.id}
                  translate="no"
                  className={`${cell} max-w-64 font-mono wrap-anywhere ${wrong(row, c.id) ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}`}
                >
                  {fitCell(c, row) || f.nothing}
                </td>
              ))}
              {makes && (
                <td translate="no" className={`${cell} max-w-64 font-mono wrap-anywhere`}>
                  {freeCell(free, clusters, fresh, row) || f.nothing}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
