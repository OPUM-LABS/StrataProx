// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { paperName } from '../../lib/paperCustomer.ts';
import { untouched } from '../../lib/untouched.ts';
import { useExpert } from '../../lib/expert.ts';
import {
  Building2,
  ArrowRight,
  Check,
  CircleCheck,
  Construction,
  Copy,
  Download,
  History,
  Pencil,
  Eraser,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { zodParser } from '../../lib/parsers.ts';
import { endsDue } from '../../lib/fileEnds.ts';
import { localDay } from '../../lib/routines.ts';
import { useFileEnds } from '../../store/fileEnds.ts';
import { freeName, projectCard, type ProjectCard } from '../../lib/projectCard.ts';
import type { Route } from '../../lib/routes.ts';
import { giveProject, numberProject } from '../../lib/customerApi.ts';
import { customerLabel } from '../../lib/rightsText.ts';
import { isNumber } from '../../lib/ownNumbers.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { mayCopy, rightOf, useAccess } from '../../store/access.ts';
import { NumberField } from '../customers/NumberField.tsx';
import { OwnNumber } from '../customers/OwnNumber.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { MetaSchema } from '../../model/schema.ts';
import {
  projectLibrary,
  useLibraryIndex,
  type LibraryResult,
  type ProjectEntry,
} from '../../store/projectLibrary.ts';
import { homeOf } from '../../store/newProject.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { Button } from '../ui/Button.tsx';
import { railSummaries } from '../wizard/outcomes.ts';
import { ProjectVersionsDialog } from './ProjectVersionsDialog.tsx';
import { resetOpenProject } from './resetProject.ts';

const parseName = zodParser(MetaSchema.shape.name);
const muted = 'text-xs text-slate-600 dark:text-slate-400';

const BADGE = {
  planned: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  building: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  running: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  plain: 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300',
} as const;

function Badge({ kind, children }: { kind: keyof typeof BADGE; children: React.ReactNode }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${BADGE[kind]}`}>{children}</span>
  );
}

/** One project: what it is, how it stands, and what can be done with it. */
export function ProjectTile({
  entry,
  active,
  local,
  deploying,
  choice,
  onOpen,
  onResult,
}: {
  entry: ProjectEntry;
  active: boolean;
  /** Only in this browser, not with the self-hosted service. */
  local: boolean;
  deploying: boolean;
  /** Two are being chosen to compare: this is all the card does then. */
  choice?: { chosen: boolean; onChoose: () => void };
  onOpen: (route: Route) => void;
  onResult: (result: LibraryResult) => void;
}) {
  const t = useT();
  const p = t.projects;
  const c = p.page;
  const locale = useLocale();
  const dates = useDateLocale();
  const index = useLibraryIndex();
  // The open project changes live, the others only with the list.
  const live = useProject((s) => (active ? s : null));
  const data = useMemo(
    () => (live ? pickProjectData(live) : projectLibrary().read(entry.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, index, entry.id],
  );
  const files = useFileEnds();
  const ends = endsDue(files, localDay()).filter((f) => f.project === entry.id).length;
  const card = useMemo(
    () => data && projectCard(data, new Date(), locale, deploying, ends),
    [data, deploying, locale, ends],
  );
  const [renaming, setRenaming] = useState(false);
  const [versions, setVersions] = useState(false);
  const { name } = entry;
  const access = useAccess();
  const number = access.projects[entry.id]?.number;
  // It stays with the same customer, so whoever may make none there gets none.
  const copies = hasService ? mayCopy(entry.id, access, entry.customer) : true;
  const looks = hasService && rightOf(entry.id, access) === 'view';
  const [moving, setMoving] = useState(false);
  const kept = data?.config.meta.kept;

  const open = () => {
    if (!data || !card) return;
    const r = projectLibrary().switchTo(entry.id);
    onResult(r);
    if (r.ok) onOpen(homeOf(data));
  };
  const remove = () => {
    if (local) {
      if (window.confirm(p.sync.discardConfirm(name))) serviceProjects()?.discard(entry.id);
      return;
    }
    const ask = hasService ? p.sync.removeConfirm(name) : p.removeConfirm(name);
    // Two of one name are told apart by these.
    const theirs = access.customers.length > 1 ? access.customers.find((c) => c.id === access.projects[entry.id]?.customer) : undefined; // prettier-ignore
    const which = [theirs ? customerLabel(theirs, t) : '', number].filter(Boolean).join(' · ');
    const all = [ask, which, deploying ? p.deployments.removeWarning : '']
      .filter(Boolean)
      .join('\n\n');
    if (window.confirm(all)) onResult(projectLibrary().drop(entry.id, true));
  };
  const names = index.projects.map((e) => e.name);

  return (
    <li
      data-project={entry.id}
      className={`flex min-w-0 flex-col gap-3 rounded-lg border bg-white p-4 dark:bg-slate-900 ${choice?.chosen ? 'bg-accent-500/14! ' : ''}${active ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'}`}
    >
      <div className="flex flex-col gap-2">
        {renaming ? (
          <RenameForm
            id={entry.id}
            name={name}
            number={number}
            onDone={(next) => {
              if (next !== null && next !== name) onResult(projectLibrary().rename(entry.id, next));
              setRenaming(false);
            }}
          />
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="min-w-0 text-base font-semibold wrap-anywhere">{name}</h2>
            <OwnNumber kind="projects" number={number} />
          </div>
        )}
        <p className="flex flex-wrap gap-1.5">
          {card && !kept && <Badge kind={card.state}>{c.states[card.state]}</Badge>}
          {kept && <Badge kind="plain">{c.keptOf(kept.of)}</Badge>}
          {active && <Badge kind="plain">{p.current}</Badge>}
          {card?.change && <Badge kind="building">{c.change(card.change)}</Badge>}
          {deploying && <Badge kind="building">{p.deployments.open}</Badge>}
          {local && <Badge kind="plain">{p.sync.onlyHere}</Badge>}
          {looks && <Badge kind="plain">{t.service.access.users.refusedShort}</Badge>}
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-2 text-sm">
        {card ? (
          <Facts card={card} kept={kept !== undefined} />
        ) : (
          <p className="text-red-700 dark:text-red-400">{p.compareView.unreadable}</p>
        )}
      </div>

      <p className={muted}>
        {p.changed(
          // Of the open one the list is a little behind (round 32).
          new Date(live?.config.meta.updatedAt ?? entry.updatedAt).toLocaleString(dates, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        )}
      </p>
      {choice ? (
        <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
          <Button
            aria-pressed={choice.chosen}
            disabled={!data}
            icon={choice.chosen ? <Check className="h-4 w-4" aria-hidden /> : undefined}
            onClick={choice.onChoose}
          >
            {choice.chosen ? c.chosen : c.pick}
            <span className="sr-only">: {name}</span>
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <span className="flex flex-wrap gap-2">
            {card && (
              <Button
                variant={active ? 'primary' : 'secondary'}
                icon={<ArrowRight className="h-4 w-4" aria-hidden />}
                onClick={open}
              >
                {active ? c.goOn : p.open}
                <span className="sr-only">: {name}</span>
              </Button>
            )}
            {local && copies && (
              <Button onClick={() => serviceProjects()?.moveIn(entry.id)}>
                {p.sync.moveIn}
                <span className="sr-only">: {name}</span>
              </Button>
            )}
          </span>
          <span className="flex">
            {data && (
              <>
                {!looks && (
                  <Tool
                    Icon={Pencil}
                    label={number ? p.numbers.change(name) : c.rename(name)}
                    onClick={() => setRenaming(true)}
                  />
                )}
                {copies && (
                  <Tool
                    Icon={Copy}
                    label={c.duplicate(name)}
                    onClick={() =>
                      onResult(
                        projectLibrary().copy(entry.id, freeName(p.duplicateName(name), names)),
                      )
                    }
                  />
                )}
                <Tool
                  Icon={Download}
                  label={c.export(name)}
                  onClick={() =>
                    downloadText(
                      projectFileName(paperName(name, entry.id)),
                      serializeProject(data),
                      'application/json',
                    )
                  }
                />
                {hasService && !local && (
                  <Tool
                    Icon={History}
                    label={p.versions.title(name)}
                    onClick={() => setVersions(true)}
                  />
                )}
                {hasService && isAdmin && !local && access.customers.length > 1 && (
                  <Tool
                    Icon={Building2}
                    label={`${p.customers.move}: ${name}`}
                    onClick={() => setMoving(!moving)}
                  />
                )}
                {active && !looks && (
                  <Tool
                    Icon={Eraser}
                    label={c.reset(name)}
                    onClick={() => void resetOpenProject()}
                  />
                )}
              </>
            )}
            {!looks && <Tool Icon={Trash2} danger label={p.remove(name)} onClick={remove} />}
          </span>
        </div>
      )}
      {moving && <MoveTo id={entry.id} name={name} onDone={() => setMoving(false)} />}
      {versions && (
        <ProjectVersionsDialog id={entry.id} name={name} onClose={() => setVersions(false)} />
      )}
    </li>
  );
}

/** Gives the project to another customer. */
function MoveTo({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const t = useT();
  const c = t.projects.customers;
  const access = useAccess();
  const [to, setTo] = useState(access.projects[id]?.customer ?? '');
  const [failed, setFailed] = useState(false);
  return (
    <form
      className="flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-slate-800"
      onSubmit={(e) => {
        e.preventDefault();
        giveProject(id, to).then(
          () => {
            void serviceProjects()?.pass();
            onDone();
          },
          () => setFailed(true),
        );
      }}
    >
      <Field label={c.moveTo(name)} hint={failed ? t.service.failures.offline : c.moveText}>
        {(field, hint) => (
          <select
            id={field}
            aria-describedby={hint}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={inputClass}
          >
            {access.customers.map((x) => (
              <option key={x.id} value={x.id}>
                {customerLabel(x, t)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <span className="flex gap-2">
        <Button type="submit" variant="primary" disabled={to === access.projects[id]?.customer}>
          {c.save}
        </Button>
        <Button onClick={onDone}>{c.cancel}</Button>
      </span>
    </form>
  );
}

/** Servers and storage, then what matters most in this state. */
function Facts({ card, kept }: { card: ProjectCard; kept: boolean }) {
  const expert = useExpert();
  const t = useT();
  const c = t.projects.page;
  const dates = useDateLocale();
  const rail = useMemo(() => railSummaries(card.config, planNetwork(card.config), t), [card, t]);
  const { done, total } = card.progress;
  const waiting = [
    card.problems > 0 ? (card.stale ? c.problemsThen : c.problems)(card.problems) : '',
    card.due > 0 ? c.due(card.due) : '',
  ].filter(Boolean);
  const read = card.readAt !== '' && !card.stale;
  const known = read && card.unknown === 0 && card.rounds.length === 0;
  return (
    <>
      <p className="wrap-anywhere">
        {rail.servers}
        <br />
        {rail.cluster}
        <br />
        {rail.storage}
      </p>
      {kept && <p className={muted}>{c.keptTile}</p>}
      {!kept &&
        card.rounds.map((r) => (
          <p
            key={r.kind}
            className="flex items-start gap-1.5 font-medium text-amber-800 dark:text-amber-300"
          >
            <Construction className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              {t.output.operation.rounds.titles[r.kind]}
              {r.name && `: ${r.name}`}
            </span>
          </p>
        ))}
      {kept ? null : card.inUse ? (
        <p
          className={`flex items-start gap-1.5 ${waiting.length > 0 ? 'font-medium text-amber-800 dark:text-amber-300' : ''}`}
        >
          {waiting.length > 0 ? (
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : known ? (
            <CircleCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden
            />
          ) : null}
          {waiting.length > 0
            ? waiting.join(' · ')
            : known
              ? c.well
              : read && card.unknown > 0
                ? c.mostWell
                : card.never > 0
                  ? c.neverDone(card.never)
                  : c.notDue}
        </p>
      ) : (
        <p>
          {untouched(card.config)
            ? t.health.score.notYet
            : card.critical + card.warnings === 0
              ? expert
                ? t.health.page.allClear
                : c.score(card.score)
              : [
                  expert ? '' : c.score(card.score),
                  [
                    card.critical > 0 ? t.app.criticalCount(card.critical) : '',
                    card.warnings > 0 ? t.app.warningCount(card.warnings) : '',
                  ]
                    .filter(Boolean)
                    .join(', '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
        </p>
      )}
      {!kept && card.state === 'building' && total > 0 && (
        <div className="flex flex-col gap-1">
          <div
            role="progressbar"
            aria-label={t.app.topBar.deploymentPlan}
            aria-valuenow={done}
            aria-valuemin={0}
            aria-valuemax={total}
            className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800"
          >
            <div
              className="h-full rounded-full bg-accent-500"
              style={{ width: `${(100 * done) / total}%` }}
            />
          </div>
          <p className={muted}>{c.steps(done, total)}</p>
        </div>
      )}
      {card.inUse && (
        <p className={muted}>
          {card.readAt
            ? c.readAt(
                new Date(card.readAt).toLocaleString(dates, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
                card.stale,
              )
            : c.neverRead}
        </p>
      )}
    </>
  );
}

function Tool({
  Icon,
  label,
  danger,
  onClick,
}: {
  Icon: LucideIcon;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`rounded-md p-2 text-slate-600 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 ${danger ? 'hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}

/** Its name, and with StrataProx for several people its number. */
function RenameForm({
  id,
  name,
  number,
  onDone,
}: {
  id: string;
  name: string;
  /** Missing = it is only in this browser. */
  number: string | undefined;
  onDone: (name: string | null) => void;
}) {
  const t = useT();
  const [value, setValue] = useState(name);
  const [own, setOwn] = useState(number ?? '');
  const [error, setError] = useState<string | null>(null);
  const parsed = parseName(value);
  const fits = number === undefined || isNumber(own.trim());
  const save = async () => {
    if (!parsed.ok || !fits) return;
    if (number !== undefined && own.trim() !== number) {
      try {
        await numberProject(id, own.trim());
      } catch (e) {
        const code = e instanceof ServiceFailure ? e.code : 'offline';
        return setError(t.service.failures[code]);
      }
      void serviceProjects()?.pass();
    }
    onDone(parsed.value);
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => e.key === 'Escape' && onDone(null)}
    >
      <input
        autoFocus
        value={value}
        aria-label={t.app.topBar.projectName}
        aria-invalid={!parsed.ok}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
        className={inputClass}
      />
      {!parsed.ok && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {value.trim() ? t.projects.nameLong(value.trim().length) : t.projects.nameNone}
        </p>
      )}
      {number !== undefined && (
        <NumberField
          kind="projects"
          value={own}
          error={error}
          onChange={(v) => {
            setOwn(v);
            setError(null);
          }}
        />
      )}
      <span className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!parsed.ok || !fits}>
          {t.projects.page.save}
        </Button>
        <Button onClick={() => onDone(null)}>{t.projects.page.cancel}</Button>
      </span>
    </form>
  );
}
