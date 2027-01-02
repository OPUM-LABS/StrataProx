// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowLeft, ArrowRight, CircleCheck, CircleHelp, Plus, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { buildDeploymentPlan } from '../../engine/deploymentPlan.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { customerEvents, needsSomebody, standingOf } from '../../lib/customerOverview.ts';
import { stepTitleIn } from '../../lib/planNext.ts';
import { customerName } from '../../lib/rightsText.ts';
import { toHash, type Route } from '../../lib/routes.ts';
import { isAdmin } from '../../lib/service.ts';
import { workFor, type Access } from '../../store/access.ts';
import { homeOf } from '../../store/newProject.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import { EventList } from '../home/EventList.tsx';
import { EndingFiles } from '../files/EndingFiles.tsx';
import { FilesPanel } from '../files/FilesPanel.tsx';
import { ProjectTile } from '../projects/ProjectTile.tsx';
import { Box } from '../ui/Box.tsx';
import { Button } from '../ui/Button.tsx';
import { ClustersTogether } from './ClustersTogether.tsx';
import { CustomerLogo } from './CustomerLogo.tsx';
import { CustomerPanel } from './CustomerPanel.tsx';
import { OwnNumber } from './OwnNumber.tsx';
import { useCustomerCards, type CustomerProject } from './useCustomerCards.ts';

const EVENTS = 8;
const muted = 'text-sm text-slate-600 dark:text-slate-400';

