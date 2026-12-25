import { Building2, ChevronRight, Columns2, FolderInput, Plus, Settings2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { addCustomer } from '../../lib/customerApi.ts';
import { OWN_CUSTOMER } from '../../lib/rights.ts';
import { customerName } from '../../lib/rightsText.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { mayMake, useAccess, workFor } from '../../store/access.ts';
import type { Route } from '../../lib/routes.ts';
import {
  projectLibrary,
  useLibraryIndex,
  type LibraryResult,
  type ProjectEntry,
} from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import { FirstStepsHint } from '../access/FirstSteps.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { CustomerPanel } from './CustomerPanel.tsx';
import { DeletedProjects } from './DeletedProjects.tsx';
import { OrphanDeployments } from './OrphanDeployments.tsx';
import { ProjectTile } from './ProjectTile.tsx';
import { useDeployments } from './useDeployments.ts';

/** From so many projects on, a field finds one by its name. */
const MANY = 7;

/** All projects, each with what it is and how it is, and everything that can be done with them. */
export function ProjectsView({
  onOpen,
  onCreate,
  onImport,
  onCompare,
  onResult,
}: {
  onOpen: (route: Route) => void;
  onCreate: () => void;
  onImport: () => void;
  onCompare: (a: string, b: string) => void;
  onResult: (result: LibraryResult) => void;
}) {
  const all = useT();
  const p = all.projects;
  const t = p.page;
  const bar = useT().app.topBar;
  const index = useLibraryIndex();
  const liveName = useProject((s) => s.config.meta.name);
  const liveUpdated = useProject((s) => s.config.meta.updatedAt);
  const { local } = useProjectSync();
  const [deploying, lookAgain] = useDeployments();
  const access = useAccess();
  /** The customer whose settings are open, or `new`. */
  const [customer, setCustomer] = useState<string | null>(null);
  const [left, setLeft] = useState<{ name: string; keys: string[] } | null>(null);
  const cs = p.customers;
  const several = access.customers.length > 1;
  const manages = hasService && isAdmin;
  const [find, setFind] = useState('');
  /** Projects chosen to compare; null = not choosing. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const choose = (id: string) => {
    const next = chosen!.includes(id) ? chosen!.filter((c) => c !== id) : [...chosen!, id];
    if (next.length === 2) onCompare(next[0]!, next[1]!);
    else setChosen(next);
  };
  const projects = useMemo(
    () =>
      index.projects
        .map((e) =>
          e.id === index.activeId ? { ...e, name: liveName, updatedAt: liveUpdated } : e,
        )
        // By name: a card stays where it is, whatever somebody changes or opens meanwhile.
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [index, liveName, liveUpdated],
  );
  const nameOf = (id: string) => {
    const c = access.customers.find((x) => x.id === access.projects[id]?.customer);
    return c ? customerName(c, all) : '';
  };
  const many = projects.length >= MANY || access.customers.length >= MANY;
  const shown = many
    ? projects.filter((e) =>
        `${e.name} ${nameOf(e.id)}`.toLowerCase().includes(find.trim().toLowerCase()),
      )
    : projects;
  const here = projects.filter((e) => local.includes(e.id));
  const orphans = deploying.filter((d) => !projects.some((e) => e.id === d.projectId));

  /** The state before a change: no cluster of its own that could be well or not. */
  const isKept = (e: ProjectEntry) =>
    e.id !== index.activeId && projectLibrary().read(e.id)?.config.meta.kept !== undefined;
  const tiles = (list: readonly ProjectEntry[]) => (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {list.map((e) => (
        <ProjectTile
          key={e.id}
          entry={e}
          active={e.id === index.activeId}
          local={local.includes(e.id)}
          deploying={deploying.some((d) => d.projectId === e.id)}
          {...(chosen
            ? { choice: { chosen: chosen.includes(e.id), onChoose: () => choose(e.id) } }
            : {})}
          onOpen={onOpen}
          onResult={(r) => {
            onResult(r);
            lookAgain();
          }}
        />
      ))}
    </ul>
  );
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-2xl font-semibold tracking-tight">{several ? cs.title : t.title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {!hasService ? p.stored : mayMake(access) ? p.sync.stored : p.sync.yours}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayMake(access) && (
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={onCreate}
            >
              {p.create}
            </Button>
          )}
          {manages && (
            <Button
              icon={<Building2 className="h-4 w-4" aria-hidden />}
              onClick={() => setCustomer('new')}
            >
              {cs.add}
            </Button>
          )}
          {mayMake(access) && (
            <Button icon={<FolderInput className="h-4 w-4" aria-hidden />} onClick={onImport}>
              {bar.importTitle}
            </Button>
          )}
          <Button
            icon={<Columns2 className="h-4 w-4" aria-hidden />}
            disabled={projects.length < 2}
            title={projects.length < 2 ? p.compareNeedsTwo : undefined}
            aria-pressed={chosen !== null}
            onClick={() => {
              // With two there is nothing to choose.
              if (projects.length === 2) onCompare(projects[0]!.id, projects[1]!.id);
              else setChosen(chosen ? null : []);
            }}
          >
            {t.compare}
          </Button>
        </div>
      </header>

      <FirstStepsHint />
      {here.length > 0 && (
        <Banner tone="info" title={p.sync.localTitle(here.length)}>
          <p>{p.sync.localText}</p>
          <Button
            className="mt-2"
            onClick={() => here.forEach((e) => serviceProjects()?.moveIn(e.id))}
          >
            {here.length === 1 ? p.sync.moveIn : p.sync.moveInAll(here.length)}
          </Button>
        </Banner>
      )}

      {chosen && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3 text-sm"
        >
          <p className="font-medium">{chosen.length === 0 ? t.choose : t.chooseOther}</p>
          <Button onClick={() => setChosen(null)}>{t.cancel}</Button>
        </div>
      )}

      {many && (
        <input
          type="search"
          value={find}
          aria-label={t.find}
          placeholder={t.find}
          onChange={(e) => setFind(e.target.value)}
          className={`${inputClass} max-w-sm`}
        />
      )}
      {left && (
        <Banner tone="success" title={cs.leave.done(left.name)} onDismiss={() => setLeft(null)}>
          {left.keys.length > 0 && <p>{cs.leave.keys(left.keys.join(', '))}</p>}
        </Banner>
      )}
      {customer === 'new' && (
        <NewCustomer
          onDone={(id) => {
            void serviceProjects()?.pass();
            setCustomer(id);
          }}
          onCancel={() => setCustomer(null)}
        />
      )}
      {!several ? (
        <Group list={shown} isKept={isKept} tiles={tiles} />
      ) : (
        access.customers
          .filter(
            (c) => !find.trim() || shown.some((e) => access.projects[e.id]?.customer === c.id),
          )
          .map((c) => {
            const own = shown.filter((e) => (access.projects[e.id]?.customer ?? '') === c.id);
            // The own one is only there for what belongs to nobody else.
            if (own.length === 0 && c.id === OWN_CUSTOMER && !c.name) return null;
            const name = customerName(c, all);
            return (
              <section key={c.id} aria-label={name} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-300 pb-1.5 dark:border-slate-700">
                  <h2 className="text-lg font-semibold wrap-anywhere">{name}</h2>
                  <span className="text-sm text-slate-600 dark:text-slate-400">
                    {cs.projects(own.length)}
                  </span>
                  <span className="ml-auto flex flex-wrap gap-1">
                    {c.right === 'edit' && (
                      <Button
                        variant="ghost"
                        icon={<Plus className="h-4 w-4" aria-hidden />}
                        onClick={() => {
                          workFor(c.id);
                          onCreate();
                        }}
                      >
                        {cs.newProject}
                        <span className="sr-only">: {name}</span>
                      </Button>
                    )}
                    {manages && (
                      <Button
                        variant="ghost"
                        aria-expanded={customer === c.id}
                        icon={<Settings2 className="h-4 w-4" aria-hidden />}
                        onClick={() => setCustomer(customer === c.id ? null : c.id)}
                      >
                        {customer === c.id ? cs.close : cs.settings}
                        <span className="sr-only">: {name}</span>
                      </Button>
                    )}
                  </span>
                </div>
                {customer === c.id && (
                  <CustomerPanel
                    id={c.id}
                    projects={own.map((e) => e.id).join()}
                    onChanged={() => void serviceProjects()?.pass()}
                    onLeft={(gone, keys) => {
                      setCustomer(null);
                      setLeft({ name: gone, keys });
                      void serviceProjects()?.pass();
                    }}
                  />
                )}
                {own.length === 0 ? (
                  <p className="text-sm">{cs.noProject}</p>
                ) : (
                  <Group list={own} isKept={isKept} tiles={tiles} />
                )}
              </section>
            );
          })
      )}
      {/* Only in this browser, so it is nobody's yet. */}
      {several && (
        <Group list={shown.filter((e) => !access.projects[e.id])} isKept={isKept} tiles={tiles} />
      )}
      {shown.length === 0 && <p className="text-sm">{t.notFound(find.trim())}</p>}

      <OrphanDeployments orphans={orphans} onChanged={lookAgain} />
      {hasService && mayMake(access) && (
        <DeletedProjects
          // Looks again once a project came or went.
          key={projectLibrary()
            .getIndex()
            .projects.map((e) => e.id)
            .sort()
            .join()}
        />
      )}
    </div>
  );
}

