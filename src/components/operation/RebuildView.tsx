// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MovedUnread } from '../moves/MovedUnread.tsx';
import { guestCover } from '../../engine/guestCover.ts';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { importCluster } from '../../engine/clusterImport.ts';
import { canRestore } from '../../engine/restoreScript.ts';
import { collectorRoots } from '../../engine/collector.ts';
import { applyRead } from '../../engine/applyRead.ts';
import {
  nightsOf,
  rebuildFrom,
  suggestedNight,
  type Difference,
  type Night,
  type Rebuild,
  type RebuildSource,
} from '../../engine/rebuild.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { goToGuide } from '../../lib/scroll.ts';
import { hasService } from '../../lib/service.ts';
import { dayRead, readDays, ServiceFailure } from '../../lib/serviceApi.ts';
import type { ProjectData } from '../../model/schema.ts';
import { newProject } from '../../store/newProject.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { NameForm } from '../start/StartView.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { StepGuide, type StepState } from '../ui/StepGuide.tsx';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
const STEPS = ['night', 'look', 'create'] as const;
type Step = (typeof STEPS)[number];
/** So many nights are shown at first. */
const SHOWN = 7;
/** So many guests are named. */
const NAMED = 5;

/** The state to go back to: a kept night, the last read in the project, or the design alone. */
type Choice = { kind: 'night'; night: Night } | { kind: 'last'; at: string } | { kind: 'design' };
const keyOf = (c: Choice) => (c.kind === 'night' ? c.night.day : c.kind);

/**
 * Sets a lost cluster up again (PLAN.md, “Rebuild after a loss”, round 2): choose the night, see
 * what comes back, make a project of its own. That one is then deployed like any new cluster.
 */
