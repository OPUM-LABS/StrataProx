// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { paperName } from '../../lib/paperCustomer.ts';
import { Check, CircleHelp, Clock, Download, Hourglass, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  countReady,
  openReady,
  readiness,
  toHandOver,
  withoutBackups,
  type ReadyDate,
  type ReadyItem,
} from '../../engine/readiness.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { openPage } from '../../lib/hashNav.ts';
import { goToField } from '../../lib/focusField.ts';
import { localDay } from '../../lib/routines.ts';
import { goToPart } from '../../lib/places.ts';
import { hasService } from '../../lib/service.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { useActivity } from '../../store/activity.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { openReadWindow } from '../../store/readWindow.ts';
import { Button } from '../ui/Button.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { storedBackups } from '../../engine/storedBackups.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { Fold } from '../ui/Fold.tsx';
import { useGuestCover } from './useGuestCover.ts';
import { useNow } from './useOperation.ts';

const ICON = {
  ok: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  missing: { icon: X, className: 'text-red-600 dark:text-red-400' },
  old: { icon: Clock, className: 'text-amber-600 dark:text-amber-400' },
  unknown: { icon: CircleHelp, className: 'text-slate-500 dark:text-slate-400' },
  later: { icon: Hourglass, className: 'text-slate-500 dark:text-slate-400' },
} as const;
/** So many guests are named. */
const NAMED = 6;
const GUIDE =
  'https://github.com/OPUM-LABS/StrataProx/blob/main/service/docs/after-a-loss.md#rehearse-it';
const link =
  'text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

const useReady = () => {
  const now = useNow();
  const { self } = useActivity();
  const project = useProject((s) => s);
  return useMemo(
    () => readiness(pickProjectData(project), { now, service: hasService, self }),
    [project, now, self],
  );
};

/**
 * What would be missing if the cluster were lost today (engine/readiness.ts): each thing with
 * its state and the one thing to do about it; the first open one is the next.
 */
export function ReadyPanel() {
  const t = useT().projects.ready;
  const items = useReady();
  const { open, total } = countReady(items);
  const bare = withoutBackups(items);
  const todo = items.filter((i) => i.state !== 'ok');
  const taken = items.filter((i) => i.state === 'ok' && i.why === 'accepted');
  const done = items.filter((i) => i.state === 'ok' && i.why !== 'accepted');
  return (
    <div className="flex flex-col gap-3">
      <div role="status">
        <Banner
          tone={open > 0 ? 'warning' : bare ? 'info' : 'success'}
          title={open > 0 ? t.open(open, total) : bare ? t.nothingOpen : t.allReady}
        >
          <p>{open > 0 ? t.openText : bare ? t.noBackupText : t.allReadyText}</p>
        </Banner>
      </div>
      {todo.length > 0 && <ReadyRows items={todo} />}
      {/* Decided is not the same as in order. */}
      {taken.length > 0 && (
        <Fold id="ready-accepted" title={t.acceptedRisks(taken.length)}>
          <ReadyRows items={taken} />
        </Fold>
      )}
      {done.length > 0 && (
        <Fold id="ready-done" title={t.inOrder(done.length)}>
          <ReadyRows items={done} />
        </Fold>
      )}
    </div>
  );
}

/** Those that are handed over with the installation, to do where the list for it stands. */
export function HandoverReady({ onLeave }: { onLeave: () => void }) {
  return <ReadyRows items={toHandOver(useReady())} onLeave={onLeave} />;
}

/** Downloaded, and nobody has said yet where it is: also after a look at another page. */
const MADE = new Map<string, string>();

