import { ArrowDown, ArrowRight, Check, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from './Button.tsx';

/** `open`: passed, with something left in it. */
export type StepState = 'done' | 'now' | 'later' | 'open';

const CIRCLE: Record<StepState, string> = {
  done: 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950',
  now: 'border-accent-500 bg-accent-500 text-slate-950',
  open: 'border-dashed border-accent-600 text-accent-700 dark:border-accent-500 dark:text-accent-400',
  later: 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400',
};

export function StepCircle({ state, children }: { state: StepState; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${CIRCLE[state]}`}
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
  /** What to do now stays in sight at the lower edge while the guide is scrolled away. */
  follows?: boolean;
  /** Under what to do now. */
  children?: ReactNode;
}) {
  const t = useT().service.deploy.guide;
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const place = useOutOfSight(box, follows);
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
                className={`absolute top-3.5 right-[calc(50%+1.1rem)] left-[calc(-50%+1.1rem)] hidden h-px @xl:block ${steps[i - 1]!.state === 'done' ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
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
          style={{ left: place.left, width: place.width }}
          className="fixed bottom-0 z-20 flex items-center justify-between gap-3 rounded-t-md border border-b-0 border-accent-500 bg-white px-4 py-2.5 shadow-lg dark:bg-slate-800"
        >
          <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            {busy && (
              <LoaderCircle
                aria-hidden
                className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
              />
            )}
            {now.title}
          </p>
          {go && (
            <Button variant="primary" className="shrink-0" onClick={go}>
              {t.go}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** Where the bar belongs, as wide as the guide, while `box` cannot be seen; else null. */
function useOutOfSight(box: RefObject<HTMLElement | null>, on: boolean) {
  const [place, setPlace] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    const measure = (away: boolean) => {
      const guide = el.parentElement!.getBoundingClientRect();
      setPlace(away ? { left: guide.left, width: guide.width } : null);
    };
    let away = false;
    const seen = new IntersectionObserver(([e]) => measure((away = !e!.isIntersecting)));
    seen.observe(el);
    const resized = () => measure(away);
    window.addEventListener('resize', resized);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', resized);
    };
  }, [box, on]);
  const shown = place !== null;
  // So that it covers nothing at the end of the page.
  useEffect(() => {
    if (!shown) return;
    document.body.style.paddingBottom = '4rem';
    return () => {
      document.body.style.paddingBottom = '';
    };
  }, [shown]);
  return on ? place : null;
}
