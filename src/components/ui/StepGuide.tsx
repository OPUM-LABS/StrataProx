// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, ArrowRight, Check, LoaderCircle } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from './Button.tsx';

/** `open`: passed, with something left in it. */
export type StepState = 'done' | 'now' | 'later' | 'open';

const CIRCLE: Record<StepState, string> = {
  // Quiet, as nothing is to be done there: the step that is next stands out.
  done: 'border-slate-300 text-emerald-600 dark:border-slate-700 dark:text-emerald-400',
  now: 'border-accent-500 bg-accent-500 text-slate-950',
  open: 'border-dashed border-accent-600 text-accent-700 dark:border-accent-500 dark:text-accent-400',
  later: 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400',
};

export function StepCircle({
  state,
  small = false,
  title,
  children,
}: {
  state: StepState;
  small?: boolean;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      title={title}
      className={`flex ${small ? 'h-6 w-6' : 'h-7 w-7'} shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${CIRCLE[state]}`}
    >
      {state === 'done' ? <Check className="h-4 w-4" /> : children}
    </span>
  );
}

/** A way of several steps at a glance: what is done, what is next, and the one thing to do now. */
export function StepGuide({
  title,
  steps,
  now,
  go,
  onStep,
  away = false,
  busy = false,
  follows = false,
  children,
}: {
  title: string;
  steps: { id: string; label: string; state: StepState; note?: string }[];
  now: { title: string; text: string };
  /** Goes to where it is done. */
  go?: () => void;
  /** Goes to any of them, whoever wants to look ahead. */
  onStep?: (id: string) => void;
  /** On another page than this one. */
  away?: boolean;
  /** It goes on by itself: something is running. */
  busy?: boolean;
  /** The guide stays in sight as one line under the header while it is scrolled away. */
  follows?: boolean;
  /** Under what to do now. */
  children?: ReactNode;
}) {
  const t = useT().service.deploy.guide;
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const place = useScrolledAway(box, bar, follows);
  const current = steps.find((s) => s.state === 'now');
  const Arrow = away ? ArrowRight : ArrowDown;
  return (
    <section
      aria-labelledby={id}
      className="@container flex flex-col gap-4 bg-white dark:bg-slate-900 rounded-sm border border-slate-300 p-4 dark:border-slate-700 print:hidden"
    >
      <h2 id={id} className="text-base font-semibold">
        {title}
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
                className={`absolute top-3.5 right-[calc(50%+1.1rem)] left-[calc(-50%+1.1rem)] hidden h-px @xl:block ${steps[i - 1]!.state === 'done' ? 'bg-slate-400 dark:bg-slate-600' : 'bg-slate-300 dark:bg-slate-700'}`}
              />
            )}
            <StepCircle state={s.state}>{i + 1}</StepCircle>
            <span className="min-w-0 @xl:px-1">
              <span
                className={`block text-sm ${s.state === 'now' ? 'font-semibold' : s.state === 'later' ? 'text-slate-600 dark:text-slate-400' : ''}`}
              >
                {onStep ? (
                  <button
                    type="button"
                    onClick={() => onStep(s.id)}
                    className="cursor-pointer underline decoration-slate-400 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-accent-500"
                  >
                    {s.label}
                  </button>
                ) : (
                  s.label
                )}
                <span className="sr-only">, {t.states[s.state]}</span>
              </span>
              {s.note && (
                <span className="text-xs text-slate-600 dark:text-slate-400">{s.note}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div
        ref={box}
        className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3"
      >
        <div className="min-w-0 flex-1 basis-72" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold">
            {busy && (
              <LoaderCircle
                aria-hidden
                className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
              />
            )}
            {now.title}
          </p>
          <p className="mt-0.5 text-sm">{now.text}</p>
        </div>
        {go && (
          <Button icon={<Arrow className="h-4 w-4" aria-hidden />} onClick={go}>
            {t.go}
          </Button>
        )}
      </div>
      {children}
      {place && (
        // The same as above, where it is announced.
        <div
          ref={bar}
          style={{ left: place.left, width: place.width }}
          className="fixed top-[var(--header-h,4rem)] z-[18] flex min-h-12 items-center gap-x-4 border border-t-0 border-accent-500 bg-white px-4 py-2 shadow-lg dark:bg-slate-900"
        >
          <span aria-hidden className="hidden shrink-0 items-center md:flex">
            {steps.map((s, i) => (
              <span key={s.id} className="flex items-center">
                {i > 0 && (
                  <span
                    className={`h-px w-2 ${steps[i - 1]!.state === 'done' ? 'bg-slate-400 dark:bg-slate-600' : 'bg-slate-300 dark:bg-slate-700'}`}
                  />
                )}
                <StepCircle small state={s.state} title={s.label}>
                  {i + 1}
                </StepCircle>
              </span>
            ))}
          </span>
          <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
            {busy && (
              <LoaderCircle
                aria-hidden
                className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
              />
            )}
            <span className="min-w-0">
              {now.title}
              {current?.note && (
                <span className="font-normal text-slate-600 dark:text-slate-400">
                  {' '}
                  · {current.label}: {current.note}
                </span>
              )}
            </span>
          </p>
          {go && (
            <Button className="shrink-0 px-2.5! py-1!" onClick={go}>
              {t.go}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** As high as the bar is with one line, for what is scrolled to before it is there. */
const BAR = 48;

/**
 * Where the bar belongs, as wide as the guide, once `box` is scrolled away behind the header; else
 * null. `--guide-h` is its height while it is there: what sticks to the top goes under it.
 * `--guide-room` is on as long as the guide is, so that whatever is scrolled to stops below it.
 */
function useScrolledAway(
  box: RefObject<HTMLElement | null>,
  bar: RefObject<HTMLElement | null>,
  on: boolean,
) {
  const [place, setPlace] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    const root = document.documentElement;
    const guide = el.parentElement!;
    let away = false;
    const measure = () => {
      const { left, width } = guide.getBoundingClientRect();
      setPlace(away ? { left, width } : null);
    };
    // Behind the header it cannot be seen either.
    const header = parseFloat(getComputedStyle(root).getPropertyValue('--header-h')) || 0;
    const seen = new IntersectionObserver(
      ([e]) => {
        away = !e!.isIntersecting;
        measure();
      },
      // Everything below the window counts as seen: only what is scrolled past is away, also when
      // that was in one jump.
      { rootMargin: `-${header}px 0px 100000px 0px` },
    );
    seen.observe(el);
    const sized = new ResizeObserver(measure);
    sized.observe(guide);
    window.addEventListener('resize', measure);
    root.style.setProperty('--guide-room', `${BAR}px`);
    return () => {
      seen.disconnect();
      sized.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--guide-room');
    };
  }, [box, on]);
  useLayoutEffect(() => {
    if (!place) return;
    const root = document.documentElement;
    root.style.setProperty('--guide-h', `${bar.current?.offsetHeight ?? BAR}px`);
    return () => void root.style.removeProperty('--guide-h');
  });
  return on ? place : null;
}
