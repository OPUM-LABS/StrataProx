// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectCard } from '../../lib/projectCard.ts';
import { Building2, CircleCheck, CircleHelp, PencilRuler, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import {
  customerNeeds,
  needsSomebody,
  standingOf,
  type Standing,
} from '../../lib/customerOverview.ts';
import { countedCustomers } from '../../lib/landing.ts';
import { customerName } from '../../lib/rightsText.ts';
import { toHash, type Route } from '../../lib/routes.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useAccess } from '../../store/access.ts';
import type { LibraryResult } from '../../store/projectLibrary.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { CustomerLogo } from './CustomerLogo.tsx';
import { CustomerView } from './CustomerView.tsx';
import { OwnNumber } from './OwnNumber.tsx';
import { NewCustomer } from './NewCustomer.tsx';
import { useCustomerCards } from './useCustomerCards.ts';

/** From so many on, a field finds one by the name. */
const MANY = 7;

const LOOK: Record<Standing, { icon: typeof CircleCheck; className: string }> = {
  needs: { icon: TriangleAlert, className: 'text-amber-700 dark:text-amber-400' },
  unknown: { icon: CircleHelp, className: 'text-slate-600 dark:text-slate-400' },
  well: { icon: CircleCheck, className: 'text-emerald-700 dark:text-emerald-400' },
  planned: { icon: PencilRuler, className: 'text-slate-600 dark:text-slate-400' },
  empty: { icon: CircleHelp, className: 'text-slate-600 dark:text-slate-400' },
};

interface Props {
  onOpen: (route: Route) => void;
  onCreate: () => void;
  onResult: (result: LibraryResult) => void;
}

/** All customers at a glance, or the page of one of them. */
export function CustomersView({ id, ...props }: Props & { id?: string | undefined }) {
  const t = useT();
  const leave = t.projects.customers.leave;
  const access = useAccess();
  const { status } = useProjectSync();
  const [left, setLeft] = useState<{ name: string; keys: string[] } | null>(null);
  const one = access.customers.find((c) => c.id === id);
  if (!hasService)
    return (
      <Note text={t.customers.onlyService} onBack={() => props.onOpen({ view: 'projects' })} />
    );
  // The list comes a moment after the page.
  // Where it does not answer, the notice above the page says so.
  if (!access.known && status !== 'starting') return null;
  if (!access.known)
    return <p className="mx-auto w-full max-w-6xl text-sm">{t.projects.versions.loading}</p>;
  if (id && !one)
    return <Note text={t.customers.gone} onBack={() => props.onOpen({ view: 'customers' })} />;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      {left && (
        <Banner tone="success" title={leave.done(left.name)} onDismiss={() => setLeft(null)}>
          {left.keys.length > 0 && <p>{leave.keys(left.keys.join(', '))}</p>}
        </Banner>
      )}
      {one ? (
        <CustomerView
          key={one.id}
          customer={one}
          {...props}
          onLeft={(name, keys) => {
            setLeft({ name, keys });
            void serviceProjects()?.pass();
            props.onOpen({ view: 'customers' });
          }}
        />
      ) : (
        <All onOpen={props.onOpen} />
      )}
    </div>
  );
}

function Note({ text, onBack }: { text: string; onBack: () => void }) {
  const t = useT();
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Banner tone="info" title={text}>
        <Button className="mt-2" onClick={onBack}>
          {hasService ? t.customers.back : t.customers.toProjects}
        </Button>
      </Banner>
    </div>
  );
}