/** Projects, and below them the states before a change, folded. */
function Group({
  list,
  isKept,
  tiles,
}: {
  list: readonly ProjectEntry[];
  isKept: (e: ProjectEntry) => boolean;
  tiles: (list: readonly ProjectEntry[]) => ReactNode;
}) {
  const t = useT().projects.page;
  if (list.length === 0) return null;
  const shown = list;
  return (
    <>
      {tiles(shown.filter((e) => !isKept(e)))}
      {shown.some(isKept) && (
        <details className="group/kept bg-white dark:bg-slate-900 rounded-sm border border-slate-300 dark:border-slate-700">
          <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 focus-visible:outline-2 focus-visible:outline-accent-500">
            <ChevronRight
              className="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open/kept:rotate-90"
              aria-hidden
            />
            <span>
              <span className="block text-sm font-semibold">
                {t.kept(shown.filter(isKept).length)}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-400">{t.keptText}</span>
            </span>
          </summary>
          <div className="px-4 pb-4">{tiles(shown.filter(isKept))}</div>
        </details>
      )}
    </>
  );
}

function NewCustomer({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const t = useT();
  const c = t.projects.customers;
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-lg border border-accent-500 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        addCustomer(name.trim()).then(onDone, (x: unknown) =>
          setError(
            x instanceof ServiceFailure && x.code === 'known'
              ? c.known
              : t.service.failures[x instanceof ServiceFailure ? x.code : 'offline'],
          ),
        );
      }}
    >
      <Field label={c.name} hint={error ?? c.nameHint} className="min-w-0 flex-1 basis-72">
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            aria-invalid={error !== null || undefined}
            value={name}
            autoFocus
            required
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            className={inputClass}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" disabled={!name.trim()}>
        {c.create}
      </Button>
      <Button onClick={onCancel}>{c.cancel}</Button>
    </form>
  );
}
