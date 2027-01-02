// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Bell, BellRing, Check, CheckCheck, CircleAlert, CircleCheck, CircleHelp, CircleSlash, LoaderCircle, Network, TriangleAlert, X } from 'lucide-react'; // prettier-ignore
import { useEffect, useRef, type ReactNode } from 'react';
import { isBuilt } from '../../engine/changePicture.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { areaOf, placeOf } from '../../lib/activityGroups.ts';
import { isNew, type Notice } from '../../lib/notices.ts';
import { goToPart } from '../../lib/places.ts';
import { setDeployMode } from '../../lib/deployMode.ts';
import { goToElement } from '../../lib/focusField.ts';
import { openPage, toHash, type Route } from '../../lib/hashNav.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import type { ActivityItem } from '../../lib/serviceTypes.ts';
import { hideActivity, markAllRead, markRead, showActivity, useActivity } from '../../store/activity.ts'; // prettier-ignore
import { useLoadedReads } from '../../store/loadedReads.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { StopRead } from '../service/StopRead.tsx';
import { ReadNow } from './ReadNow.tsx';
import { useNews } from './useNews.ts';

/** In the top bar of every page: whether something runs, waits for an answer or has ended. */
export function ActivityButton({ making }: { making: boolean }) {
  const t = useT().service.activity;
  const { open } = useActivity();
  const { running, news } = useNews(making);
  if (!hasService) return null;
  const major = news.major.length;
  const minor = news.minor.length;
  const going = running.filter((i) => i.kind !== 'dhcp').length;
  const says = [
    ...(major > 0 ? [t.needs(major)] : []),
    ...(going > 0 ? [t.runs(going)] : []),
    ...(minor > 0 ? [t.news(minor)] : []),
  ].join(', ');
  // What needs somebody goes before what runs: that comes to its end alone.
  const [n, text] = major > 0 ? [major, t.needs(major)] : going > 0 ? [going, t.runs(going)] : [0, '']; // prettier-ignore
  return (
    <>
      <Button
        id="activity-button"
        variant="ghost"
        className={major > 0 ? 'bg-amber-500! text-slate-950! hover:bg-amber-400!' : ''}
        icon={
          <span className="relative">
            {major > 0 ? (
              // Another one arrives: it is a new bell, so it rings again.
              <BellRing key={news.major.join()} className="bell-ring h-4 w-4" />
            ) : going > 0 ? (
              <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
            {minor > 0 && (
              <span
                className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ${major > 0 ? 'bg-emerald-700 ring-amber-500' : 'bg-accent-500 ring-white dark:ring-slate-950'}`}
              />
            )}
          </span>
        }
        aria-expanded={open}
        aria-controls="activity"
        title={[t.title, says].filter(Boolean).join(': ')}
        onClick={() => showActivity(!open)}
      >
        <span className="sr-only">{[t.title, says].filter(Boolean).join(': ')}</span>
        {text && (
          <span aria-hidden className="text-xs font-semibold whitespace-nowrap">
            <span className="max-[1600px]:hidden">{text}</span>
            <span className="min-[1600px]:hidden">{n}</span>
          </span>
        )}
        {/* The end of what somebody started a moment ago. */}
        {minor > 0 && going === 0 && (
          <span aria-hidden className="flex items-center gap-0.5 text-xs font-semibold">
            <Check className="h-3.5 w-3.5" />
            {minor}
          </span>
        )}
      </Button>
      <span role="status" className="sr-only">
        {says}
      </span>
    </>
  );
}

/** Lies over the right side of any page; the page can be used all the same. */
export function ActivityPanel({ making, view }: { making: boolean; view: Route['view'] }) {
  const { open } = useActivity();
  return open && hasService ? <Panel making={making} view={view} /> : null;
}

function Panel({ making, view }: { making: boolean; view: Route['view'] }) {
  const canEdit = useMayEdit();
  const t = useT().service.activity;
  const { waiting, running, finished, others, notices, news } = useNews(making);
  const questions = new Set(waiting.map((i) => i.id));
  // A question can only be answered.
  const unread = [...news.major, ...news.minor].filter((id) => !questions.has(id));
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  // Whoever goes on with the page is done with it; the button closes it by itself.
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const at = e.target as Element | null;
      if (!at?.closest('#activity, #activity-button')) showActivity(false);
    };
    // Also when the focus is elsewhere, but not while a window over it is open.
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) showActivity(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  const close = () => {
    showActivity(false);
    document.getElementById('activity-button')?.focus();
  };
  const empty = notices.length + waiting.length + running.length + finished.length === 0;
  return (
    <section
      id="activity"
      aria-labelledby="activity-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
      className="fixed top-[var(--header-h,4rem)] right-0 bottom-0 z-30 flex w-96 max-w-full flex-col overflow-y-auto border-l border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 print:hidden"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="activity-title"
          ref={head}
          tabIndex={-1}
          className="text-base font-semibold outline-none"
        >
          {t.title}
        </h2>
        <Button
          variant="ghost"
          icon={<X className="h-4 w-4" />}
          aria-label={t.close}
          title={t.close}
          onClick={close}
        />
      </div>
      {unread.length > 0 && (
        <div className="mt-1">
          <Button
            className="px-2! py-1! text-xs"
            icon={<CheckCheck className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => {
              markAllRead(unread);
              head.current?.focus({ preventScroll: true });
            }}
          >
            {t.markAll}
          </Button>
        </div>
      )}
      <Notices notices={notices} unread={new Set(unread)} />
      {!making && canEdit && <ReadNow view={view} />}
      {empty && (
        <div className="mt-4 text-sm">
          <p>{t.none}</p>
          <p className="mt-1 text-slate-600 dark:text-slate-400">{t.noneText}</p>
        </div>
      )}
      <Group title={t.groups.waiting} items={waiting} />
      <Group title={t.groups.running} items={running} />
      <Group
        title={t.groups.finished}
        items={finished}
        onHide={(ids) => {
          hideActivity(ids);
          // The button that was pressed is gone.
          head.current?.focus({ preventScroll: true });
        }}
      />
      <Group title={t.groups.others} items={others} foreign />
    </section>
  );
}

/** What somebody has to put right; it stays until then, read or not. */
function Notices({ notices, unread }: { notices: readonly Notice[]; unread: ReadonlySet<string> }) {
  const T = useT();
  const t = T.service.activity;
  const n = t.notices;
  const dates = useDateLocale();
  if (notices.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
        {t.groups.notices}
      </h3>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {notices.map((x) => {
          const fresh = unread.has(x.id);
          const own = T.selfBackup;
          const title =
            x.kind === 'backup'
              ? own.notice
              : x.kind === 'today'
                ? n.today(x.name.split('\n').length)
                : x.kind === 'version'
                  ? n.version
                  : n[x.kind](x.kind === 'unsent' ? x.name || n.email : x.name);
          const text =
            x.kind === 'backup'
              ? own.problems[x.problem!]
              : x.kind === 'today'
                ? x.name.split('\n').slice(0, 3).join(' · ')
                : x.kind === 'version'
                  ? x.name
                  : x.kind === 'update'
                    ? T.service.reading.scriptState.updateText
                    : x.kind === 'outdated'
                      ? n.outdatedText
                      : x.kind === 'unread'
                        ? T.service.reading.kinds[x.error!]
                        : n.unsentText;
          const go = () => {
            markRead([x.id]);
            showActivity(false);
            if (x.kind === 'backup') openPage({ view: 'backups' });
            else if (x.kind === 'today') goToPart('op-today');
            else if (x.kind === 'version')
              goToElement(toHash({ view: 'access' }), ['[data-section="access-version"]']);
            else if (x.kind !== 'unsent')
              goToPart(x.device ? 'connected-devices' : 'connected-servers');
            else {
              const at = x.id === 'n:unsent:mail' ? 'op-mail' : 'op-channels';
              goToElement(toHash({ view: 'access' }), [`[data-section="${at}"]`]);
            }
          };
          return (
            <li key={x.id} className="flex items-start gap-2.5 py-2.5">
              <TriangleAlert
                className={`mt-0.5 h-4 w-4 shrink-0 ${fresh ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className={`text-sm break-words ${fresh ? 'font-semibold' : ''}`}>
                  {title}
                  {fresh && <NewMark />}
                </p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{text}</p>
                {x.at && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {new Date(x.at).toLocaleString(dates, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant={fresh ? 'primary' : 'secondary'} onClick={go}>
                    {x.kind === 'backup'
                      ? own.toBackup
                      : x.kind === 'today'
                        ? n.toToday
                        : x.kind === 'unsent'
                          ? n.toSettings
                          : T.service.reads.toConnection}
                  </Button>
                  {fresh && (
                    <Button variant="ghost" onClick={() => markRead([x.id])}>
                      {t.markRead}
                      <span className="sr-only">: {title}</span>
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NewMark() {
  const t = useT().service.activity;
  return (
    <>
      <span
        aria-hidden
        className="ml-2 inline-block h-2 w-2 rounded-full bg-accent-500 align-middle"
      />
      <span className="sr-only"> ({t.isNew})</span>
    </>
  );
}

function Group({
  title,
  items,
  foreign = false,
  onHide,
}: {
  title: string;
  items: ActivityItem[];
  /** Of another project: its pages are not those of the open one. */
  foreign?: boolean;
  /** Puts away what is over. */
  onHide?: (ids: string[]) => void;
}) {
  const t = useT().service.activity;
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">{title}</h3>
        {onHide && (
          <Button
            variant="ghost"
            className="px-2! py-1! text-xs"
            onClick={() => onHide(items.map((i) => i.id))}
          >
            {t.clear}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {items.map((i) => (
          <Item key={i.id} item={i} foreign={foreign} onHide={onHide && (() => onHide([i.id]))} />
        ))}
      </ul>
    </div>
  );
}

const ICONS: Record<ActivityItem['state'], ReactNode> = {
  waiting: <CircleHelp className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden />,
  running: <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />,
  done: <CircleCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />,
  stopped: <CircleSlash className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden />,
  failed: <CircleAlert className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden />,
};

function Item({
  item: i,
  foreign,
  onHide,
}: {
  item: ActivityItem;
  foreign: boolean;
  onHide: (() => void) | undefined;
}) {
  const T = useT();
  const t = T.service.activity;
  const { run } = T.guided;
  const dates = useDateLocale();
  const marks = useActivity();
  const canEdit = useMayEdit();
  // Whoever stopped it knows.
  const fresh = !foreign && i.state !== 'stopped' && isNew(i, marks);
  const built = useProject((s) => s.config.meta.running === true || isBuilt(s.config, s.servers, s.checklistState, s.deployed)); // prettier-ignore
  // Read for the design, and nobody has decided on it yet: it waits there.
  const undecided = useLoadedReads(useLibraryIndex().activeId).some((l) => !l.applied);
  const runs = built && !undecided;
  const place = foreign ? null : placeOf(i, runs);
  /** The guest it is about, and its server. */
  const who = i.guest ? `${i.about ? `${i.about} (${i.guest})` : i.guest}, ${i.name}` : i.name;
  const title =
    i.question?.kind === 'password'
      ? t.connect(i.name)
      : i.question?.kind === 'iso'
        ? t.isoAgain(i.name)
        : i.question?.kind === 'disk'
          ? t.fromDisk(i.name)
          : i.kind === 'deploy'
            ? t.script(i.name, t.steps[i.step ?? 'check'], i.apply === true)
            : i.kind === 'round' && i.does
              ? i.state === 'failed'
                ? run.notDone(who, run.do[i.does](i.name))
                : i.state === 'done' || i.state === 'stopped'
                  ? `${who}: ${run.ok[i.does]}`
                  : i.guest
                    ? `${who}: ${run.doing[i.does](i.name)}`
                    : run.doing[i.does](i.name)
              : i.kind === 'guest' && i.phase === 'preview'
                ? t.what.preview[i.state === 'failed' ? 'failed' : 'running'](i.name)
                : i.state === 'stopped'
                  ? t.what[i.kind === 'readOnce' ? 'readOnce' : 'read'].stopped(i.name)
                  : t.what[i.kind][i.state === 'waiting' ? 'running' : i.state](i.name);
  const stoppable =
    i.state === 'running' &&
    (i.kind === 'readOnce' ? isAdmin : i.kind === 'read' && (isAdmin || (canEdit && !foreign)));
  const at = new Date(i.end ?? i.since);
  const today = at.toDateString() === new Date().toDateString();
  const time = at.toLocaleString(dates, today ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }); // prettier-ignore
  const asked = i.question && (i.question.kind === 'text' || i.question.kind === 'confirm' ? i.question.text : t.asks[i.question.kind]); // prettier-ignore
  const open = () => {
    if (!place) return;
    if (i.end) markRead([i.id]);
    if (place.route.view === 'output') setDeployMode('app');
    goToElement(toHash(place.route), place.at ? [place.at] : []);
    // It would lie over what it leads to.
    showActivity(false);
  };
  return (
    <li className="flex items-start gap-2.5 py-2.5">
      <span className="mt-0.5 shrink-0">
        {i.kind === 'dhcp' ? <Network className="h-4 w-4" aria-hidden /> : ICONS[i.state]}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm break-words ${fresh ? 'font-semibold' : i.end ? '' : 'font-medium'}`}
        >
          {title}
          {fresh && <NewMark />}
        </p>
        {asked && <p className="text-sm break-words">{asked}</p>}
        {i.state === 'failed' && i.result && (
          <p className="text-sm break-words">{T.service.deploy.results[i.result]}</p>
        )}
        {i.detail && i.state === 'failed' && (
          <p
            className={`line-clamp-3 ${i.kind === 'round' ? '' : 'font-mono'} text-xs break-words text-slate-600 dark:text-slate-400`}
          >
            {i.kind === 'round' && Object.hasOwn(run.short, i.detail)
              ? run.short[i.detail as keyof typeof run.short]
              : i.detail}
          </p>
        )}
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {[t.from[areaOf(i)], i.projectName, i.end ? time : t.since(time)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {i.progress !== undefined && (
          <div
            role="progressbar"
            aria-label={title}
            aria-valuenow={Math.round(i.progress * 100)}
            className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-slate-200 dark:bg-slate-700"
          >
            <div className="h-full bg-accent-500" style={{ width: `${i.progress * 100}%` }} />
          </div>
        )}
      </div>
      {stoppable && <StopRead name={i.name} server={i.server} className="shrink-0" />}
      {place && (
        <Button
          variant={i.state === 'waiting' ? 'primary' : 'secondary'}
          className="shrink-0"
          onClick={open}
        >
          {i.state === 'waiting' && i.question?.kind !== 'iso' && i.question?.kind !== 'disk'
            ? t.answer
            : t.show}
        </Button>
      )}
      {fresh && i.state === 'failed' && (
        <Button
          variant="ghost"
          className="shrink-0 px-1.5!"
          icon={<Check className="h-4 w-4" aria-hidden />}
          aria-label={t.markOne(title)}
          title={t.markOne(title)}
          onClick={() => markRead([i.id])}
        />
      )}
      {onHide && (
        <Button
          variant="ghost"
          className="shrink-0 px-1.5!"
          icon={<X className="h-4 w-4" aria-hidden />}
          aria-label={t.hide(title)}
          title={t.hide(title)}
          onClick={onHide}
        />
      )}
    </li>
  );
}
