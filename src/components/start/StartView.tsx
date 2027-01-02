// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { SELF_HOSTED_GUIDE } from '../../lib/appInfo.ts';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { freeStart, nextStart } from '../../engine/clusterFit.ts';
import { createDefaultConfig } from '../../model/defaults.ts';
import { withFreeStart, type FreeStart } from '../../model/freeStart.ts';
import { patternName } from '../../model/naming.ts';
import { hasStart, withStartValues, type StartValues } from '../../model/startValues.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useAllClusters, useOtherClusters } from '../customers/useFitClusters.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { toHash, type StartWith } from '../../lib/routes.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { customerForNew, startValuesOf, useAccess } from '../../store/access.ts';
import type { Sample } from '../../model/samples.ts';
import type { ServerState } from '../../lib/serverState.ts';
import { MetaSchema } from '../../model/schema.ts';
import type { FirstAnswers } from '../../store/newProject.ts';
import { ForCustomer } from '../projects/ForCustomer.tsx';
import { FirstStepsHint } from '../access/FirstSteps.tsx';
import { goToElement } from '../../lib/focusField.ts';
import { Button } from '../ui/Button.tsx';
import { Picture } from '../ui/Picture.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import type { CollectorText } from '../../store/takeReads.ts';
import { CollectorInput } from '../wizard/CollectorInput.tsx';
import { PurposeCards } from '../wizard/PurposeCards.tsx';
import { ServerStateCards } from '../wizard/ServerStateCards.tsx';
import { SampleList } from './SampleList.tsx';

const ORDER = ['new', 'running', 'sample', 'file'] as const;

const parseName = zodParser(MetaSchema.shape.name);

/**
 * How a project begins: what is there, then what that way needs, a name or a file. The first
 * page of someone new, and “New project” for everyone else.
 */
