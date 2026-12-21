import {
  Check,
  Columns2,
  Copy,
  Download,
  History,
  FolderOpen,
  LayoutTemplate,
  Plus,
  RotateCcw,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { projectLibrary, useLibraryIndex, type LibraryResult } from '../../store/projectLibrary.ts';
import { deployments } from '../../lib/serviceApi.ts';
import { canDeploy, hasService } from '../../lib/service.ts';
import type { DeploymentSummary } from '../../lib/serviceTypes.ts';
import { DeploymentsDialog } from './DeploymentsDialog.tsx';
import { useProject } from '../../store/projectStore.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { ProjectVersionsDialog } from './ProjectVersionsDialog.tsx';
import { Button } from '../ui/Button.tsx';

interface ProjectMenuProps {
  /** Called after every change of the open project (to report a failure). */
  onResult: (result: LibraryResult) => void;
  onCompare: () => void;
  onSamples: () => void;
  /** Opens the file picker, which stays in the top bar so it outlives the menu. */
  onImport: () => void;
  onExport: () => void;
  onReset: () => void;
}

/**
 * The project menu in the top bar (PLAN.md v1.5 item 6): the saved projects, a new one, a
 * variant of the open one, the comparison, and the file actions: samples, import, export
 * and reset. A disclosure: Escape or a click outside
 * closes it and focus goes back to its button.
 */
export function ProjectMenu({
  onResult,
  onCompare,
  onSamples,
  onImport,
  onExport,
  onReset,
}: ProjectMenuProps) {
  const [versions, setVersions] = useState(false);
  const [orphansOpen, setOrphansOpen] = useState(false);
  // One deployment per project; those of gone projects are ended from here.
  const [deploying, setDeploying] = useState<DeploymentSummary[]>([]);
  const [looked, setLooked] = useState(0);
  const { local } = useProjectSync();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!canDeploy || (!open && !orphansOpen)) return;
    let gone = false;
    deployments().then(
      (list) => !gone && setDeploying(list),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [open, orphansOpen, looked]);
  const index = useLibraryIndex();
  // The open project's name and date are live in the store.
  const liveName = useProject((s) => s.config.meta.name);
  const liveUpdated = useProject((s) => s.config.meta.updatedAt);
  const t = useT();
  const p = t.projects;
  const bar = t.app.topBar;
  const dates = useDateLocale();
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const date = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });

  const close = (focus = true) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  /** Closes the menu, then runs an action that opens something of its own. */
  const then = (fn: () => void) => () => {
    close(false);
    fn();
  };

  const act = (fn: () => LibraryResult) => {
    const result = fn();
    onResult(result);
    close();
  };

  const projects = index.projects.map((e) =>
    e.id === index.activeId ? { ...e, name: liveName, updatedAt: liveUpdated } : e,
  );
  const orphans = deploying.filter((d) => !index.projects.some((e) => e.id === d.projectId));

  return (
    <div className="relative">
      <Button
        ref={button}
        variant="ghost"
        icon={<FolderOpen className="h-4 w-4" />}
        onClick={() => (open ? close() : setOpen(true))}
        title={p.menuTitle}
        aria-expanded={open}
        aria-controls={panelId}
      >
        <span className="hidden lg:inline">{p.menu}</span>
        <span className="sr-only lg:hidden">{p.menu}</span>
      </Button>
      {open && (
        <div
          ref={panel}
          id={panelId}
          className="absolute left-0 z-30 mt-1 flex w-80 max-w-[90vw] flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
        >
          <h2 className="px-2 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
            {p.list}
          </h2>
          <ul className="flex max-h-72 flex-col overflow-y-auto">
            {projects.map((e) => {
              const active = e.id === index.activeId;
              return (
                <li key={e.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    onClick={() => (active ? close() : act(() => projectLibrary().switchTo(e.id)))}
                    className={`flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 ${active ? 'font-medium' : ''}`}
                  >
                    <Check
                      className={`mt-0.5 h-4 w-4 shrink-0 text-accent-600 ${active ? '' : 'invisible'}`}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{e.name}</span>
                      <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">
                        {active ? `${p.current} · ` : ''}
                        {local.includes(e.id) ? `${p.sync.onlyHere} · ` : ''}
                        {deploying.some((d) => d.projectId === e.id)
                          ? `${p.deployments.open} · `
                          : ''}
                        {p.changed(date.format(new Date(e.updatedAt)))}
                      </span>
                    </span>
                  </button>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      aria-label={p.remove(e.name)}
                      title={p.remove(e.name)}
                      onClick={() => {
                        const ask = [
                          hasService && !local.includes(e.id)
                            ? p.sync.removeConfirm(e.name)
                            : p.removeConfirm(e.name),
                          deploying.some((d) => d.projectId === e.id)
                            ? p.deployments.removeWarning
                            : '',
                        ]
                          .filter(Boolean)
                          .join('\n\n');
                        if (window.confirm(ask)) act(() => projectLibrary().remove(e.id));
                      }}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col border-t border-slate-200 pt-2 dark:border-slate-800">
            <MenuAction
              icon={<Plus className="h-4 w-4" />}
              onClick={() => act(() => projectLibrary().create())}
            >
              {p.create}
            </MenuAction>
            <MenuAction
              icon={<Copy className="h-4 w-4" />}
              onClick={() => act(() => projectLibrary().duplicate(p.duplicateName(liveName)))}
            >
              {p.duplicate}
            </MenuAction>
            <MenuAction
              icon={<Columns2 className="h-4 w-4" />}
              disabled={projects.length < 2}
              hint={projects.length < 2 ? p.compareNeedsTwo : undefined}
              onClick={() => {
                close(false);
                onCompare();
              }}
            >
              {p.compare}
            </MenuAction>
          </div>
          <div className="flex flex-col border-t border-slate-200 pt-2 dark:border-slate-800">
            <MenuAction icon={<LayoutTemplate className="h-4 w-4" />} onClick={then(onSamples)}>
              {bar.samplesTitle}
            </MenuAction>
            <MenuAction
              icon={<Upload className="h-4 w-4" />}
              hint={bar.importWords}
              onClick={then(onImport)}
            >
              {bar.importTitle}
            </MenuAction>
            <MenuAction icon={<Download className="h-4 w-4" />} onClick={then(onExport)}>
              {bar.exportTitle}
            </MenuAction>
            {orphans.length > 0 && (
              <MenuAction
                icon={<Server className="h-4 w-4" />}
                onClick={then(() => setOrphansOpen(true))}
              >
                {p.deployments.menu(orphans.length)}
              </MenuAction>
            )}
            {hasService && (
              <MenuAction
                icon={<History className="h-4 w-4" />}
                onClick={then(() => setVersions(true))}
              >
                {p.versions.menu}
              </MenuAction>
            )}
            <MenuAction icon={<RotateCcw className="h-4 w-4" />} danger onClick={then(onReset)}>
              {bar.reset}
            </MenuAction>
          </div>
          <p className="px-2 pb-1 text-xs text-slate-600 dark:text-slate-400">
            {hasService ? p.sync.stored : p.stored}
          </p>
        </div>
      )}
      {hasService && <ProjectVersionsDialog open={versions} onClose={() => setVersions(false)} />}
      {canDeploy && (
        <DeploymentsDialog
          open={orphansOpen}
          onClose={() => setOrphansOpen(false)}
          orphans={orphans}
          onChanged={() => setLooked((n) => n + 1)}
        />
      )}
    </div>
  );
}

function MenuAction({
  icon,
  onClick,
  disabled,
  danger,
  hint,
  children,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  const hintId = useId();
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent ${danger ? 'text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/50' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
      >
        <span
          className={
            danger ? 'text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-400'
          }
          aria-hidden
        >
          {icon}
        </span>
        {children}
      </button>
      {hint && (
        <p id={hintId} className="px-2 pl-8 text-xs text-slate-600 dark:text-slate-400">
          {hint}
        </p>
      )}
    </>
  );
}
