// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { repairEdited } from '../../lib/pausedChange.ts';
import { useAttention } from '../operation/useOperation.ts';
import { useEditAnswers, usePendingEdits, useNameOfEdits } from '../change/usePendingEdits.ts';
import {
  Activity,
  ArrowLeft,
  Boxes,
  FileText,
  GitCompareArrows,
  House,
  ListChecks,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useT } from '../../i18n/index.ts';
import type { Route } from '../../lib/hashNav.ts';
import { APP_NAME } from '../../lib/appInfo.ts';
import { goesOn, useScrollCurrentIntoView } from '../../lib/useScrollCurrentIntoView.ts';
import type { LibraryResult } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { openPage } from '../../lib/hashNav.ts';
import { Button } from '../ui/Button.tsx';
import { Logo } from '../ui/Logo.tsx';
import { SearchButton } from '../search/SearchButton.tsx';
import { useSearchActions } from '../search/useSearchActions.ts';
import type { TopTab } from '../../lib/places.ts';
import { ActivityButton } from './ActivityPanel.tsx';
import { SignedIn } from './SignedIn.tsx';
import { AppMenu } from './AppMenu.tsx';
import { ProjectMenu } from './ProjectMenu.tsx';
import { isHandedOver } from '../../lib/inUse.ts';
import { waitingChanges } from '../../lib/pausedChange.ts';
import { ProjectName } from './ProjectName.tsx';

interface TopBarProps {
  /** The tab the page is under. */
  tab: TopTab | null;
  /** There is a cluster to operate and to change. */
  built: boolean;
  view: Route['view'];
  /**
   * The page makes a new project, which is not there yet: nothing of the open one is shown, as
   * it would look like the project in the making.
   */
  making: boolean;
  /** The page is about this customer, and the open project is another one's: '' = it is not so. */
  foreign: string;
  /** Back to the open project, from a page that makes a new one; null = nobody has one yet. */
  onOpenProject: (() => void) | null;
  /** To the first page of the open project. */
  onShowProject: () => void;
  onViewChange: (view: 'home' | 'wizard' | 'output' | 'docs' | 'guests' | 'operation') => void;
  onOpenSamples: () => void;
  onLibraryResult: (result: LibraryResult) => void;
  onCreate: () => void;
  /** The import page: a saved project or a running cluster. */
  onImport: () => void;
  onPlanChange: () => void;
  /** Password, authenticator and sign-ins. */
  onAccess: () => void;
}