function All({ onOpen }: Pick<Props, 'onOpen'>) {
  const t = useT();
  const c = t.customers;
  const cs = t.projects.customers;
  const access = useAccess();
  const { projects, ends } = useCustomerCards();
  const [adding, setAdding] = useState(false);
  const [find, setFind] = useState('');
  const all = countedCustomers(access.customers, (id) => projects.has(id)).map((customer) => ({
    customer,
    name: customerName(customer, t),
    cards: (projects.get(customer.id) ?? []).filter((p) => !p.kept).map((p) => p.card),
    // Those of a running cluster are among its tasks.
    ends: ends.filter(
      (f) =>
        f.customer === customer.id &&
        !projects.get(customer.id)?.some((p) => p.entry.id === f.project && p.card.inUse),
    ).length,
  }));
  const standing = (x: (typeof all)[number]) => (x.ends > 0 ? 'needs' : standingOf(x.cards));
  /** What it is, without opening the customer: how much is wrong or due, and how sure that is. */
  const whyOf = (cards: readonly ProjectCard[]): string[] => {
    const p = t.projects.page;
    const mine = cards.filter(needsSomebody);
    const sum = (of: (c: ProjectCard) => number) => mine.reduce((n, c) => n + of(c), 0);
    const [wrong, due] = [sum((c) => c.problems), sum((c) => c.due)];
    const old = cards.some((c) => c.inUse && c.stale);
    return [
      ...(wrong > 0 ? [(old ? p.problemsThen : p.problems)(wrong), mine.find((c) => c.worst)?.worst ?? ''] : []), // prettier-ignore
      ...cards.flatMap((c) => c.left),
      ...(due > 0 ? [p.due(due)] : []),
      ...(mine.some((c) => c.rounds.length > 0) ? [c.begun] : []),
      ...(old ? [c.oldRead] : []),
    ];
  };
  const count = (s: Standing) => all.filter((x) => standing(x) === s).length;
  const wanted = find.trim().toLowerCase();
  const shown = all.filter((x) =>
    `${x.customer.number ?? ''} ${x.name}`.toLowerCase().includes(wanted),
  );
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>
        </div>
        {isAdmin && (
          <Button
            variant="primary"
            icon={<Building2 className="h-4 w-4" aria-hidden />}
            onClick={() => setAdding(true)}
          >
            {cs.add}
          </Button>
        )}
      </header>
      {adding && (
        <NewCustomer
          onDone={(id) => {
            const show = () => onOpen({ view: 'customers', customer: id });
            // The page knows them once the list came anew.
            void (serviceProjects()?.pass() ?? Promise.resolve()).then(show, show);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {access.customers.length === 1 && isAdmin ? (
        <p className="text-sm">{c.first}</p>
      ) : (
        <p className="text-lg font-semibold">
          {c.needed(count('needs'), all.length, count('unknown'))}
        </p>
      )}
      {all.length >= MANY && (
        <input
          type="search"
          value={find}
          aria-label={c.find}
          placeholder={c.find}
          onChange={(e) => setFind(e.target.value)}
          className={`${inputClass} max-w-sm`}
        />
      )}
      {shown.length === 0 && <p className="text-sm">{c.notFound(find.trim())}</p>}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((x) => {
          const { customer, name, cards } = x;
          const how = standing(x);
          const needs = customerNeeds(cards);
          const { icon: Icon, className } = LOOK[how];
          return (
            <li key={customer.id}>
              <a
                href={toHash({ view: 'customers', customer: customer.id })}
                className="flex h-full flex-col gap-3 rounded-lg border border-slate-300 bg-white p-4 hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:bg-slate-900"
              >
                <span className="flex items-center gap-3">
                  <CustomerLogo customer={customer} name={name} />
                  <span className="min-w-0">
                    <span className="block text-base font-semibold wrap-anywhere">{name}</span>
                    <span className="block text-sm text-slate-600 dark:text-slate-400">
                      <OwnNumber kind="customers" number={customer.number} />
                      {customer.number && ' · '}
                      {cs.projects(cards.length)}
                    </span>
                  </span>
                </span>
                {how !== 'empty' && (
                  <span className="flex items-start gap-1.5 text-sm">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
                    <span className={how === 'needs' ? 'font-medium' : ''}>
                      {how === 'needs'
                        ? [needs > 0 && cs.needs(needs), ...whyOf(cards), x.ends > 0 && t.files.ends.due(x.ends)] // prettier-ignore
                            .filter(Boolean)
                            .join(' · ')
                        : c.standing[how]}
                    </span>
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </>
  );
}
