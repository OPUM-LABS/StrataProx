import { useAttention } from '../operation/useOperation.ts';
import { useEditAnswers, usePendingEdits } from '../change/usePendingEdits.ts';
import {
  Activity,
  ArrowLeft,
  Boxes,
  FileText,
  GitCompareArrows,
  ListChecks,
  Settings,
  LogOut,
  Moon,
  Sun,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  LOCALES,
  LOCALE_LABEL,
  MESSAGES,
  setLocale,
  useLocale,
  useT,
  type Locale,
  type Messages,
} from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { APP_NAME } from '../../lib/appInfo.ts';
import { downloadText } from '../../lib/download.ts';
import { zodParser } from '../../lib/parsers.ts';
import { canDeploy, hasService, signOut } from '../../lib/service.ts';
import { useTheme } from '../../lib/theme.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { MetaSchema } from '../../model/schema.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { SearchButton } from '../search/SearchButton.tsx';
import type { SearchAction } from '../search/SearchDialog.tsx';
import { useGuestActions } from '../guests/useGuestActions.ts';
import { resetOpenProject } from '../projects/resetProject.ts';
import { ProjectMenu } from './ProjectMenu.tsx';

export type View =
  | 'health'
  | 'start'
  | 'projects'
  | 'wizard'
  | 'output'
  | 'docs'
  | 'operation'
  | 'check'
  | 'rebuild'
  | 'updates'
  | 'security'
  | 'restore-test'
  | 'guests'
  | 'compare'
  | 'import'
  | 'open'
  | 'change'
  | 'ups'
  | 'access'
  | 'deploy';

interface TopBarProps {
  view: View;
  /**
   * The page makes a new project, which is not there yet: nothing of the open one is shown, as
   * it would look like the project in the making.
   */
  making: boolean;
  /** Back to the open project, from a page that makes a new one; null = nobody has one yet. */
  onOpenProject: (() => void) | null;
  onViewChange: (view: 'wizard' | 'output' | 'docs' | 'guests' | 'operation') => void;
  onOpenSamples: () => void;
  onLibraryResult: (result: LibraryResult) => void;
  onCreate: () => void;
  onProjects: () => void;
  onHealth: () => void;
  onCompare: () => void;
  /** The import page: a saved project or a running cluster. */
  onImport: () => void;
  onPlanChange: () => void;
  onRebuild: () => void;
  onDeploy: () => void;
  /** Password, authenticator and sign-ins. */
  onAccess: () => void;
}

const parseName = zodParser(MetaSchema.shape.name);

