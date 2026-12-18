import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { checklistProgress, generateChecklist } from '../../engine/checklistGenerator.ts';
import { haReadiness } from '../../engine/haReadiness.ts';
import { summaryFacts } from '../../engine/summaryFacts.ts';
import { buildTopology } from '../../engine/topology.ts';
import { EXPORT_WIDTH, exportTopologySvg } from '../../engine/topologySvg.ts';
import { BomCard } from './BomCard.tsx';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { ScoreRing } from '../health/ScoreRing.tsx';
import { SEVERITY_STYLE } from '../health/severity.ts';
import { TopologyDiagram } from '../topology/TopologyDiagram.tsx';
import { TopologyExpand } from '../topology/TopologyExpand.tsx';

const HA_STYLE = {
  'not-requested': { icon: ShieldCheck, cls: 'text-slate-600 dark:text-slate-400' },
  impossible: { icon: ShieldX, cls: 'text-red-500' },
  blocked: { icon: ShieldX, cls: 'text-red-500' },
  'ready-with-warnings': { icon: ShieldAlert, cls: 'text-amber-500' },
  ready: { icon: ShieldCheck, cls: 'text-emerald-500' },
} as const;

interface SummaryProps {
  /** Progress to show; defaults to the checklist's (print document). */
  progress?: { done: number; total: number };
  /** Shows a reset button under the progress bar. */
  onResetProgress?: () => void;
}

/** Architecture summary (PLAN.md §9). */
export function Summary({ progress: given, onResetProgress }: SummaryProps = {}) {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const checklistState = useProject((s) => s.checklistState);
  const evaluation = useEvaluation();
  const plan = useNetworkPlan();
  const d = plan.derived;
  const ha = haReadiness(config, d, evaluation, locale);
  const HaIcon = HA_STYLE[ha.status].icon;
  const steps = useMemo(() => generateChecklist(config, plan, locale), [config, plan, locale]);
  const progress = given
    ? {
        ...given,
        percent: given.total ? Math.round((given.done / given.total) * 100) : 0,
      }
    : checklistProgress(steps, checklistState);
  const t = useT();
  // Built only when the summary is shown; cheap next to the diagram itself.
  const printSvg = useMemo(() => exportTopologySvg(config, plan, locale), [config, plan, locale]);
  const printCaption = useMemo(
    () => buildTopology(config, plan, locale, { width: EXPORT_WIDTH }).caption,
    [config, plan, locale],
  );

  const open = evaluation.findings.filter((f) => f.status === 'open' && f.severity !== 'info');
  const accepted = evaluation.findings.filter((f) => f.status === 'accepted');

  return (
    <div className="flex flex-col gap-5">
      {/* Verdicts */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <ScoreRing score={evaluation.score} hasCritical={evaluation.counts.critical > 0} />
        </Card>
        <Card>
          <div className="flex items-start gap-3">
            <HaIcon className={`h-8 w-8 shrink-0 ${HA_STYLE[ha.status].cls}`} aria-hidden />
            <div>
              <p className="text-sm font-semibold">{ha.label}</p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{ha.detail}</p>
            </div>
          </div>
        </Card>
        <Card>
          <p className="text-sm font-semibold">{t.output.summary.checklist}</p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {t.output.summary.stepsDone(progress.done, progress.total)}
          </p>
          <div className="mt-2 h-2 overflow-hidden bg-slate-200 dark:bg-slate-800">
            <div className="h-full bg-accent-500" style={{ width: `${progress.percent}%` }} />
          </div>
          {onResetProgress && progress.done > 0 && (
            <button
              type="button"
              onClick={onResetProgress}
              className="mt-2 inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-white print:hidden"
            >
              <RotateCcw className="h-3 w-3" aria-hidden />
              {t.output.checklist.reset}
            </button>
          )}
        </Card>
      </div>

      <Card title={t.output.summary.topology}>
        <div className="flex flex-col gap-2 print:hidden">
          <div className="flex justify-end">
            <TopologyExpand />
          </div>
          <TopologyDiagram />
        </div>
        {/* In print, the same layout as a light picture that fits one page. */}
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(printSvg)}`}
          alt={t.wizard.topology.diagramAria(printCaption)}
          className="hidden max-h-[22cm] w-full object-contain print:block"
        />
      </Card>

      {/* Architecture */}
      <div className="grid gap-4 md:grid-cols-2">
        {summaryFacts(config, plan, locale).map((g) => (
          <FactCard key={g.title} title={g.title} facts={g.facts} />
        ))}
      </div>

      <BomCard />

      {/* Findings */}
      <Card title={t.output.summary.openIssues(open.length)}>
        {open.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> {t.output.summary.noOpenIssues}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {open.map((f) => {
              const Icon = f.severity === 'critical' ? AlertOctagon : AlertTriangle;
              return (
                <li key={f.ruleId} className="flex items-start gap-2 text-sm">
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${SEVERITY_STYLE[f.severity].text}`}
                    aria-label={t.common.labels.severity[f.severity]}
                  />
                  <button
                    type="button"
                    onClick={() => goToField(f.step, f.field, config.meta.mode)}
                    className="text-left hover:underline"
                  >
                    {f.title}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {accepted.length > 0 && (
        <section className="rounded-xl border border-amber-400/60 bg-amber-50 p-5 dark:border-amber-500/40 dark:bg-amber-950/30">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4" aria-hidden />
            {t.output.summary.acceptedRisks(accepted.length)}
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {accepted.map((f) => (
              <li key={f.ruleId} className="text-sm">
                <p className="font-medium">
                  {f.title}{' '}
                  <span className="text-xs font-normal text-slate-600 dark:text-slate-400">
                    ({t.common.labels.severity[f.severity]})
                  </span>
                </p>
                <p className="mt-0.5 text-slate-700 italic dark:text-slate-300">
                  “{f.acceptance?.reason}”
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {f.acceptance &&
                    t.output.summary.acceptedAt(
                      new Date(f.acceptance.acceptedAt).toLocaleString(locale),
                    )}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-slate-600 dark:text-slate-400">
        {t.output.summary.checksPassed(
          evaluation.passed.length,
          evaluation.passed.length + evaluation.findings.length,
          evaluation.counts.info,
        )}
      </p>
    </div>
  );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="border-t border-slate-200 py-5 break-inside-avoid dark:border-slate-800">
      {title && <h2 className="mb-3 text-sm font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

function FactCard({ title, facts }: { title: string; facts: [string, string][] }) {
  return (
    <Card title={title}>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-600 dark:text-slate-400">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
