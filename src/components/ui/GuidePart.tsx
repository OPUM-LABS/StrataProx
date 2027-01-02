// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, ChevronDown, Lock } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { StepCircle, type StepState } from './StepGuide.tsx';
import { Unfold } from './Unfold.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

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
  startsOpen = state !== 'done',
  note,
  children,
}: {
  id: string;
  /** Its number, e.g. 2.1. */
  label: string;
  title: string;
  state: StepState;
  /** Why it cannot be opened yet. */
  locked?: string;
  /** Open until it is opened or folded by hand. */
  startsOpen?: boolean;
  /** Under the title, e.g. what came out. */
  note?: ReactNode;
  children: ReactNode;
}) {
  const t = useT().service.deploy.guide;
  const body = useId();
  /** Opened or folded by hand; counts until the part moves on. */
  const [chosen, setChosen] = useState<{ state: StepState; open: boolean } | null>(null);
  const open = !locked && (chosen?.state === state ? chosen.open : startsOpen);
  return (
    <div
      data-guide={id}
      className={`scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+4rem)] bg-white dark:bg-slate-900 rounded-md border ${state === 'now' && !locked ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'}`}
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
          <StepCircle state={locked ? 'later' : state}>{label}</StepCircle>
          <span className="min-w-0 flex-1">
            <span
              className={`block text-sm font-semibold ${locked ? 'text-slate-600 dark:text-slate-400' : ''}`}
            >
              {title}
              <span className="sr-only">, {t.states[state]}</span>
            </span>
            {(locked ?? note) && <span className={muted}>{locked ?? note}</span>}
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
        <Unfold open={open} keep id={body}>
          <div className="flex flex-col gap-3 px-3 pb-3">{children}</div>
        </Unfold>
      )}
    </div>
  );
}

/** A short way with what is done on it: of one machine, or of one server. */
export function Track({ steps }: { steps: { label: string; state: StepState }[] }) {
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
