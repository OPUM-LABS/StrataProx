import {
  Download,
  FileText,
  LayoutTemplate,
  Moon,
  RotateCcw,
  Sun,
  Upload,
  Wand2,
} from 'lucide-react';
import { useRef } from 'react';
import {
  LOCALES,
  LOCALE_LABEL,
  setLocale,
  useLocale,
  useT,
  type Locale,
} from '../../i18n/index.ts';
import { APP_NAME } from '../../lib/appInfo.ts';
import { downloadText } from '../../lib/download.ts';
import { zodParser } from '../../lib/parsers.ts';
import { useTheme } from '../../lib/theme.ts';
import { parseProjectFile, projectFileName, serializeProject } from '../../model/projectFile.ts';
import { MetaSchema } from '../../model/schema.ts';
import { projectLibrary, type LibraryResult } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { ProjectMenu } from './ProjectMenu.tsx';

export type ImportOutcome = { ok: true; name: string } | { ok: false; errors: string[] };
export type View = 'wizard' | 'output' | 'compare' | 'open' | 'change';

interface TopBarProps {
  view: View;
  onViewChange: (view: 'wizard' | 'output') => void;
  onImport: (outcome: ImportOutcome) => void;
  onOpenSamples: () => void;
  onLibraryResult: (result: LibraryResult) => void;
  onCompare: () => void;
  onPlanChange: () => void;
}

const parseName = zodParser(MetaSchema.shape.name);

export function TopBar({
  view,
  onViewChange,
  onImport,
  onOpenSamples,
  onLibraryResult,
  onCompare,
  onPlanChange,
}: TopBarProps) {
  const name = useProject((s) => s.config.meta.name);
  const pveVersion = useProject((s) => s.config.meta.pveVersion);
  const updateMeta = useProject((s) => s.updateMeta);
  const fileInput = useRef<HTMLInputElement>(null);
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

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const result = parseProjectFile(await file.text());
    if (!result.ok) {
      onImport({ ok: false, errors: result.errors });
      return;
    }
    // An import becomes a project of its own; the open one stays in the list.
    const added = projectLibrary().add(result.project);
    if (!added.ok) {
      onLibraryResult(added);
      return;
    }
    onImport({ ok: true, name: result.project.config.meta.name });
  };

  const handleReset = () => {
    if (window.confirm(t.app.topBar.resetConfirm)) {
      projectStore.getState().resetProject();
    }
  };

  const tab = (v: 'wizard' | 'output', label: string, Icon: typeof Wand2) => (
    <button
      type="button"
      onClick={() => onViewChange(v)}
      aria-pressed={view === v}
      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors ${
        view === v
          ? 'bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </button>
  );

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 print:hidden">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <img src="./favicon.svg" alt="" className="h-7 w-7" />
          <span className="text-base font-semibold tracking-tight">{APP_NAME}</span>
        </div>

        <div className="flex min-w-72 flex-1 items-center gap-2">
          <ProjectMenu
            onResult={onLibraryResult}
            onCompare={onCompare}
            onPlanChange={onPlanChange}
          />
          <ValidatedInput
            value={name}
            parse={parseName}
            onCommit={(n) => updateMeta({ name: n })}
            ariaLabel={t.app.topBar.projectName}
            className="w-full max-w-xs min-w-0"
          />
          <select
            aria-label={t.app.topBar.pveVersion}
            value={pveVersion}
            onChange={(e) => updateMeta({ pveVersion: Number(e.target.value) as 8 | 9 })}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value={9}>PVE 9</option>
            <option value={8}>PVE 8</option>
          </select>
        </div>

        <div className="inline-flex gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          {tab('wizard', t.app.topBar.wizard, Wand2)}
          {tab('output', t.app.topBar.deploymentPlan, FileText)}
        </div>

        <div className="flex items-center gap-0.5">
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = ''; // allow re-importing the same file
            }}
          />
          <Button
            variant="ghost"
            icon={<LayoutTemplate className="h-4 w-4" />}
            onClick={onOpenSamples}
            title={t.app.topBar.samplesTitle}
          >
            <span className="hidden xl:inline">{t.app.topBar.samples}</span>
          </Button>
          <Button
            variant="ghost"
            icon={<Upload className="h-4 w-4" />}
            onClick={() => fileInput.current?.click()}
            title={t.app.topBar.importTitle}
          >
            <span className="hidden xl:inline">{t.app.topBar.import}</span>
          </Button>
          <Button
            variant="ghost"
            icon={<Download className="h-4 w-4" />}
            onClick={handleExport}
            title={t.app.topBar.exportTitle}
          >
            <span className="hidden xl:inline">{t.app.topBar.export}</span>
          </Button>
          <select
            aria-label={t.common.language}
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            className="mx-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            {LOCALES.map((l) => (
              <option key={l} value={l} lang={l}>
                {l.toUpperCase()} · {LOCALE_LABEL[l]}
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            icon={theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            onClick={toggleTheme}
            title={theme === 'dark' ? t.app.topBar.lightTheme : t.app.topBar.darkTheme}
            aria-label={t.app.topBar.toggleTheme}
          />
          <Button
            variant="danger"
            icon={<RotateCcw className="h-4 w-4" />}
            onClick={handleReset}
            title={t.app.topBar.reset}
            aria-label={t.app.topBar.reset}
          />
        </div>
      </div>
    </header>
  );
}
