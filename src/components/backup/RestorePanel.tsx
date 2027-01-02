// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { closeBackup, openBackup, restoreBackup } from '../../lib/backupApi.ts';
import type {
  BackupFile,
  RestoreChoice,
  RestoreDone,
  RestoreProject,
  RestoreView,
} from '../../lib/backupTypes.ts';
import { openPage } from '../../lib/hashNav.ts';
import { countChoice, hasConflicts, restoreDefaults, type RestoreWay } from '../../lib/restoreChoice.ts'; // prettier-ignore
import { customerName } from '../../lib/rightsText.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import type { Act } from './useBackup.tsx';
import { useShown } from './useShown.ts';

const muted = 'text-slate-600 dark:text-slate-400';
const check = 'mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent-500';
const select = `${inputClass} w-auto! max-w-full py-1!`;

/** The passphrase, before anything of a backup is known. */
export function OpenForm({
  file,
  act,
  onClose,
}: {
  file: BackupFile;
  act: Act;
  onClose: () => void;
}) {
  const T = useT().selfBackup;
  const t = T.restore;
  const shown = useShown();
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <FormSection id="backup-restore" title={t.title} description={t.of(shown.at(file.at))}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void act(() => openBackup(file.name, phrase), 'locked')
            .then((ok) => ok && onClose())
            .finally(() => setBusy(false));
        }}
      >
        <Field label={t.passphrase} hint={t.passphraseSince(shown.at(file.passphraseSince))}>
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              type="password"
              autoComplete="off"
              autoFocus
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              className={`${inputClass} max-w-md font-mono`}
            />
          )}
        </Field>
        <p className="text-sm">{t.openText}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" busy={busy} disabled={busy || phrase === ''}>
            {t.open}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {T.make.cancel}
          </Button>
        </div>
      </form>
    </FormSection>
  );
}