function ReadyRows({
  items,
  onLeave,
}: {
  items: ReadyItem[];
  /** Before another page opens, so that there is a way back. */
  onLeave?: () => void;
}) {
  const t = useT().projects.ready;
  const dates = useDateLocale();
  const project = useProject((s) => s);
  const setReady = useProject((s) => s.setReady);
  const updateReport = useProject((s) => s.updateReport);
  const next = openReady(items)[0]?.id;

  const listed = useGuestCover() !== null;

  const day = (at: string) => new Date(at).toLocaleDateString(dates, { dateStyle: 'medium' });
  const { activeId } = useLibraryIndex();
  const [made, keepMade] = useState<string | null>(() => MADE.get(activeId) ?? null);
  const setMade = (at: string | null) => {
    if (at) MADE.set(activeId, at);
    else MADE.delete(activeId);
    keepMade(at);
  };
  const download = () => {
    // It counts once somebody says that it is somewhere else; until then only that it was made.
    setMade(new Date().toISOString());
    const data = pickProjectData(projectStore.getState());
    downloadText(
      projectFileName(paperName(data.config.meta.name)).replace(
        '.strataprox.json',
        '-rescue.strataprox.json',
      ),
      serializeProject(data),
      'application/json',
    );
  };
  /** What Proxmox VE calls the storage of the backup server. */
  const pbs = storedBackups(Object.values(currentReads(project.servers)))?.find((s) => s.type === 'pbs')?.storage ?? ''; // prettier-ignore
  const names = (i: ReadyItem) =>
    `${(i.names ?? []).slice(0, NAMED).join(', ')}${(i.names?.length ?? 0) > NAMED ? ', …' : ''}`;

  const detail = (i: ReadyItem): string => {
    const x: Partial<Record<string, string | ((arg: string) => string)>> = t.items[i.id];
    if (i.id === 'guests' && i.state === 'missing' && !i.why)
      return t.items.guests.without(names(i));
    if (i.id === 'reads' && !hasService && i.state !== 'ok') return t.items.reads.byHand;
    if (i.id === 'key' && i.state !== 'ok') return t.items.key.missing(pbs);
    const text = (i.why && x[i.why]) ?? x[i.state] ?? x.missing!;
    return typeof text === 'string' ? text : text(i.names ? names(i) : i.at ? day(i.at) : '');
  };

  const confirm = (what: ReadyDate, label: string) => (
    <Button
      variant={next === what ? 'primary' : undefined}
      onClick={() => setReady(what, localDay())}
    >
      {label}
    </Button>
  );
  const takeBack = (what: ReadyDate) => (
    <Button variant="ghost" onClick={() => setReady(what, null)}>
      {t.takeBack}
    </Button>
  );
  const answer = useProject((s) => s.answerQuestion);
  const said = (back: 'unknown') => (
    <Button variant="ghost" onClick={() => answer('offsite', back)}>
      {t.takeBack}
    </Button>
  );
  const go = (label: string, run: () => void, id: ReadyItem['id']) => (
    <Button variant={next === id ? 'primary' : undefined} onClick={run}>
      {label}
    </Button>
  );
  const action = (i: ReadyItem): ReactNode => {
    const ok = i.state === 'ok';
    switch (i.id) {
      case 'reads':
        if (ok) return null;
        if (!hasService) return go(t.act.read, () => openReadWindow('state'), i.id);
        return go(i.state === 'old' ? t.act.look : t.act.reads, () => goToPart('history'), i.id);
      case 'guests':
        if (i.why === 'looked') return takeBack('guests');
        if (ok || i.state === 'later') return null;
        if (i.why === 'none')
          return go(t.act.setting, () => goToField('backup', 'backup.solution'), i.id);
        if (i.why === 'other' || i.why === 'veeam') return confirm('guests', t.act.guests);
        // The list is only on the page when there is one.
        return listed ? go(t.act.look, () => goToPart('guest-backups'), i.id) : null;
      case 'offsite':
        if (ok) return project.config.meta.answers?.offsite === 'yes' ? said('unknown') : null;
        // Nobody can read it: whoever knows says so right here.
        return (
          <>
            {i.why === undefined && (
              <Button
                variant={next === 'offsite' ? 'primary' : undefined}
                onClick={() => answer('offsite', 'yes')}
              >
                {t.act.offsite}
              </Button>
            )}
            {i.state === 'unknown' && (
              <Button onClick={() => answer('offsite', 'no')}>{t.act.noOffsite}</Button>
            )}
            <button
              type="button"
              className={`${link} cursor-pointer`}
              onClick={() => goToField('backup', 'backup.offsiteCopy')}
            >
              {t.act.setting}
            </button>
          </>
        );
      case 'self':
        return ok || i.state === 'later'
          ? null
          : go(t.act.self, () => openPage({ view: 'backups' }), i.id);
      case 'file':
        return (
          <>
            <Button
              variant={next === 'file' && !made ? 'primary' : undefined}
              icon={<Download className="h-4 w-4" aria-hidden />}
              onClick={download}
            >
              {t.act.file}
            </Button>
            {made && (
              <Button
                variant="primary"
                onClick={() => {
                  // Of the moment it was made: what was edited since is not in it.
                  setReady('file', made);
                  setMade(null);
                }}
              >
                {t.act.fileThere}
              </Button>
            )}
            {ok && !made && takeBack('file')}
          </>
        );
      case 'key':
        return ok ? takeBack('key') : confirm('key', t.act.key);
      case 'notes':
        return ok ? takeBack('notes') : confirm('notes', t.act.notes);
      case 'sheet':
        return (
          <>
            <button
              type="button"
              className={`${link} cursor-pointer`}
              onClick={() => {
                onLeave?.();
                updateReport({ level: 'emergency' });
                openPage({ view: 'docs' });
              }}
            >
              {t.act.sheetGo}
            </button>
            {ok ? takeBack('sheet') : confirm('sheet', t.act.sheet)}
          </>
        );
      case 'rehearsal':
        if (i.state === 'later') return null;
        return (
          <>
            <a className={link} href={GUIDE} target="_blank" rel="noreferrer">
              {t.act.guide}
            </a>
            {ok ? takeBack('rehearsal') : confirm('rehearsal', t.act.rehearsal)}
          </>
        );
    }
  };

  return (
    <ul className="flex flex-col divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
      {items.map((i) => {
        const { icon: Icon, className } = ICON[i.state];
        return (
          <li
            key={i.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 text-sm"
          >
            <span className="flex min-w-0 flex-1 basis-72 items-start gap-2">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
              <span className="min-w-0">
                <span className="font-medium">{t.items[i.id].title}</span>
                <span className="sr-only">, {t.states[i.state]}</span>
                <span className="block break-words text-slate-600 dark:text-slate-400">
                  <InlineCode text={detail(i)} />
                </span>
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-2">{action(i)}</span>
          </li>
        );
      })}
    </ul>
  );
}
