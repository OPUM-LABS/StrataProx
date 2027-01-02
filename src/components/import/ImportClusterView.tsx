// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { checkOf } from '../../engine/designCheck.ts';
import { ArrowDown, ArrowLeft, ArrowRight, Check, CircleHelp, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  importCluster,
  IMPORT_AREAS,
  type ImportLine,
  type ImportArea,
} from '../../engine/clusterImport.ts';
import { collectorRoots, fileKind, readCollectorFile } from '../../engine/collector.ts';
import { useExpert } from '../../lib/expert.ts';
import { COLLECTOR_FILENAME } from '../../engine/collectorScript.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { ReadCluster } from '../service/ReadCluster.tsx';
import { CollectorSteps } from '../wizard/CollectorSteps.tsx';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { ProjectData } from '../../model/schema.ts';
import { setImportSession, useImportSession } from '../../store/importSession.ts';
import { newProject } from '../../store/newProject.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { FindingItems } from '../health/FindingItems.tsx';
import { SEVERITY_STYLE } from '../health/severity.ts';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { StepGuide, type StepState } from '../ui/StepGuide.tsx';
import { NameForm } from '../start/StartView.tsx';
import { useProject } from '../../store/projectStore.ts';
import type { CollectorText } from '../../store/takeReads.ts';
import { CollectorInput } from '../wizard/CollectorInput.tsx';

const ICON: Record<ImportLine['state'], { icon: typeof Check; className: string }> = {
  found: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  unclear: { icon: TriangleAlert, className: 'text-amber-600 dark:text-amber-400' },
  missing: { icon: CircleHelp, className: 'text-slate-500 dark:text-slate-400' },
};

/**
 * A running cluster as a new project (PLAN.md v1.29), step by step: one way to read it, what
 * comes of it, and only then its name and the project. Afterwards each open point leads to its field in the wizard.
 */