export function TopBar({
  tab: shown,
  built,
  view,
  making,
  foreign,
  onOpenProject,
  onShowProject,
  onViewChange,
  onOpenSamples,
  onLibraryResult,
  onCreate,
  onImport,
  onPlanChange,
  onAccess,
}: TopBarProps) {
  const name = useProject((s) => s.config.meta.name);
  const changeName = useProject((s) => s.change?.name ?? null);
  const repairs = useProject((s) => s.change?.repair !== undefined);
  /** Something was put into the repair: then the design is not as the cluster was. */
  const edited = useProject((s) => repairEdited(s.change, s.config));
  const openChange = useProject((s) => s.change);
  const waitsToo = waitingChanges(openChange).map((w) => w.change.name);
  const running = useProject(isHandedOver);
  const preparing = useProject((s) => s.preparing !== undefined);
  const runningChange = useProject((s) => s.preparing?.main.change?.name ?? null);
  const attention = useAttention();
  const mayEdit = useMayEdit();
  const waiting = attention.due + attention.problems;
  const pending = usePendingEdits();
  useNameOfEdits(mayEdit);
  const edits = useEditAnswers();
  const header = useRef<HTMLElement>(null);
  const tabs = useScrollCurrentIntoView<HTMLUListElement>(shown);
  // The header's height (it grows with the change strip and when it wraps), for what sticks
  // below it and for anchors scrolled into view. On phones it wraps to several rows and
  // scrolls away, so the section headers stick to the top of the window.
  useEffect(() => {
    const el = header.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => {
      const sticks = getComputedStyle(el).position === 'sticky';
      root.style.setProperty('--header-h', `${sticks ? el.offsetHeight : 0}px`);
    };
    set();
    const observer = new ResizeObserver(set);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const t = useT();

  const actions = useSearchActions({
    onCreate,
    onLibraryResult,
    onOpenSamples,
    onImport,
    onShowProject,
  });

  /** So many tabs that beside the customer and the bell only their names fit in one row. */
  const every = !preparing && built && mayEdit;
  const tab = (
    v: 'home' | 'operation' | 'wizard' | 'output' | 'docs' | 'guests' | 'change',
    label: string,
    Icon: typeof Wand2,
  ) => (
    <li key={v} className="shrink-0">
      <button
        type="button"
        onClick={() => (v === 'change' ? onPlanChange() : onViewChange(v))}
        aria-current={shown === v ? 'page' : undefined}
        className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm whitespace-nowrap max-sm:px-2 transition-colors ${
          shown === v
            ? 'bg-white font-medium text-slate-900 dark:bg-slate-800 dark:text-white'
            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
        }`}
      >
        <Icon className={`h-3.5 w-3.5 ${every ? 'lg:max-2xl:hidden' : ''}`} aria-hidden />
        {label}
        {v === 'operation' && waiting > 0 && (
          <>
            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
            <span className="sr-only">({t.output.operation.waiting(waiting)})</span>
          </>
        )}
        {v === 'change' && changeName && (
          <>
            <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
            <span className="sr-only">({t.projects.change.tabOpen})</span>
          </>
        )}
      </button>
    </li>
  );

  return (
    <header
      ref={header}
      className="relative z-20 border-b sm:sticky sm:top-0 border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900 print:hidden"
    >
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 max-sm:gap-x-2 max-sm:py-2 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-base font-semibold tracking-tight max-sm:sr-only">{APP_NAME}</span>
        </div>

        <div className="flex min-w-48 flex-1 items-center gap-2 max-lg:min-w-0">
          <ProjectMenu
            onResult={onLibraryResult}
            onCreate={onCreate}
            making={making}
            onOpened={onShowProject}
          />
          {making ? (
            <p className="min-w-0 text-sm">
              <span className="font-medium">{t.projects.start.title}</span>
              <span className="text-slate-600 max-sm:sr-only dark:text-slate-400">
                {' · '}
                {t.projects.start.notYet}
              </span>
            </p>
          ) : foreign ? (
            <p className="min-w-0 truncate font-semibold">{foreign}</p>
          ) : (
            <ProjectName />
          )}
        </div>

        {making || foreign ? (
          onOpenProject && (
            <Button
              variant="ghost"
              className="max-w-full min-w-0 max-sm:order-last"
              icon={<ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />}
              onClick={onOpenProject}
            >
              <span className="truncate">{t.projects.start.backTo(name)}</span>
            </Button>
          )
        ) : (
          <>
            {/* In a row of its own where there is no room beside the name; on a phone in as many as it takes, as nobody looks for what is outside the screen. */}
            <ul
              ref={tabs}
              className={`flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 max-lg:order-last max-lg:w-full max-lg:overflow-x-auto max-sm:flex-wrap max-sm:overflow-visible lg:flex-wrap dark:border-slate-800 dark:bg-slate-950 ${goesOn}`}
            >
              {!preparing && tab('home', t.home.title, House)}
              {tab('wizard', t.app.topBar.wizard, Wand2)}
              {!preparing && tab('guests', t.guests.title, Boxes)}
              {/* Nobody carries out the plan of a cluster that is there: it is under Operation then. */}
              {!running && !preparing && tab('output', t.app.topBar.deploymentPlan, ListChecks)}
              {/* Without a cluster there is nothing on them yet. */}
              {(built || shown === 'operation') &&
                !preparing &&
                tab('operation', t.output.operation.title, Activity)}
              {/* Planning one is a change of the project. */}
              {mayEdit &&
                (built || changeName || shown === 'change') &&
                tab('change', t.app.topBar.change, GitCompareArrows)}
              {!preparing && tab('docs', t.app.topBar.documentation, FileText)}
            </ul>

            <SearchButton actions={actions} />
          </>
        )}
        {/* At the right edge also where the bar wraps, so that the menu has room. */}
        <div className="ml-auto flex items-center gap-0.5">
          <ActivityButton making={making} />
          <SignedIn onAccess={onAccess} />
          <AppMenu onAccess={onAccess} onSettings={view === 'access'} />
        </div>
      </div>
      {pending && !making && view !== 'change' && (
        // An edit of a running cluster: asked at once, before more edits hide what it was.
        <div className="border-t border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-sm sm:px-6">
            <GitCompareArrows className="h-4 w-4 shrink-0" aria-hidden />
            <strong className="font-semibold">{t.projects.change.edits}</strong>
            {(
              [
                [t.projects.change.editsPlan, edits.plan],
                [t.projects.change.editsAccept, edits.accept],
                [t.projects.change.editsUndo, edits.undo],
              ] as const
            ).map(([label, run]) => (
              <button
                key={label}
                type="button"
                onClick={run}
                className="cursor-pointer font-medium underline underline-offset-2"
              >
                {label}
              </button>
            ))}
          </p>
        </div>
      )}
      {preparing && !making && (
        <PreparingBar
          name={changeName ?? ''}
          running={runningChange}
          onShow={view !== 'change' ? onPlanChange : null}
        />
      )}
      {changeName && !preparing && !making && (
        // Stays in view on every page while a change is open: what the wizard edits now.
        <div className="border-t border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-sm sm:px-6">
            <GitCompareArrows className="h-4 w-4 shrink-0" aria-hidden />
            <strong className="font-semibold">{t.projects.change.banner(changeName)}</strong>
            <span>
              {repairs && edited
                ? t.projects.change.bannerRepairEdited
                : waitsToo.length > 0
                  ? t.projects.change.paused.bar(waitsToo)
                  : repairs
                    ? t.projects.change.bannerRepair
                    : t.projects.change.bannerText}
            </span>
            {view !== 'change' && (
              <button
                type="button"
                onClick={onPlanChange}
                className="font-medium underline underline-offset-2"
              >
                {t.projects.change.open}
              </button>
            )}
          </p>
        </div>
      )}
    </header>
  );
}

/** Every page shows a prepared change now, not the cluster: said in another colour than an open one. */
function PreparingBar({
  name,
  running,
  onShow,
}: {
  name: string;
  /** The change that runs meanwhile. */
  running: string | null;
  onShow: (() => void) | null;
}) {
  const t = useT().projects.change.prepared;
  const leave = useProject((s) => s.leavePrepared);
  const link = 'cursor-pointer font-medium underline underline-offset-2';
  return (
    <div className="border-t border-blue-300 bg-blue-100 text-blue-950 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-100">
      <p className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-sm sm:px-6">
        <GitCompareArrows className="h-4 w-4 shrink-0" aria-hidden />
        <strong className="font-semibold">{t.bar(name)}</strong>
        <span>{running ? t.barWhile(running) : t.barText}</span>
        {onShow && (
          <button type="button" onClick={onShow} className={link}>
            {t.barShow}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            leave();
            openPage({ view: 'change' });
          }}
          className={link}
        >
          {t.back}
        </button>
      </p>
    </div>
  );
}
