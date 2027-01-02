// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft } from '../../store/useDraft.ts';
import { ArrowRight, Pencil, Play, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { changePicture } from '../../engine/changePicture.ts';
import { diffProjects } from '../../engine/changePlan.ts';
import { pathLabel, valueText, whatChanged } from '../../engine/whatChanged.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { fitOf, isEmptyDraft, withPrepared } from '../../lib/prepared.ts';
import { ChangeSchema, MAX_PREPARED, type Prepared, type ProjectData } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

const NONE: Prepared[] = [];
const FACTS = 4;

/** The changes that are thought through already, and a place to begin another one. */
export function PreparedList({ locked }: { locked?: string | undefined }) {
  const t = useT().projects.change.prepared;
  const prepared = useProject((s) => s.prepared ?? NONE);
  const change = useProject((s) => s.change);
  return (
    <FormSection
      id="change-prepared"
      title={prepared.length > 0 ? t.titleCount(prepared.length) : t.title}
      question={change ? t.textWhile(change.name) : t.text}
      locked={locked}
    >
      {prepared.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {prepared.map((p) => (
            <Row key={p.id} prepared={p} running={change?.name ?? null} />
          ))}
        </ul>
      )}
      {prepared.length < MAX_PREPARED && <NewOne />}
    </FormSection>
  );
}

function Row({ prepared: p, running }: { prepared: Prepared; running: string | null }) {
  const T = useT();
  const t = T.projects.change.prepared;
  const locale = useLocale();
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const start = useProject((s) => s.startPrepared);
  const open = useProject((s) => s.openPrepared);
  const remove = useProject((s) => s.removePrepared);
  const settle = useProject((s) => s.settlePrepared);
  const fit = useMemo(() => fitOf(p, config), [p, config]);
  const target = fit.config;
  const facts = useMemo(() => {
    if (!target) return [];
    const { facts: seen } = changePicture(config, target, diffProjects(config, target).items, {}, locale, undefined, servers); // prettier-ignore
    if (seen.length > 0) return seen;
    // Nothing of what the picture shows: then the settings themselves.
    const as = (c: typeof config) => ({ config: c }) as ProjectData;
    return whatChanged(as(config), as(target), T).map((x) => ({ label: x.label, from: x.from || null, to: x.to || null })); // prettier-ignore
  }, [config, target, locale, servers, T]);
  /** By clash: the value that was prepared counts. */
  const [mine, setMine] = useState<Record<number, boolean>>({});
  const asks = fit.clashes.length > 0;
  const nothing = isEmptyDraft(p);
  const works = target !== null && !asks;
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0" data-prepared={p.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-sm font-semibold wrap-anywhere">{p.name}</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t.made(new Date(p.at).toLocaleDateString(dates, { dateStyle: 'medium' }), p.by)}
          </p>
          <p className="mt-1 text-sm" hidden={asks || !target}>
            {nothing
              ? t.empty
              : facts
                  .slice(0, FACTS)
                  .map((f) =>
                    f.from || f.to ? `${f.label}: ${f.from ?? '–'} → ${f.to ?? '–'}` : f.label,
                  )
                  .join(' · ') || t.small}
            {facts.length > FACTS && ` … (${facts.length})`}
          </p>
        </div>
        <span className="flex flex-wrap gap-1.5">
          {!running && !nothing && (
            <Button
              variant="primary"
              disabled={!works}
              title={works ? undefined : t.answerFirst}
              icon={<Play className="h-4 w-4" aria-hidden />}
              onClick={() => {
                if (start(p.id)) window.scrollTo({ top: 0 });
              }}
            >
              {t.start}
              <span className="sr-only">: {p.name}</span>
            </Button>
          )}
          <Button
            disabled={!works}
            title={works ? undefined : t.answerFirst}
            icon={<Pencil className="h-4 w-4" aria-hidden />}
            onClick={() => {
              if (open(p.id)) openPage({ view: 'change' });
            }}
          >
            {t.open}
            <span className="sr-only">: {p.name}</span>
          </Button>
          <Button
            variant="ghost"
            aria-label={`${t.remove}: ${p.name}`}
            title={t.remove}
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => {
              if (window.confirm(t.removeConfirm(p.name))) remove(p.id);
            }}
          />
        </span>
      </div>
      {target === null && <Note text={t.broken} />}
      {fit.fewer && <Note text={t.fewer} />}
      {target && asks && (
        <form
          className="flex flex-col gap-3 rounded-md border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-500/10 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            const next = withPrepared(
              target,
              fit.clashes.filter((_, i) => mine[i] ?? true),
            );
            if (next) settle(p.id, next);
          }}
        >
          <p className="text-sm font-medium">{t.clash}</p>
          {fit.clashes.map((c, i) => {
            const say = (v: unknown) => valueText(v, T) || t.more;
            return (
              <Segmented
                key={c.path.join('.')}
                label={pathLabel(['config', ...c.path], T).label}
                value={(mine[i] ?? true) ? 'mine' : 'theirs'}
                options={[
                  { value: 'mine', label: t.asPrepared(say(c.mine)) },
                  { value: 'theirs', label: t.asNow(say(c.theirs)) },
                ]}
                onChange={(v) => setMine({ ...mine, [i]: v === 'mine' })}
              />
            );
          })}
          <Button type="submit" variant="primary" className="w-fit">
            {t.settle}
          </Button>
        </form>
      )}
    </li>
  );
}

function Note({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-300">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

function NewOne() {
  const T = useT();
  const t = T.projects.change.prepared;
  const prepare = useProject((s) => s.prepareChange);
  const { me } = useProjectSync();
  const [name, setName, saved] = useDraft('prepare');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const r = ChangeSchema.shape.name.safeParse(name);
        if (!r.success) return setError(T.common.validationError(r.error.issues[0]?.message ?? ''));
        if (!prepare(r.data, me)) return;
        saved();
        openPage({ view: 'change' });
      }}
    >
      <Field label={t.name} {...(error ? { hint: error } : {})} className="min-w-0 flex-1 basis-72">
        {(id, hint) => (
          <input
            id={id}
            aria-describedby={hint}
            aria-invalid={error ? true : undefined}
            value={name}
            maxLength={80}
            placeholder={T.projects.change.namePlaceholder}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            className={inputClass}
          />
        )}
      </Field>
      <Button type="submit" icon={<Plus className="h-4 w-4" aria-hidden />}>
        {t.add}
      </Button>
    </form>
  );
}

/** Leaves the prepared change; it stays in the list. */
export function BackToCluster({ primary = false }: { primary?: boolean }) {
  const t = useT().projects.change.prepared;
  const leave = useProject((s) => s.leavePrepared);
  return (
    <Button
      variant={primary ? 'primary' : 'secondary'}
      icon={<ArrowRight className="h-4 w-4" aria-hidden />}
      onClick={() => {
        leave();
        openPage({ view: 'change' });
      }}
    >
      {t.back}
    </Button>
  );
}