export function ImportClusterView({
  onCreate,
  onProjectFile,
  onFiles,
  onOpenOperation,
  onOpenWizard,
  onOpenGuests,
  onBack,
}: {
  /** Adds the project and opens it; when that fails, the app says why. */
  onCreate: (project: ProjectData) => LibraryResult;
  /** A saved project, opened as one of its own. */
  onProjectFile: (text: string) => void;
  /** Collector files, or what is neither, to show why. */
  onFiles: (files: CollectorText[]) => void;
  onOpenOperation: () => void;
  onOpenWizard: () => void;
  onOpenGuests: () => void;
  onBack: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const c = t.projects.importCluster;
  const session = useImportSession();
  const { activeId } = useLibraryIndex();
  const { files } = session;
  const openName = useProject((s) => s.config.meta.name);

  const items = useMemo(
    () => files.flatMap((f) => readCollectorFile(f.text).map((i) => ({ ...i, source: f.source }))),
    [files],
  );
  const result = useMemo(() => {
    const roots = files.flatMap((f) => collectorRoots(f.text));
    return roots.length > 0 ? importCluster(roots, newProject(), locale) : null;
  }, [files, locale]);
  const failed = items.flatMap((i) => (i.parse.ok ? [] : [{ ...i, parse: i.parse }]));
  // The links lead into the open project, so only while that is the imported one.
  const created = session.projectId !== null && session.projectId === activeId;
  const errors = t.wizard.inventory.errors;

  const load = (loaded: CollectorText[]) => {
    loaded.filter((f) => fileKind(f.text) === 'project').forEach((f) => onProjectFile(f.text));
    const rest = loaded.filter((f) => fileKind(f.text) !== 'project');
    if (rest.length > 0) onFiles(rest);
  };

  const create = (name: string) => {
    if (!result?.ok) return;
    const project = structuredClone(result.project);
    project.config.meta.name = name;
    const connection = files.findLast((f) => f.connection)?.connection;
    // From now on it is read every night, and again without a password.
    if (connection) project.follows = connection;
    if (!onCreate(project).ok) return;
    setImportSession({ files, projectId: projectLibrary().getIndex().activeId });
    window.scrollTo({ top: 0 });
  };

  const read = result?.ok === true;
  const at = !read ? 'read' : session.checked ? 'create' : 'check';
  const stateOf = (id: 'read' | 'check' | 'create'): StepState => {
    const order = ['read', 'check', 'create'];
    const d = order.indexOf(id) - order.indexOf(at);
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const goOn = () => {
    setImportSession({ ...session, checked: true });
    goToGuide('import-create');
  };
  const problems = (
    <>
      {failed.length > 0 && (
        <Banner tone={result ? 'warning' : 'error'} title={c.notRead}>
          <ul className="flex list-disc flex-col gap-1 pl-4">
            {failed.map((f, i) => (
              <li key={i} className="break-words">
                <span className="font-mono">{f.host || f.source}</span>:{' '}
                {f.parse.error === 'unreachable'
                  ? errors.unreachable(f.parse.detail ?? '')
                  : errors[f.parse.error]}
              </li>
            ))}
          </ul>
        </Banner>
      )}
      {result && !result.ok && (
        <Banner tone="error" title={c.failed}>
          {c.errors[result.error]}
          {result.detail && <span className="block font-mono text-xs">{result.detail}</span>}
        </Banner>
      )}
    </>
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>
        </div>
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          {c.back}
        </Button>
      </header>

      {created && result?.ok ? (
        <>
          <Banner tone="success" title={c.created(openName)}>
            <p>{c.createdText}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="primary" onClick={onOpenOperation}>
                {c.toOperation}
              </Button>
              <Button onClick={onOpenWizard}>{c.toWizard}</Button>
              {result.project.guests.length > 0 && (
                <Button onClick={onOpenGuests}>{c.toGuests}</Button>
              )}
              <Button variant="ghost" onClick={() => setImportSession(null)}>
                {c.again}
              </Button>
            </div>
          </Banner>
          <h2 className="text-lg font-semibold">{c.todo}</h2>
          <Preview lines={result.lines} created project={result.project} />
        </>
      ) : (
        <>
          <StepGuide
            title={c.guide.title}
            steps={(['read', 'check', 'create'] as const).map((id) => ({
              id,
              label: c.guide.steps[id],
              state: stateOf(id),
            }))}
            now={c.guide.now[at]}
            go={() => goToGuide(`import-${at}`)}
          />
          <div aria-live="polite" className="flex flex-col gap-4 empty:hidden">
            {!read && problems}
          </div>
          <GuidePart
            id="import-read"
            label="1"
            title={c.guide.steps.read}
            state={stateOf('read')}
            note={files.length > 0 ? c.loaded(files.map((f) => f.source).join(', ')) : undefined}
          >
            {files.length > 0 && (
              <div>
                <Button onClick={() => setImportSession(null)}>{c.clear}</Button>
              </div>
            )}
            <ReadWays onLoad={load} />
          </GuidePart>
          <GuidePart
            id="import-check"
            label="2"
            title={c.guide.steps.check}
            state={stateOf('check')}
            {...(read ? {} : { locked: c.guide.locked.check })}
          >
            {result?.ok && (
              <>
                {problems}
                <p className="text-sm text-slate-600 dark:text-slate-400">{c.checkText}</p>
                <Preview lines={result.lines} created={false} project={result.project} />
                <div>
                  <Button
                    variant="primary"
                    icon={<ArrowDown className="h-4 w-4" aria-hidden />}
                    onClick={goOn}
                  >
                    {c.goOn}
                  </Button>
                </div>
              </>
            )}
          </GuidePart>
          <GuidePart
            id="import-create"
            label="3"
            title={c.guide.steps.create}
            state={stateOf('create')}
            {...(at === 'create' ? {} : { locked: c.guide.locked.create })}
          >
            {result?.ok && at === 'create' && (
              <>
                <NameForm
                  suggested={projectLibrary().freeName(result.project.config.meta.name)}
                  label={c.create}
                  onDone={create}
                />
                <p className="text-sm text-slate-600 dark:text-slate-400">{c.createHint}</p>
              </>
            )}
          </GuidePart>
        </>
      )}
    </div>
  );
}

type Way = 'live' | 'script' | 'file';

/** One way to the data at a time; with the self-hosted service, StrataProx reads it itself. */
function ReadWays({ onLoad }: { onLoad: (items: CollectorText[]) => void }) {
  const c = useT().projects.importCluster;
  // Signing in to servers is for administrators.
  const live = hasService && isAdmin;
  const [way, setWay] = useState<Way>(live ? 'live' : 'script');
  const ways: Way[] = live ? ['live', 'script', 'file'] : ['script', 'file'];
  return (
    <>
      <Segmented
        label={c.way}
        variant="cards"
        columns={live ? 3 : 2}
        value={way}
        options={ways.map((w) => ({
          value: w,
          label: c.ways[w].title,
          description: c.ways[w].text,
        }))}
        onChange={setWay}
      />
      {way === 'live' && <ReadCluster onLoad={onLoad} stays />}
      {way === 'script' && (
        <CollectorSteps command={`bash ${COLLECTOR_FILENAME} --cluster`} onLoad={onLoad} />
      )}
      {way === 'file' && <CollectorInput dropText={c.drop} onLoad={onLoad} />}
    </>
  );
}

/** What the health check finds on the cluster; the sidebar shows the same in the project. */
function Gaps({ project, created }: { project: ProjectData; created: boolean }) {
  const expert = useExpert();
  const t = useT();
  const locale = useLocale();
  const c = t.projects.importCluster;
  const { findings, score } = useMemo(() => checkOf(project, locale), [project, locale]);
  return (
    <section className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
      <header className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h3 className="font-semibold">{c.gaps}</h3>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
          {c.gapsHint(expert ? null : score)} {created && c.gapsCreated}
        </p>
      </header>
      {findings.length === 0 ? (
        <p className="px-4 py-3 text-sm">{c.noGaps}</p>
      ) : (
        <ul className="flex flex-col gap-3 px-4 py-3 text-sm">
          {findings.map((f) => {
            const { icon: Icon, text } = SEVERITY_STYLE[f.severity];
            return (
              <li key={f.ruleId} className="flex items-start gap-2">
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${text}`}
                  aria-label={t.common.labels.severity[f.severity]}
                />
                <div className="min-w-0 flex-1 break-words">
                  <p className="font-medium">{f.title}</p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                    <InlineCode text={f.detail} />
                  </p>
                  <FindingItems items={f.items} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Preview({
  lines,
  created,
  project,
}: {
  lines: ImportLine[];
  created: boolean;
  project: ProjectData;
}) {
  const c = useT().projects.importCluster;
  const count = (state: ImportLine['state']) => lines.filter((l) => l.state === state).length;
  const open = lines.filter((l) => l.state !== 'found');
  const found = lines.filter((l) => l.state === 'found');
  return (
    <>
      <p className="text-sm font-medium">
        {c.counts(count('found'), count('unclear'), count('missing'))}
      </p>
      <Group title={c.check} hint={c.checkHint} lines={open} created={created} />
      <Gaps project={project} created={created} />
      <Group title={c.found} hint={c.foundHint} lines={found} created={created} />
    </>
  );
}

function Group({
  title,
  hint,
  lines,
  created,
}: {
  title: string;
  hint: string;
  lines: ImportLine[];
  created: boolean;
}) {
  const c = useT().projects.importCluster;
  if (lines.length === 0) return null;
  const of = (area: ImportArea) =>
    lines
      .filter((l) => l.area === area)
      .sort((a, b) => Number(a.state === 'missing') - Number(b.state === 'missing'));
  return (
    <section className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
      <header className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{hint}</p>
      </header>
      <div className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {IMPORT_AREAS.filter((a) => of(a).length > 0).map((area) => (
          <div key={area} className="grid gap-2 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <h4 className="text-sm font-medium">{c.areas[area]}</h4>
            <ul className="flex flex-col gap-2 text-sm">
              {of(area).map((l, i) => (
                <Line key={i} line={l} created={created} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Line({ line, created }: { line: ImportLine; created: boolean }) {
  const c = useT().projects.importCluster;
  const { icon: Icon, className } = ICON[line.state];
  const { to } = line;
  return (
    <li className="flex items-start gap-2">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
      <span className="min-w-0 flex-1 break-words">
        <span className="sr-only">{c.states[line.state]}: </span>
        {line.text}
      </span>
      {created && to && (
        <button
          type="button"
          onClick={() => goToField(to.step, to.field)}
          aria-label={c.showLabel(line.text)}
          className="inline-flex shrink-0 items-center gap-1 font-medium text-accent-700 underline-offset-2 hover:underline dark:text-accent-400"
        >
          {c.show}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </li>
  );
}