/** What is in an open backup beside what is here, and what of it comes back. */
export function RestorePanel({
  view: v,
  act,
  onDone,
}: {
  view: RestoreView;
  act: Act;
  onDone: (done: RestoreDone) => void;
}) {
  const T = useT();
  const t = T.selfBackup.restore;
  const shown = useShown();
  const [way, setWay] = useState<RestoreWay>('merge');
  const [choice, setChoice] = useState<RestoreChoice>(() => restoreDefaults(v, 'merge'));
  const [busy, setBusy] = useState(false);
  const patch = (p: Partial<RestoreChoice>) => setChoice((c) => ({ ...c, ...p }));
  const inList = (list: string[], id: string, on: boolean) =>
    on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id);
  const counted = countChoice(choice, v.files.count - v.files.lost, v.snippets);
  const what = counted.map(([k, n]) => (k === 'log' ? t.counts.log : t.counts[k](n)));
  const nameOf = (id: string) => customerName(v.customers.find((c) => c.id === id) ?? { id, name: '' }, T); // prettier-ignore
  const several = new Set(v.projects.map((p) => p.customer)).size > 1;
  const gone = [...v.projects, ...v.customers].some((x) => x.state === 'gone');
  const line = (
    id: string,
    on: boolean,
    onChange: (on: boolean) => void,
    name: ReactNode,
    about: ReactNode,
    disabled = false,
  ) => (
    <li key={id} className="py-2">
      <label className={`flex items-start gap-2.5 text-sm ${disabled ? '' : 'cursor-pointer'}`}>
        <input
          type="checkbox"
          className={`${check} disabled:cursor-not-allowed disabled:opacity-40`}
          checked={on}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="min-w-0">
          <span className="font-medium wrap-anywhere">{name}</span>
          <span className={`block ${muted}`}>{about}</span>
        </span>
      </label>
    </li>
  );
  const part = (title: string, note: ReactNode, rows: ReactNode) => (
    <section className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{title}</h3>
      {note && <p className="max-w-prose text-sm">{note}</p>}
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">{rows}</ul>
    </section>
  );
  const project = (p: RestoreProject) => {
    const here = p.hereAt !== undefined;
    const value = choice.projects[p.id] ?? 'keep';
    const about = [
      several && nameOf(p.customer),
      t.states[p.state],
      here && p.state !== 'same' && t.here(shown.at(p.hereAt!)),
      p.state !== 'same' && t.then(shown.at(p.savedAt)),
    ].filter(Boolean);
    return (
      <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
        <span className="min-w-0 flex-1 basis-72 text-sm">
          <span className="font-medium wrap-anywhere">{p.name}</span>
          <span className={`block ${muted}`}>{about.join(' · ')}</span>
        </span>
        {p.state !== 'same' && (
          <select
            aria-label={p.name}
            className={select}
            value={value}
            onChange={(e) => {
              const next = { ...choice.projects };
              if (e.target.value === 'keep') delete next[p.id];
              else next[p.id] = e.target.value as 'backup' | 'both';
              patch({ projects: next });
            }}
          >
            <option value="keep">{here ? t.take.keep : t.leaveOut}</option>
            <option value="backup">{here ? t.take.backup : t.take.add}</option>
            {here && <option value="both">{t.take.both}</option>}
          </select>
        )}
      </li>
    );
  };
  const nothing =
    v.projects.every((p) => p.state === 'same') &&
    v.customers.every((c) => c.state === 'same') &&
    v.connections.every((c) => c.state === 'here' && c.nights === 0) &&
    v.people.every((p) => p.state === 'here') &&
    v.settings.every((s) => s.state === 'same') &&
    v.log === 0 &&
    v.files.count === 0 &&
    v.snippets === 0 &&
    v.deployments.length === 0;
  const close = () => void act(closeBackup);
  return (
    <FormSection
      id="backup-restore"
      title={t.title}
      description={`${t.of(shown.at(v.at))}. ${t.openText}`}
    >
      {nothing ? (
        <p className="text-sm">{t.nothing}</p>
      ) : (
        <>
          {!v.fresh && hasConflicts(v) && (
            <>
              <Segmented
                label={t.how}
                variant="cards"
                columns={2}
                value={way}
                onChange={(w: RestoreWay) => {
                  setWay(w);
                  setChoice(restoreDefaults(v, w));
                }}
                options={(['merge', 'overwrite'] as const).map((w) => ({
                  value: w,
                  label: t.ways[w].title,
                  description: t.ways[w].text,
                }))}
              />
              <p className="text-sm">{t.single}</p>
            </>
          )}
          {gone && <Banner tone="warning" title={t.goneNote} />}
          {v.projects.length > 0 &&
            part(
              t.projects,
              v.projects.some((p) => p.hereAt && p.state !== 'same') && t.versionNote,
              v.projects.map(project),
            )}
          {v.customers.length > 0 &&
            part(
              t.customers,
              t.customersNote,
              v.customers.map((c) =>
                line(
                  c.id,
                  choice.customers.includes(c.id),
                  (on) => patch({ customers: inList(choice.customers, c.id, on) }),
                  customerName(c, T),
                  t.states[c.state],
                  c.state === 'same',
                ),
              ),
            )}
          {v.connections.length > 0 &&
            part(
              t.connections,
              v.connections.some((c) => c.state === 'new') && t.keys[v.key],
              v.connections.map((c) =>
                line(
                  c.id,
                  choice.connections.includes(c.id),
                  (on) => patch({ connections: inList(choice.connections, c.id, on) }),
                  c.name === c.address ? c.name : `${c.name} · ${c.address}`,
                  c.state === 'new'
                    ? t.states.new
                    : [t.connectionHere, c.nights > 0 && `${t.nights(c.nights)}: ${t.addNights}`]
                        .filter(Boolean)
                        .join(' · '),
                  c.state === 'here' && c.nights === 0,
                ),
              ),
            )}
          {v.people.length > 0 &&
            part(
              t.people,
              v.logins ? t.loginsNote(shown.day(v.at)) : t.peopleNote,
              v.people.map((p) => (
                <li
                  key={p.name}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
                >
                  <span className="min-w-0 flex-1 basis-72 text-sm">
                    <span className="font-medium wrap-anywhere">{p.name}</span>
                    <span className={`block ${muted}`}>
                      {[
                        T.service.access.users.roles[p.role].title,
                        p.state === 'here' ? t.personHere : !v.fresh && t.personNew,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  {p.state === 'new' && (
                    <select
                      aria-label={p.name}
                      className={select}
                      value={choice.people[p.name] ?? 'none'}
                      onChange={(e) => {
                        const next = { ...choice.people };
                        if (e.target.value === 'none') delete next[p.name];
                        else next[p.name] = e.target.value as 'login' | 'invite';
                        patch({ people: next });
                      }}
                    >
                      <option value="none">{t.leaveOut}</option>
                      <option value="invite">{t.invite}</option>
                      {v.logins && p.ready && <option value="login">{t.login}</option>}
                    </select>
                  )}
                </li>
              )),
            )}
          {v.settings.length > 0 &&
            part(
              t.settings,
              null,
              v.settings.map((s) =>
                line(
                  s.id,
                  choice.settings.includes(s.id),
                  (on) =>
                    patch({
                      settings: on
                        ? [...choice.settings, s.id]
                        : choice.settings.filter((x) => x !== s.id),
                    }),
                  t.setting[s.id],
                  t.states[s.state],
                  s.state === 'same',
                ),
              ),
            )}
          {v.files.count > 0 &&
            part(
              t.files,
              v.files.lost > 0 && t.filesLost(v.files.lost),
              line(
                'files',
                choice.files,
                (files) => patch({ files }),
                t.files,
                t.filesText(v.files.count, shown.size(v.files.size)),
                v.files.count === v.files.lost,
              ),
            )}
          {v.snippets > 0 &&
            part(
              t.snippets,
              null,
              line(
                'snippets',
                choice.snippets,
                (snippets) => patch({ snippets }),
                t.snippets,
                t.snippetsText(v.snippets),
              ),
            )}
          {v.log > 0 &&
            part(
              t.log,
              null,
              line('log', choice.log, (log) => patch({ log }), t.log, t.logText(v.log)),
            )}
          {v.deployments.length > 0 &&
            part(
              t.deployments,
              t.deploymentsNote,
              v.deployments.map((d) =>
                line(
                  d.id,
                  choice.deployments.includes(d.id),
                  (on) => patch({ deployments: inList(choice.deployments, d.id, on) }),
                  d.project,
                  d.hosts.join(', '),
                ),
              ),
            )}
        </>
      )}
      <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        {!nothing && <p className="text-sm">{t.before}</p>}
        <div className="flex flex-wrap gap-2">
          {!nothing && (
            <Button
              variant="primary"
              icon={<RotateCcw className="h-4 w-4" aria-hidden />}
              busy={busy}
              disabled={busy || counted.length === 0}
              onClick={() => {
                if (!window.confirm(t.confirm(what.map((w) => `• ${w}`).join('\n')))) return;
                setBusy(true);
                let done: RestoreDone | null = null;
                void act(async () => {
                  done = await restoreBackup(v.name, t.copyName(shown.day(v.at)), choice);
                }, 'locked')
                  .then((ok) => ok && done && onDone(done))
                  .finally(() => setBusy(false));
              }}
            >
              {counted.length === 0 ? t.buttonNone : t.button}
            </Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={close}>
            {t.close}
          </Button>
        </div>
      </div>
    </FormSection>
  );
}

/** What came back, and what somebody has to do now: codes to pass on are shown only here. */
export function RestoredPanel({ done, onClose }: { done: RestoreDone; onClose: () => void }) {
  const t = useT().selfBackup.restore;
  const shown = useShown();
  const { counts } = done;
  const what = (
    ['projects', 'customers', 'files', 'snippets', 'connections', 'people', 'settings'] as const
  ).flatMap((k) => (counts[k] > 0 ? [t.counts[k](counts[k])] : []));
  const failed = done.failed.map((f) =>
    f.what === 'setting' && f.name in t.setting
      ? t.setting[f.name as keyof typeof t.setting]
      : f.name,
  );
  return (
    <FormSection id="backup-restore" title={t.title}>
      <div role="status" className="flex flex-col gap-4">
        <Banner tone={failed.length > 0 ? 'warning' : 'success'} title={t.done}>
          {what.length > 0 && <p>{t.doneText(what.join(', '))}</p>}
          <p className="wrap-anywhere">{t.back(done.before)}</p>
        </Banner>
        {failed.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">{t.failed}</p>
            <ul className="list-disc pl-5">
              {failed.map((f, i) => (
                <li key={i} className="wrap-anywhere">
                  {f}
                </li>
              ))}
            </ul>
            {done.failed.some((f) => f.what === 'person') && <p>{t.failedPeople}</p>}
          </div>
        )}
        {done.invited.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">{t.invited}</p>
            <ul className="mt-1 flex flex-col gap-1">
              {done.invited.map((i) => (
                <li key={i.name}>
                  {i.name}: <span className="font-mono">{i.code}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1">{t.invitedUntil(shown.at(done.invited[0]!.until))}</p>
          </div>
        )}
        {/* What is still valid must not be thrown away. */}
        {done.own === 'other' && <p className="max-w-prose text-sm">{t.ownNote}</p>}
        <div className="flex flex-wrap gap-2">
          {counts.projects > 0 && (
            <Button variant="primary" onClick={() => openPage({ view: 'projects' })}>
              {t.toProjects}
            </Button>
          )}
          <Button variant={counts.projects > 0 ? 'secondary' : 'primary'} onClick={onClose}>
            {t.finish}
          </Button>
        </div>
      </div>
    </FormSection>
  );
}
