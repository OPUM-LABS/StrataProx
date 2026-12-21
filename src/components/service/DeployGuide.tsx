import { ArrowDown, Check, ChevronDown, Lock } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import type { GuideAction, GuideState, GuideStep } from '../../lib/deployGuide.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { goToSection } from '../../lib/sections.ts';
import { Button } from '../ui/Button.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

const CIRCLE: Record<GuideState, string> = {
  done: 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950',
  now: 'border-accent-500 bg-accent-500 text-slate-950',
  later: 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400',
};

function Circle({ state, children }: { state: GuideState; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${CIRCLE[state]}`}
    >
      {state === 'done' ? <Check className="h-4 w-4" /> : children}
    </span>
  );
}

/** Opens the section and goes to the part of it the step is in. */
function goTo(section: string, part?: string) {
  goToSection(section);
  if (!part) return;
  // After the section has opened.
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-guide="${CSS.escape(part)}"]`);
    if (el) scrollToElement(el);
  }, 50);
}

/** The whole way at a glance: what is done, what is next, and the one thing to do now. */
export function DeployGuide({
  steps,
  action,
  host = '',
  target,
}: {
  steps: GuideStep[];
  action: GuideAction | 'start';
  host?: string;
  /** Where to do it: a section, and a part of it. */
  target: { section: string; part?: string };
}) {
  const t = useT().service.deploy.guide;
  const title = useId();
  return (
    <section
      aria-labelledby={title}
      className="@container flex flex-col gap-4 rounded-sm border border-slate-300 p-4 dark:border-slate-700"
    >
      <h2 id={title} className="text-base font-semibold">
        {t.title}
      </h2>
      <ol className="flex flex-col gap-2 @xl:flex-row @xl:gap-0">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={s.state === 'now' ? 'step' : undefined}
            className="relative flex min-w-0 flex-1 items-center gap-2 @xl:flex-col @xl:text-center"
          >
            {i > 0 && (
              <span
                aria-hidden
                className={`absolute top-3.5 right-[calc(50%+1.1rem)] left-[calc(-50%+1.1rem)] hidden h-px @xl:block ${steps[i - 1]!.state === 'done' ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
              />
            )}
            <Circle state={s.state}>{i + 1}</Circle>
            <span className="min-w-0 @xl:px-1">
              <span
                className={`block text-sm ${s.state === 'now' ? 'font-semibold' : s.state === 'later' ? 'text-slate-600 dark:text-slate-400' : ''}`}
              >
                {t.steps[s.id]}
                <span className="sr-only">, {t.states[s.state]}</span>
              </span>
              {s.count && s.state !== 'later' && (
                <span className={muted}>{t.count(...s.count)}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-500/10 px-4 py-3">
        <div className="min-w-0 flex-1 basis-72" role="status">
          <p className="text-sm font-semibold">{t.now(t.actions[action].title(host))}</p>
          <p className="mt-0.5 text-sm">{t.actions[action].text}</p>
        </div>
        <Button
          icon={<ArrowDown className="h-4 w-4" aria-hidden />}
          onClick={() => goTo(target.section, target.part)}
        >
          {t.go}
        </Button>
      </div>
    </section>
  );
}

/**
 * One part of a longer step: open while it is its turn, folded once done, closed before. A done
 * part can be opened again, to change it or to start over there.
 */
export function GuidePart({
  id,
  label,
  title,
  state,
  locked,
  children,
}: {
  id: string;
  /** Its number, e.g. 2.1. */
  label: string;
  title: string;
  state: GuideState;
  /** Why it cannot be opened yet. */
  locked?: string;
  children: ReactNode;
}) {
  const t = useT().service.deploy.guide;
  const body = useId();
  /** Opened or folded by hand; counts until the part moves on. */
  const [chosen, setChosen] = useState<{ state: GuideState; open: boolean } | null>(null);
  const open = !locked && (chosen?.state === state ? chosen.open : state !== 'done');
  return (
    <div
      data-guide={id}
      className={`scroll-mt-[calc(var(--header-h,4rem)+4rem)] rounded-md border ${state === 'now' && !locked ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'}`}
    >
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          aria-disabled={locked ? true : undefined}
          onClick={locked ? undefined : () => setChosen({ state, open: !open })}
          className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent-500 aria-disabled:cursor-not-allowed"
        >
          <Circle state={locked ? 'later' : state}>{label}</Circle>
          <span className="min-w-0 flex-1">
            <span
              className={`block text-sm font-semibold ${locked ? 'text-slate-600 dark:text-slate-400' : ''}`}
            >
              {title}
              <span className="sr-only">, {t.states[state]}</span>
            </span>
            {locked && <span className={muted}>{locked}</span>}
          </span>
          {locked ? (
            <Lock aria-hidden className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400" />
          ) : (
            <ChevronDown
              aria-hidden
              className={`h-4 w-4 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`}
            />
          )}
        </button>
      </h3>
      {!locked && (
        // Folded it stays mounted: its panels go on telling the guide what runs.
        <div id={body} hidden={!open} className="px-3 pb-3">
          <div className="flex flex-col gap-3">{children}</div>
        </div>
      )}
    </div>
  );
}

/** A short way with what is done on it: of one machine, or of one server. */
export function Track({ steps }: { steps: { label: string; state: GuideState }[] }) {
  const t = useT().service.deploy.guide;
  return (
    <ol className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {steps.map((s) => (
        <li
          key={s.label}
          className={`flex items-center gap-1.5 ${s.state === 'now' ? 'font-semibold' : s.state === 'later' ? 'text-slate-600 dark:text-slate-400' : ''}`}
        >
          {s.state === 'done' ? (
            <Check aria-hidden className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${s.state === 'now' ? 'bg-accent-500' : 'border border-slate-400 dark:border-slate-600'}`}
            />
          )}
          {s.label}
          <span className="sr-only">, {t.states[s.state]}</span>
        </li>
      ))}
    </ol>
  );
}