export function StartView({
  chosen,
  first,
  suggestedName,
  onChoose,
  onRunning,
  onCreate,
  onSample,
  onFiles,
  onBack,
}: {
  /** The way that was chosen, as in the address. */
  chosen: StartWith | undefined;
  /** Nobody has a project yet. */
  first: boolean;
  suggestedName: string;
  onChoose: (what: StartWith) => void;
  /** The import has a page of its own. */
  onRunning: () => void;
  onCreate: (answers: FirstAnswers, free: FreeStart | null, start: StartValues) => void;
  onSample: (sample: Sample) => void;
  /** `name`: what a project from a file is called from now on; '' = as in the file. */
  onFiles: (files: CollectorText[], name: string) => void;
  onBack: () => void;
}) {
  const t = useT().projects.start;
  const { lost } = useT().selfBackup;
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  const [customer, setCustomer] = useState(() => customerForNew(activeId, access) ?? '');
  const [called, setCalled] = useState('');
  const next = useRef<HTMLElement>(null);
  useEffect(() => {
    // On a phone it is below the ways.
    if (chosen) next.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [chosen]);
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-semibold tracking-tight">{first ? t.welcome : t.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            {first ? t.welcomeText : t.text}
          </p>
          {first && !hasService && (
            <p className="mt-1 max-w-3xl text-sm">
              {t.webOnly}{' '}
              <a
                href={SELF_HOSTED_GUIDE}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
              >
                {t.webGet}
              </a>
            </p>
          )}
        </div>
        {!first && (
          <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
            {t.back}
          </Button>
        )}
      </header>
      <FirstStepsHint />
      <ForCustomer onChange={setCustomer} />
      {first && hasService && isAdmin && access.customers.length < 2 && (
        <p className="text-sm">
          {t.customers}{' '}
          <a
            href={toHash({ view: 'customers' })}
            className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {t.toCustomers}
          </a>
        </p>
      )}

      {first && hasService && isAdmin && (
        <p className="text-sm">
          {lost.title}{' '}
          <button
            type="button"
            className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            onClick={() =>
              goToElement(toHash({ view: 'backups' }), ['[data-section="backup-files"]'])
            }
          >
            {lost.go}
          </button>
        </p>
      )}

      <section aria-labelledby="start-what" className="flex flex-col gap-3">
        <h2 id="start-what" className="text-lg font-semibold">
          {t.question}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ORDER.map((what) => {
            const active = what === chosen;
            return (
              <li key={what}>
                <button
                  type="button"
                  aria-pressed={what === 'running' ? undefined : active}
                  onClick={() => (what === 'running' ? onRunning() : onChoose(what))}
                  className={`flex h-full w-full cursor-pointer items-center gap-3 rounded-lg border p-4 text-left transition-colors sm:flex-col sm:gap-1 sm:text-center hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 ${active ? 'border-accent-500 bg-accent-500/14' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}
                >
                  <Picture of={`start-${what}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold sm:mt-1">
                      {t.ways[what].title}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-slate-600 dark:text-slate-400">
                      {t.ways[what].text}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {chosen && (
        <section
          ref={next}
          aria-labelledby="start-next"
          className="flex scroll-mb-6 flex-col gap-3 rounded-lg border border-accent-500 p-4"
        >
          <h2 id="start-next" className="text-lg font-semibold">
            {t.next[chosen].title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.next[chosen].text}</p>
          {chosen === 'new' && (
            <NewCluster suggestedName={suggestedName} customer={customer} onCreate={onCreate} />
          )}
          {chosen === 'sample' && <SampleList onPick={onSample} />}
          {chosen === 'file' && (
            <>
              <Field label={t.fileName} hint={t.fileNameHint}>
                {(id, hint) => (
                  <input
                    id={id}
                    aria-describedby={hint}
                    value={called}
                    maxLength={80}
                    onChange={(e) => setCalled(e.target.value)}
                    className={`${inputClass} max-w-md`}
                  />
                )}
              </Field>
              <CollectorInput
                pasting={false}
                dropText={t.drop}
                onLoad={(files) => onFiles(files, called.trim())}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}

/** The first questions of the design, asked before there is a project. */
function NewCluster({
  suggestedName,
  customer,
  onCreate,
}: {
  suggestedName: string;
  /** Whose it will be; '' = without the service. */
  customer: string;
  onCreate: (answers: FirstAnswers, free: FreeStart | null, start: StartValues) => void;
}) {
  const T = useT();
  const t = T.projects.start;
  const { others } = useOtherClusters(customer);
  const access = useAccess();
  const all = useAllClusters(customer);
  const start = useMemo(() => {
    const values = startValuesOf(customer, access);
    // One's own projects are often tests, so their networks do not count; a name exists only once.
    if (others.length > 0) return values;
    const next = nextStart(all, withStartValues(createDefaultConfig(), values));
    return next === null ? values : { ...values, start: next };
  }, [customer, access, others, all]);
  const free = useMemo(
    () =>
      others.length > 0 ? freeStart(others, withStartValues(createDefaultConfig(), start)) : null,
    [others, start],
  );
  const names = useMemo(() => {
    const plain = withStartValues(createDefaultConfig(), start);
    const begins = free ? withFreeStart(plain, free) : plain;
    return [1, 2].map((n) => patternName(begins, n)).join(', ');
  }, [start, free]);
  const [purpose, setPurpose] = useState<FirstAnswers['purpose']>('production');
  const [servers, setServers] = useState<ServerState>('planned');
  return (
    <div className="flex flex-col gap-5">
      <PurposeCards value={purpose} onChange={setPurpose} />
      <div className="flex flex-col gap-2">
        <ServerStateCards value={servers} onChange={setServers} />
      </div>
      {free && (
        <div className="rounded-sm border border-slate-300 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900">
          <p className="font-semibold">{T.fit.start.title}</p>
          <p>
            {T.fit.start.text(others.length)}{' '}
            {T.fit.start.values(`10.${free.net}.x.x`, names, `${free.vmIds.from}–${free.vmIds.to}`)}
          </p>
        </div>
      )}
      {!free && hasStart(start) && <p className="text-sm">{T.startValues.begins(names)}</p>}
      <NameForm
        focus={false}
        suggested={suggestedName}
        label={t.next.new.go}
        onDone={(name) => onCreate({ name, purpose, servers }, free, start)}
      />
    </div>
  );
}

export function NameForm({
  suggested,
  label,
  onDone,
  focus = true,
}: {
  suggested: string;
  /** Of the button. */
  label: string;
  onDone: (name: string) => void;
  /** Off where other questions come first. */
  focus?: boolean;
}) {
  const t = useT().projects.start;
  const [name, setName] = useState(suggested);
  const parsed = parseName(name);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed.ok) onDone(parsed.value);
      }}
    >
      <Field label={t.name} hint={t.nameHint} className="min-w-0 flex-1 basis-64">
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            aria-invalid={!parsed.ok}
            value={name}
            autoFocus={focus}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Button
        type="submit"
        variant="primary"
        disabled={!parsed.ok}
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
      >
        {label}
      </Button>
    </form>
  );
}