export function TopBar({
  view,
  making,
  onOpenProject,
  onViewChange,
  onOpenSamples,
  onLibraryResult,
  onCreate,
  onProjects,
  onHealth,
  onCompare,
  onImport,
  onPlanChange,
  onRebuild,
  onDeploy,
  onAccess,
}: TopBarProps) {
  const name = useProject((s) => s.config.meta.name);
  const pveVersion = useProject((s) => s.config.meta.pveVersion);
  const changeName = useProject((s) => s.change?.name ?? null);
  const updateMeta = useProject((s) => s.updateMeta);
  const running = useProject((s) => s.config.meta.running === true);
  const attention = useAttention();
  const waiting = attention.due + attention.problems;
  const pending = usePendingEdits();
  const edits = useEditAnswers();
  const header = useRef<HTMLElement>(null);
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
  const [theme, toggleTheme] = useTheme();
  const t = useT();
  const locale = useLocale();

  const handleExport = () => {
    const state = projectStore.getState();
    downloadText(
      projectFileName(state.config.meta.name),
      serializeProject(pickProjectData(state)),
      'application/json',
    );
  };

  const { create } = useGuestActions();
  const projects = useLibraryIndex().projects.length;
  const text = (id: string, title: (m: Messages) => string, words: string) => ({
    id,
    title: title(t),
    words: `${title(MESSAGES[locale === 'de' ? 'en' : 'de'])} ${words}`,
  });
  const actions: SearchAction[] = [
    {
      ...text(
        'create-vm',
        (m) => m.guests.list.createVm,
        'new guest add create neu anlegen erstellen',
      ),
      run: () => create('linux'),
    },
    {
      ...text(
        'create-container',
        (m) => m.guests.list.createContainer,
        'new guest lxc add create neu anlegen erstellen',
      ),
      run: () => create('container'),
    },
    {
      ...text(
        'security',
        (m) => m.security.title,
        'cve vulnerability vulnerabilities holes scanner exploit patch lücken schwachstellen sicherheitslücken updates',
      ),
      run: () => {
        window.location.hash = toHash({ view: 'security' });
      },
    },
    {
      ...text(
        'guest-table',
        (m) => m.guests.table.title,
        'table overview list compare vms containers lxc tabelle übersicht liste sortieren sort csv',
      ),
      run: () => {
        window.location.hash = toHash({ view: 'guests', table: true });
      },
    },
    {
      ...text('change', (m) => m.app.topBar.change, 'plan upgrade extend umbau'),
      run: onPlanChange,
    },
    {
      ...text(
        'restore-test',
        (m) => m.guided.restore.title,
        'backup recovery verify pbs sicherung wiederherstellung prüfen',
      ),
      run: () => (window.location.hash = toHash({ view: 'restore-test' })),
    },
    {
      ...text(
        'updates',
        (m) => m.guided.updates.title,
        'upgrade patch apt security kernel reboot maintenance aktualisieren neustart wartung sicherheit',
      ),
      run: () => (window.location.hash = toHash({ view: 'updates' })),
    },
    {
      ...text(
        'rebuild',
        (m) => m.projects.rebuild.title,
        'disaster attack ransomware fire restore recovery angriff brand katastrophe wiederherstellen ausfall',
      ),
      run: onRebuild,
    },
    {
      ...text('new', (m) => m.projects.create, 'project start'),
      run: onCreate,
    },
    {
      ...text(
        'projects',
        (m) => m.projects.page.title,
        'all list versions deleted alle liste gelöscht',
      ),
      run: onProjects,
    },
    {
      ...text('health', (m) => m.health.title, 'findings warnings score risks warnungen risiken'),
      run: onHealth,
    },
    {
      ...text('duplicate', (m) => m.projects.duplicate, 'copy variant kopie'),
      run: () => onLibraryResult(projectLibrary().duplicate(t.projects.duplicateName(name))),
    },
    ...(projects > 1
      ? [
          {
            ...text('compare', (m) => m.projects.compare, 'difference unterschied'),
            run: onCompare,
          },
        ]
      : []),
    {
      ...text('samples', (m) => m.app.topBar.samplesTitle, 'example template vorlage'),
      run: onOpenSamples,
    },
    {
      ...text(
        'import',
        (m) => m.app.topBar.importTitle,
        'open load file öffnen laden project projekt cluster collector read lesen',
      ),
      run: onImport,
    },
    {
      ...text('export', (m) => m.app.topBar.exportTitle, 'save download file speichern'),
      run: handleExport,
    },
    {
      ...text(
        'theme',
        (m) => (theme === 'dark' ? m.app.topBar.lightTheme : m.app.topBar.darkTheme),
        'colour mode farbe',
      ),
      run: toggleTheme,
    },
    {
      ...text(
        'language',
        (m) => (locale === 'de' ? m.common.search.inEnglish : m.common.search.inGerman),
        'language sprache english deutsch',
      ),
      run: () => setLocale(locale === 'de' ? 'en' : 'de'),
    },
    {
      ...text('reset', (m) => m.app.topBar.reset, 'delete empty leeren'),
      run: () => void resetOpenProject(),
    },
    ...(canDeploy
      ? [
          {
            ...text('deploy', (m) => m.service.deploy.title, 'ssh setup server einrichten'),
            run: onDeploy,
          },
        ]
      : []),
    ...(hasService
      ? [
          {
            ...text(
              'access',
              (m) => m.service.access.title,
              'access zugang people personen users benutzer certificate zertifikat password passwort authenticator phone telefon 2fa totp recovery codes wiederherstellungscodes sessions sitzungen sign-ins anmeldungen login',
            ),
            run: onAccess,
          },
          {
            ...text('sign-out', (m) => m.service.signOut, 'logout leave login'),
            run: () => void signOut(),
          },
        ]
      : []),
  ];

  // Its deployment plan belongs to the Operation page.
  const shown =
    view === 'check' ||
    view === 'rebuild' ||
    view === 'updates' ||
    view === 'security' ||
    view === 'restore-test' ||
    (running && view === 'output')
      ? 'operation'
      : view;
  const tab = (
    v: 'operation' | 'wizard' | 'output' | 'docs' | 'guests' | 'change',
    label: string,
    Icon: typeof Wand2,
  ) => (
    <button
      type="button"
      onClick={() => (v === 'change' ? onPlanChange() : onViewChange(v))}
      aria-pressed={shown === v}
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors ${
        shown === v
          ? 'bg-white font-medium text-slate-900 dark:bg-slate-800 dark:text-white'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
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
  );

  return (
    <header
      ref={header}
      className="relative z-20 border-b sm:sticky sm:top-0 border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 print:hidden"
    >
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <img src="./favicon.svg" alt="" className="h-7 w-7" />
          <span className="text-base font-semibold tracking-tight">{APP_NAME}</span>
        </div>

        <div className="flex min-w-72 flex-1 items-center gap-2">
          <ProjectMenu
            onResult={onLibraryResult}
            onCreate={onCreate}
            making={making}
            onOpened={onOpenProject}
          />
          {making ? (
            <p className="min-w-0 text-sm">
              <span className="font-medium">{t.projects.start.title}</span>
              <span className="text-slate-600 dark:text-slate-400">
                {' · '}
                {t.projects.start.notYet}
              </span>
            </p>
          ) : (
            <>
              <ValidatedInput
                value={name}
                parse={parseName}
                onCommit={(n) => updateMeta({ name: n })}
                ariaLabel={t.app.topBar.projectName}
                className="w-full max-w-xs min-w-0"
              />
              <Segmented
                label={t.app.topBar.pveVersion}
                hideLabel
                size="sm"
                mono
                value={String(pveVersion) as '9' | '8'}
                options={[
                  { value: '9', label: 'PVE 9' },
                  { value: '8', label: 'PVE 8' },
                ]}
                onChange={(v) => updateMeta({ pveVersion: Number(v) as 8 | 9 })}
              />
            </>
          )}
        </div>

        {making ? (
          onOpenProject && (
            <Button
              variant="ghost"
              className="max-w-full min-w-0"
              icon={<ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />}
              onClick={onOpenProject}
            >
              <span className="truncate">{t.projects.start.backTo(name)}</span>
            </Button>
          )
        ) : (
          <>
            <div className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
              {tab('wizard', t.app.topBar.wizard, Wand2)}
              {tab('guests', t.guests.title, Boxes)}
              {/* Nobody carries out the plan of a cluster that is there: it is under Operation then. */}
              {!running && tab('output', t.app.topBar.deploymentPlan, ListChecks)}
              {tab('operation', t.output.operation.title, Activity)}
              {tab('change', t.app.topBar.change, GitCompareArrows)}
              {tab('docs', t.app.topBar.documentation, FileText)}
            </div>

            <SearchButton actions={actions} />
          </>
        )}
        <div className="flex items-center gap-0.5">
          <div className="mx-1">
            <Segmented
              label={t.common.language}
              hideLabel
              size="sm"
              value={locale}
              options={LOCALES.map((l) => ({
                value: l,
                label: l.toUpperCase(),
                ariaLabel: LOCALE_LABEL[l],
                lang: l,
              }))}
              onChange={(l: Locale) => setLocale(l)}
            />
          </div>
          <Button
            variant="ghost"
            icon={theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            onClick={toggleTheme}
            title={theme === 'dark' ? t.app.topBar.lightTheme : t.app.topBar.darkTheme}
            aria-label={t.app.topBar.toggleTheme}
          />
          {hasService && (
            <>
              <Button
                variant="ghost"
                icon={<Settings className="h-4 w-4" />}
                onClick={onAccess}
                aria-current={view === 'access' ? 'page' : undefined}
                title={t.service.access.title}
                aria-label={t.service.access.title}
              />
              <Button
                variant="ghost"
                icon={<LogOut className="h-4 w-4" />}
                onClick={() => void signOut()}
                title={t.service.signOut}
                aria-label={t.service.signOut}
              />
            </>
          )}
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
      {changeName && !making && (
        // Stays in view on every page while a change is open: what the wizard edits now.
        <div className="border-t border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-sm sm:px-6">
            <GitCompareArrows className="h-4 w-4 shrink-0" aria-hidden />
            <strong className="font-semibold">{t.projects.change.banner(changeName)}</strong>
            <span>{t.projects.change.bannerText}</span>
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