export function RebuildView({
  onCreate,
  onBack,
}: {
  onCreate: (project: ProjectData) => void;
  onBack: () => void;
}) {
  const { projects, common, output } = useT();
  const t = projects.rebuild;
  const locale = useLocale();
  const dates = useDateLocale();
  const lostName = useProject((s) => s.config.meta.name);
  const follows = useProject((s) => s.follows ?? null);
  const servers = useProject((s) => s.servers);
  const [nights, setNights] = useState<Night[] | null>(hasService && follows ? null : []);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [read, setRead] = useState<{ key: string; text: string } | null>(null);
  const [seen, setSeen] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!hasService || !follows) return;
    let gone = false;
    readDays(follows).then(
      (days) => !gone && setNights(nightsOf(days)),
      (e: unknown) => {
        if (gone) return;
        // A new StrataProx does not know the server of before: its nights are gone, not hidden.
        setFailed(!(e instanceof ServiceFailure && e.code === 'notFound'));
        setNights([]);
      },
    );
    return () => {
      gone = true;
    };
  }, [follows]);

  const last = useMemo(
    () =>
      Object.values(servers)
        .map((f) => f.collectedAt)
        .sort()
        .at(-1),
    [servers],
  );
  const suggested = nights && suggestedNight(nights);
  const choices: Choice[] = [
    ...(nights ?? []).map((night) => ({ kind: 'night' as const, night })),
    // The nights say more; without them the project has its last read.
    ...(nights?.length === 0 && last ? [{ kind: 'last' as const, at: last }] : []),
    ...(nights?.length === 0 && !last ? [{ kind: 'design' as const }] : []),
  ];
  const picked = choices.find(
    (c) => keyOf(c) === (chosen ?? suggested?.day ?? (choices[0] && keyOf(choices[0]))),
  );
  const night = picked?.kind === 'night' ? picked.night : null;
  /** The step is confirmed once its read is here. */
  const confirmed = !!picked && read?.key === keyOf(picked);

  const dayText = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString(dates, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  const label = (c: Choice) =>
    c.kind === 'night'
      ? dayText(c.night.day)
      : c.kind === 'last'
        ? t.last(new Date(c.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }))
        : t.design;

  const choose = (key: string) => {
    setChosen(key);
    setRead(null);
    setSeen(false);
  };
  const confirm = () => {
    if (!picked) return;
    const key = keyOf(picked);
    const done = (text: string) => {
      setFailed(false);
      setRead({ key, text });
      goToGuide('rebuild-look');
    };
    if (picked.kind !== 'night') return done('');
    dayRead(follows!, picked.night.day).then(done, () => setFailed(true));
  };

  const result = useMemo((): (Rebuild & { unclear: string[] }) | null => {
    if (!picked || !confirmed || !read) return null;
    const lost = pickProjectData(projectStore.getState());
    const imported = night && importCluster(collectorRoots(read.text), newProject(), locale);
    const datastore = imported?.ok ? imported.project.config.backup.datastore : undefined;
    const source: RebuildSource = night
      ? {
          servers: applyRead({ ...lost, servers: {} }, read.text)?.servers ?? {},
          at: night.at,
          server: follows!,
          day: night.day,
          ...(datastore && { datastore }),
        }
      : { servers: picked.kind === 'last' ? lost.servers : {}, at: last ?? '' };
    return {
      ...rebuildFrom(lost, source, { name: t.name(lostName), locale }),
      unclear: imported?.ok
        ? imported.lines.filter((l) => l.state === 'unclear').map((l) => l.text)
        : [],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmed, read, night, locale, lostName, follows, last]);

  const at: Step = !result ? 'night' : seen ? 'create' : 'look';
  const stateOf = (id: Step): StepState => {
    const d = STEPS.indexOf(id) - STEPS.indexOf(at);
    return d < 0 ? 'done' : d === 0 ? 'now' : 'later';
  };
  const shown = all ? choices : choices.slice(0, SHOWN);

  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{lostName}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className={`mt-1 max-w-3xl ${muted}`}>{t.intro}</p>
        </div>
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          {common.backTo(output.operation.loss)}
        </Button>
      </header>
      <MovedUnread />

      <StepGuide
        title={t.guide}
        steps={STEPS.map((id) => ({ id, label: t.steps[id], state: stateOf(id) }))}
        now={t.now[at]}
        go={() => goToGuide(`rebuild-${at}`)}
      />

      <GuidePart
        id="rebuild-night"
        label="1"
        title={t.steps.night}
        state={stateOf('night')}
        note={result && picked ? label(picked) : undefined}
      >
        <p className="text-sm">{t.nightText}</p>
        <div aria-live="polite" className="empty:hidden">
          {failed && <Banner tone="warning" title={t.failed} />}
        </div>
        {nights === null && <p className="text-sm">{t.loading}</p>}
        {nights?.length === 0 && <p className={muted}>{last ? t.onlyLast : t.onlyDesign}</p>}
        {choices.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{t.steps.night}</legend>
            {shown.map((c) => (
              <label
                key={keyOf(c)}
                className="flex cursor-pointer items-start gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 px-3 py-2 text-sm has-checked:border-accent-500 has-checked:bg-accent-500/5 dark:border-slate-800"
              >
                <input
                  type="radio"
                  name="rebuild-night"
                  className="mt-1 accent-accent-500"
                  checked={c === picked}
                  onChange={() => choose(keyOf(c))}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{label(c)}</span>
                  {c.kind === 'night' && c.night === suggested && (
                    <span className="ml-2 rounded bg-accent-500/15 px-1.5 py-0.5 text-xs font-medium text-accent-800 dark:text-accent-300">
                      {t.suggested}
                    </span>
                  )}
                  {c.kind === 'night' && <NightLine night={c.night} />}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {!all && choices.length > SHOWN && (
          <div>
            <Button variant="ghost" onClick={() => setAll(true)}>
              {t.older(choices.length - SHOWN)}
            </Button>
          </div>
        )}
        {picked && (
          <div>
            <Button
              variant="primary"
              icon={<ArrowDown className="h-4 w-4" aria-hidden />}
              onClick={confirm}
            >
              {night ? t.take(dayText(night.day)) : t.goOn}
            </Button>
          </div>
        )}
      </GuidePart>

      <GuidePart
        id="rebuild-look"
        label="2"
        title={t.steps.look}
        state={stateOf('look')}
        {...(result ? {} : { locked: t.locked.look })}
      >
        {result && (
          <>
            <Outcome result={result} />
            <div>
              <Button
                variant="primary"
                icon={<ArrowDown className="h-4 w-4" aria-hidden />}
                onClick={() => {
                  setSeen(true);
                  goToGuide('rebuild-create');
                }}
              >
                {t.goOn}
              </Button>
            </div>
          </>
        )}
      </GuidePart>

      <GuidePart
        id="rebuild-create"
        label="3"
        title={t.steps.create}
        state={stateOf('create')}
        {...(at === 'create' ? {} : { locked: t.locked.create })}
      >
        {result && at === 'create' && (
          <>
            <p className="text-sm">{t.createText(lostName)}</p>
            <NameForm
              suggested={projectLibrary().freeName(result.project.config.meta.name)}
              label={t.create}
              onDone={(name) => {
                const project = structuredClone(result.project);
                project.config.meta.name = name;
                onCreate(project);
              }}
            />
          </>
        )}
      </GuidePart>
    </div>
  );
}

const names = (list: { name: string }[]) => {
  const some = list.slice(0, NAMED).map((g) => g.name);
  return `${some.join(', ')}${list.length > NAMED ? ', …' : ''}`;
};

/** What a night had, and what was gone since the one before. */
function NightLine({ night }: { night: Night }) {
  const t = useT().projects.rebuild;
  const c = night.changes;
  return (
    <span className="block">
      <span className={muted}>{t.had(night.servers.length, night.guests)}</span>
      {c && c.serversGone.length > 0 && (
        <span className="block text-red-700 dark:text-red-400">
          {t.serversGone(c.serversGone.join(', '))}
        </span>
      )}
      {c && c.removed.length > 0 && (
        <span className={`block ${night.bad ? 'text-red-700 dark:text-red-400' : muted}`}>
          {t.guestsGone(c.removed.length, names(c.removed))}
        </span>
      )}
      {c && c.added.length > 0 && (
        <span className={`block ${muted}`}>{t.guestsNew(c.added.length, names(c.added))}</span>
      )}
    </span>
  );
}

/** What the new project has, what someone has to look at, and what StrataProx never had. */
function Outcome({ result: r }: { result: Rebuild & { unclear: string[] } }) {
  const t = useT().projects.rebuild;
  const { config, guests, rebuild } = r.project;
  // They come back with the script that restores the guests.
  const kept = rebuild?.kept !== undefined && canRestore(r.project);
  const planned = guests.filter((g) => !g.draft).length;
  /** As last read: nothing brings back what was in them. */
  const project = useProject((s) => s);
  const bare = (guestCover(project.change?.before ?? project.config, project.servers, Math.max(0, ...Object.values(project.servers).map((f) => Date.parse(f.collectedAt) || 0)), project) ?? []).filter((c) => c.worth === 'none' && guests.some((g) => g.id === c.guest.id)); // prettier-ignore
  const count = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  const told = (d: Difference) =>
    `${d.hosts.length > 0 ? `${d.hosts.join(', ')}: ` : ''}${d.line.text}`;
  const look = [
    ...(r.unread.length > 0 ? [t.unread(r.unread.join(', '))] : []),
    ...r.open.map(told),
    ...r.unclear,
  ];
  return (
    <>
      <Group
        title={t.returns.title}
        lines={[
          t.returns.design(count),
          t.returns.guests(planned),
          ...(bare.length > 0 ? [t.returns.bare(bare.map((c) => c.guest.name || String(c.guest.id)).join(', '))] : []), // prettier-ignore
          ...(r.added.length > 0 ? [t.returns.added(r.added.length, names(r.added))] : []),
          ...(r.gone.length > 0 ? [t.returns.gone(r.gone.length, names(r.gone))] : []),
          ...(kept ? [t.returns.access] : []),
          ...r.taken.map((d) => t.returns.taken(told(d))),
        ]}
      />
      {look.length > 0 && <Group title={t.look.title} text={t.look.text} lines={look} />}
      <Group
        title={t.never.title}
        text={t.never.text}
        lines={[...t.never.lines, ...(kept ? [] : [t.never.access])]}
      />
    </>
  );
}

function Group({ title, text, lines }: { title: string; text?: string; lines: string[] }) {
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-sm font-semibold">{title}</h4>
      {text && <p className={muted}>{text}</p>}
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {lines.map((l) => (
          <li key={l} className="break-words">
            {l}
          </li>
        ))}
      </ul>
    </section>
  );
}
