import { untouched } from '../../lib/untouched.ts';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { toHash, type Route } from '../../lib/hashNav.ts';
import { PortStrip } from '../layout/PortStrip.tsx';
import { FindingCard } from './FindingCard.tsx';
import { useProject } from '../../store/projectStore.ts';
import { FixedNote } from './FixedNote.tsx';
import { HealthCounts } from './HealthCounts.tsx';
import { ScoreRing } from './ScoreRing.tsx';
import { scoreVerdict } from './severity.ts';
import { useRisks } from './useRisks.tsx';

/** On a page that is about no part of the design, so many of the most important. */
const FEW = 3;

/** What concerns the page beside it: a step of the design, the guests, else what matters most. */
function concerning(findings: Finding[], route: Route): Finding[] {
  const open = findings.filter((f) => f.status === 'open' && f.severity !== 'info');
  if (route.view === 'wizard') return open.filter((f) => f.step === route.step);
  if (route.view === 'guests')
    return open.filter((f) => f.live === 'guests' || /^(compute|windows)\.|^live\.ram$/.test(f.ruleId)); // prettier-ignore
  return open.slice(0, FEW);
}

/** The health check in short: the score, what concerns this page, and the way to all of it. */
export function HealthSidebar({ route }: { route: Route }) {
  const t = useT().health;
  const s = t.sidebar;
  const evaluation = useEvaluation();
  const { findings, counts, score } = evaluation;
  const { card, dialog } = useRisks();
  const here = concerning(findings, route);
  const fresh = useProject((s) => untouched(s.config));
  const { notYet } = t.score;
  const kind =
    route.view === 'wizard' ? 'step' : route.view === 'guests' ? 'guests' : ('most' as const);
  const problems = counts.critical + counts.warning;
  return (
    <aside
      aria-label={t.title}
      className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60 print:hidden"
    >
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
        {t.title}
      </h2>
      <div className="flex max-h-[calc(100vh-9rem)] flex-col gap-4 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-3">
          {fresh ? (
            <p className="text-sm">{notYet}</p>
          ) : (
            <ScoreRing score={score} hasCritical={counts.critical > 0} />
          )}
          <HealthCounts evaluation={evaluation} />
          <AllFindings />
        </div>
        <FixedNote />
        {route.view === 'wizard' && route.step === 'network' && <PortStrip />}
        {problems === 0 ? (
          <Fine text={s.allClear} />
        ) : (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t.withCount(s.concerns[kind], here.length)}</h3>
            {here.length === 0 ? (
              <Fine text={s.clear[kind]} />
            ) : (
              <ul className="flex flex-col gap-2">
                {here.map((f) => (
                  <FindingCard key={f.ruleId} finding={f} {...card} />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
      {dialog}
    </aside>
  );
}

const Fine = ({ text }: { text: string }) => (
  <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
    {text}
  </p>
);

function AllFindings() {
  return (
    <a
      href={toHash({ view: 'health' })}
      className="inline-flex w-fit items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
    >
      {useT().health.all}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </a>
  );
}

/** The same in one line, for narrow screens, where a column has no room. */
export function HealthLine() {
  const t = useT().health;
  const evaluation = useEvaluation();
  const { counts, score } = evaluation;
  const { text, verdict } = scoreVerdict(score, counts.critical > 0);
  const fresh = useProject((s) => untouched(s.config));
  if (fresh) return null;
  const said = [
    counts.critical > 0 ? t.counts.critical(counts.critical) : '',
    counts.warning > 0 ? t.counts.warning(counts.warning) : '',
  ].filter(Boolean);
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 px-4 py-2 text-sm lg:hidden dark:border-slate-800 print:hidden">
      <span className="font-semibold tabular-nums">{t.score.of(score)}</span>
      <span className={text}>{said.length > 0 ? said.join(', ') : t.score.verdict[verdict]}</span>
      <AllFindings />
    </p>
  );
}
