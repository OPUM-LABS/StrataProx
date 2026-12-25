import { Bell, CircleAlert, CircleCheck, CircleHelp, LoaderCircle, Network, X } from 'lucide-react'; // prettier-ignore
import { useEffect, useRef, type ReactNode } from 'react';
import { isBuilt } from '../../engine/changePicture.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { placeOf } from '../../lib/activityGroups.ts';
import { setDeployMode } from '../../lib/deployMode.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash, type Route } from '../../lib/hashNav.ts';
import { hasService } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import type { ActivityItem } from '../../lib/serviceTypes.ts';
import { hideActivity, showActivity, useActivity } from '../../store/activity.ts';
import { useLoadedReads } from '../../store/loadedReads.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ReadNow } from './ReadNow.tsx';
import { useActivityGroups } from './useActivityGroups.ts';

/** In the top bar of every page: whether something runs, waits for an answer or has ended. */
export function ActivityButton({ making }: { making: boolean }) {
  const t = useT().service.activity;
  const { open, seen } = useActivity();
  const { waiting, running, finished } = useActivityGroups(making);
  const news = finished.filter((i) => i.end! > seen);
  const failed = news.filter((i) => i.state === 'failed').length;
  const going = running.filter((i) => i.kind !== 'dhcp').length;
  const [n, text, tone] =
    waiting.length > 0
      ? [waiting.length, t.waits(waiting.length), 'bg-amber-500 text-slate-950']
      : going > 0
        ? [going, t.runs(going), 'text-slate-700 dark:text-slate-200']
        : failed > 0
          ? [failed, t.failed(failed), 'bg-red-600 text-white']
          : news.length > 0
            ? [news.length, t.ended(news.length), 'text-emerald-700 dark:text-emerald-300']
            : [0, '', ''];
  if (!hasService) return null;
  return (
    <>
      <Button
        id="activity-button"
        variant="ghost"
        icon={going > 0 && waiting.length === 0 ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Bell className="h-4 w-4" />} // prettier-ignore
        aria-expanded={open}
        aria-controls="activity"
        title={t.title}
        onClick={() => showActivity(!open)}
      >
        <span className="sr-only">{t.title}</span>
        {text && (
          <span className={`rounded-sm px-1.5 text-xs font-medium whitespace-nowrap ${tone}`}>
            <span className="max-[1400px]:sr-only">{text}</span>
            <span aria-hidden className="min-[1400px]:hidden">
              {n}
            </span>
          </span>
        )}
      </Button>
      <span role="status" className="sr-only">
        {waiting.length > 0 ? t.waits(waiting.length) : failed > 0 ? t.failed(failed) : ''}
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
  const { waiting, running, finished, others } = useActivityGroups(making);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  // Whoever goes on with the page is done with it; the button closes it by itself.
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const at = e.target as Element | null;
      if (!at?.closest('#activity, #activity-button')) showActivity(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  const close = () => {
    showActivity(false);
    document.getElementById('activity-button')?.focus();
  };
  const empty = waiting.length + running.length + finished.length === 0;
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
  const built = useProject((s) => s.config.meta.running === true || isBuilt(s.config, s.servers, s.checklistState)); // prettier-ignore
  // Read for the design, and nobody has decided on it yet: it waits there.
  const undecided = useLoadedReads(useLibraryIndex().activeId).some((l) => !l.applied);
  const runs = built && !undecided;
  const place = foreign ? null : placeOf(i, runs);
  const title =
    i.kind === 'deploy'
      ? t.script(i.name, t.steps[i.step ?? 'check'], i.apply === true)
      : i.kind === 'round' && i.does && i.state !== 'failed'
        ? i.state === 'done'
          ? `${i.name}: ${run.ok[i.does]}`
          : run.doing[i.does](i.name)
        : i.kind === 'guest' && i.phase === 'preview'
          ? t.what.preview[i.state === 'failed' ? 'failed' : 'running'](i.name)
          : t.what[i.kind][i.state === 'waiting' ? 'running' : i.state](i.name);
  const at = new Date(i.end ?? i.since);
  const today = at.toDateString() === new Date().toDateString();
  const time = at.toLocaleString(dates, today ? { timeStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' }); // prettier-ignore
  const asked = i.question && (i.question.kind === 'text' || i.question.kind === 'confirm' ? i.question.text : t.asks[i.question.kind]); // prettier-ignore
  const open = () => {
    if (!place) return;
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
        <p className="text-sm font-medium break-words">{title}</p>
        {asked && <p className="text-sm break-words">{asked}</p>}
        {i.detail && i.state === 'failed' && (
          <p className="line-clamp-3 font-mono text-xs break-words text-slate-600 dark:text-slate-400">
            {i.detail}
          </p>
        )}
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {[foreign && i.projectName, i.end ? time : t.since(time)].filter(Boolean).join(' · ')}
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
      {place && (
        <Button
          variant={i.state === 'waiting' ? 'primary' : 'secondary'}
          className="shrink-0"
          onClick={open}
        >
          {i.state === 'waiting' ? t.answer : t.show}
        </Button>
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