/** Everything about one customer: what needs somebody, their projects, and for administrators the settings. */
export function CustomerView({
  customer,
  onOpen,
  onCreate,
  onResult,
  onLeft,
}: {
  customer: Access['customers'][number];
  onOpen: (route: Route) => void;
  onCreate: () => void;
  onResult: (result: LibraryResult) => void;
  onLeft: (name: string, keys: string[]) => void;
}) {
  const t = useT();
  const c = t.customers;
  const cs = t.projects.customers;
  const locale = useLocale();
  const index = useLibraryIndex();
  const { local } = useProjectSync();
  const { projects, ends, deployments, lookAgain } = useCustomerCards(customer.id);
  const theirs = ends.filter((f) => f.customer === customer.id);
  const all = useMemo(() => projects.get(customer.id) ?? [], [projects, customer.id]);
  const now = all.filter((p) => !p.kept);
  const name = customerName(customer, t);
  const events = useMemo(
    () =>
      customerEvents(
        all.filter((p) => !p.kept).map(({ entry, data }) => ({ ...entry, data })),
      ).slice(0, EVENTS),
    [all],
  );
  const stepTitle = (key: string, id?: string) => {
    const config = all.find((p) => p.entry.id === id)?.data.config;
    return config
      ? stepTitleIn(buildDeploymentPlan(config, planNetwork(config), locale), key)
      : key;
  };
  const open = (p: CustomerProject) => {
    if (p.entry.id !== index.activeId) {
      const r = projectLibrary().switchTo(p.entry.id);
      onResult(r);
      if (!r.ok) return;
    }
    onOpen(homeOf(p.data));
  };
  return (
    <>
      <a
        href={toHash({ view: 'customers' })}
        className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {c.back}
      </a>
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <CustomerLogo customer={customer} name={name} size="large" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{name}</h1>
          <p className={`mt-1 ${muted}`}>
            <OwnNumber kind="customers" number={customer.number} />
            {customer.number && ' · '}
            {cs.projects(now.length)}
          </p>
        </div>
        {customer.right === 'edit' && (
          <Button
            variant={all.length === 0 ? 'primary' : 'secondary'}
            icon={<Plus className="h-4 w-4" aria-hidden />}
            onClick={() => {
              workFor(customer.id);
              onCreate();
            }}
          >
            {cs.newProject}
          </Button>
        )}
      </header>
      {now.length > 0 && (theirs.length === 0 || now.some((p) => needsSomebody(p.card))) && (
        <Needs projects={now} onOpen={open} />
      )}
      {theirs.length > 0 && (
        <Box title={t.files.ends.due(theirs.length)}>
          <EndingFiles
            files={theirs}
            projectOf={(id) => all.find((p) => p.entry.id === id)?.entry.name ?? ''}
          />
        </Box>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{c.projects}</h2>
        {all.length === 0 ? (
          <p className="text-sm">{cs.noProject}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[...now, ...all.filter((p) => p.kept)].map(({ entry }) => (
              <ProjectTile
                key={entry.id}
                entry={entry}
                active={entry.id === index.activeId}
                local={local.includes(entry.id)}
                deploying={deployments.some((d) => d.projectId === entry.id)}
                onOpen={onOpen}
                onResult={(r) => {
                  onResult(r);
                  lookAgain();
                }}
              />
            ))}
          </ul>
        )}
      </section>
      {(now.length > 1 || customer.fit?.partial) && (
        <ClustersTogether customer={customer} projects={now} onResult={onResult} />
      )}
      <Box title={t.files.title}>
        <p className={muted}>{t.files.ofCustomer}</p>
        <FilesPanel
          key={customer.id}
          customer={customer.id}
          customerName={name}
          projects={now.map((p) => p.entry)}
          mayAdd={customer.right === 'edit'}
        />
        <p className="text-[13px] text-slate-600 dark:text-slate-400">{t.files.more}</p>
      </Box>
      {events.length > 0 && (
        <Box title={c.events}>
          <EventList list={events} stepTitle={stepTitle} />
        </Box>
      )}
      {isAdmin && (
        <Box title={c.settings}>
          <p className={muted}>{c.settingsText}</p>
          <CustomerPanel
            id={customer.id}
            projects={all.map((p) => p.entry.id).join()}
            onChanged={() => void serviceProjects()?.pass()}
            onLeft={onLeft}
          />
        </Box>
      )}
    </>
  );
}

/** What is wrong, due or begun, by project; or that nothing is. */
function Needs({
  projects,
  onOpen,
}: {
  projects: readonly CustomerProject[];
  onOpen: (p: CustomerProject) => void;
}) {
  const t = useT();
  const c = t.customers;
  const p = t.projects.page;
  const standing = standingOf(projects.map((x) => x.card));
  const list = projects.filter((x) => needsSomebody(x.card));
  if (list.length === 0) {
    const well = standing === 'well';
    const Icon = well ? CircleCheck : CircleHelp;
    return (
      <div
        className={`flex items-start gap-3 rounded-md border-l-4 px-4 py-3 font-semibold ${well ? 'border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-500/10' : 'border-slate-400 bg-white dark:bg-slate-900'}`}
      >
        <Icon
          className={`mt-0.5 h-5 w-5 shrink-0 ${well ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}
          aria-hidden
        />
        {c.standing[standing]}
      </div>
    );
  }
  return (
    <section className="flex flex-col gap-2 rounded-md border-l-4 border-amber-500 bg-amber-50 px-4 py-3 dark:bg-amber-500/10">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <TriangleAlert className="h-5 w-5 text-amber-700 dark:text-amber-400" aria-hidden />
        {c.needsTitle}
      </h2>
      <ul className="flex flex-col divide-y divide-amber-500/30">
        {list.map((x) => (
          <li key={x.entry.id}>
            <button
              type="button"
              onClick={() => onOpen(x)}
              className="flex w-full cursor-pointer items-start justify-between gap-3 py-2 text-left text-sm hover:underline focus-visible:outline-2 focus-visible:outline-accent-500"
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="font-semibold">{x.entry.name}</span>
                {': '}
                {[
                  x.card.problems > 0
                    ? (x.card.stale ? p.problemsThen : p.problems)(x.card.problems)
                    : '',
                  x.card.worst,
                  ...x.card.left,
                  x.card.due > 0 ? p.due(x.card.due) : '',
                  x.card.rounds.length > 0 ? c.begun : '',
                  x.card.change !== null ? t.projects.change.openOf(x.card.change) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 opacity-70" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
