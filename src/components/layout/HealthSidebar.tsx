import { Activity, CheckCircle2, ChevronDown } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { derive, describeNics } from '../../model/derive.ts';
import { PRIMARY_STORAGE_LABEL } from '../../model/labels.ts';
import { useProject } from '../../store/projectStore.ts';
import { FindingCard } from '../health/FindingCard.tsx';
import { RiskDialog } from '../health/RiskDialog.tsx';
import { ScoreRing } from '../health/ScoreRing.tsx';
import { SEVERITY_STYLE } from '../health/severity.ts';

/** Live "Architecture Health & Warnings" sidebar. */
export function HealthSidebar() {
  const evaluation = useEvaluation();
  const config = useProject((s) => s.config);
  const acceptRisk = useProject((s) => s.acceptRisk);
  const revokeRisk = useProject((s) => s.revokeRisk);
  const [accepting, setAccepting] = useState<Finding | null>(null);
  const d = useMemo(() => derive(config), [config]);

  const { findings, counts, passed, score } = evaluation;
  const open = (sev: Finding['severity']) =>
    findings.filter((f) => f.status === 'open' && f.severity === sev);
  const accepted = findings.filter((f) => f.status === 'accepted');
  const critical = open('critical');
  const warnings = open('warning');
  const infos = open('info');

  const cardProps = { onAccept: setAccepting, onRevoke: revokeRisk };

  const facts: [string, string][] = [
    ['Topology', d.isCluster ? `${d.nodeCount}-node cluster` : 'Standalone node'],
    [
      'Corosync votes',
      d.isCluster ? `${d.expectedVotes}${d.hasQDevice ? ' (incl. QDevice)' : ''}` : '—',
    ],
    ['Quorum', d.isCluster ? `${d.quorum} votes` : '—'],
    ['Tolerated node failures', String(d.toleratedNodeFailures)],
    ['HA capable', d.haCapable ? 'Yes' : 'No'],
    ['NICs per node', `${d.totalNics} (${describeNics(config)})`],
    ['Primary storage', PRIMARY_STORAGE_LABEL[config.storage.primary]],
  ];

  return (
    <aside aria-label="Architecture health" className="print:hidden">
      <details
        open
        className="group rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60"
      >
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 lg:pointer-events-none">
          <Activity className="h-4 w-4 text-accent-700 dark:text-accent-400" aria-hidden />
          <h2 className="flex-1 text-sm font-semibold">Architecture Health</h2>
          <span className="flex gap-1 lg:hidden">
            {counts.critical > 0 && <Chip tone="critical">{counts.critical}</Chip>}
            {counts.warning > 0 && <Chip tone="warning">{counts.warning}</Chip>}
          </span>
          <ChevronDown
            className="h-4 w-4 transition-transform group-open:rotate-180 lg:hidden"
            aria-hidden
          />
        </summary>

        <div className="flex flex-col gap-4 border-t border-slate-200 px-4 py-4 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto dark:border-slate-800">
          <div className="flex flex-col gap-3">
            <ScoreRing score={score} hasCritical={counts.critical > 0} />
            <div className="flex flex-wrap gap-1.5" aria-live="polite">
              <Chip tone="critical">{counts.critical} critical</Chip>
              <Chip tone="warning">
                {counts.warning} warning{counts.warning === 1 ? '' : 's'}
              </Chip>
              <Chip tone="info">{counts.info} tips</Chip>
              {counts.accepted > 0 && <Chip tone="accepted">{counts.accepted} accepted</Chip>}
            </div>
          </div>

          {critical.length + warnings.length === 0 && (
            <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden />
              No open critical issues or warnings.
            </p>
          )}

          <Group title="Critical" count={critical.length}>
            {critical.map((f) => (
              <FindingCard key={f.ruleId} finding={f} {...cardProps} />
            ))}
          </Group>
          <Group title="Warnings" count={warnings.length}>
            {warnings.map((f) => (
              <FindingCard key={f.ruleId} finding={f} {...cardProps} />
            ))}
          </Group>
          <Group title="Accepted risks" count={accepted.length}>
            {accepted.map((f) => (
              <FindingCard key={f.ruleId} finding={f} {...cardProps} />
            ))}
          </Group>
          <Group title="Recommendations" count={infos.length} collapsible>
            {infos.map((f) => (
              <FindingCard key={f.ruleId} finding={f} {...cardProps} />
            ))}
          </Group>

          <Collapsible title={`Passed checks (${passed.length})`}>
            <ul className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
              {passed.map((r) => (
                <li key={r.id} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" aria-hidden />
                  {r.label}
                </li>
              ))}
            </ul>
          </Collapsible>

          <Collapsible title="Cluster facts">
            <dl className="flex flex-col gap-1.5 text-xs">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-slate-600 dark:text-slate-400">{k}</dt>
                  <dd translate="no" className="text-right font-mono">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </Collapsible>
        </div>
      </details>

      <RiskDialog
        finding={accepting}
        onClose={() => setAccepting(null)}
        onConfirm={(f, reason) => acceptRisk(f.ruleId, { reason, fingerprint: f.fingerprint })}
      />
    </aside>
  );
}

function Chip({ tone, children }: { tone: keyof typeof SEVERITY_STYLE; children: ReactNode }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${SEVERITY_STYLE[tone].chip}`}
    >
      {children}
    </span>
  );
}

function Group({
  title,
  count,
  collapsible,
  children,
}: {
  title: string;
  count: number;
  collapsible?: boolean;
  children: ReactNode;
}) {
  if (count === 0) return null;
  const list = <ul className="flex flex-col gap-2">{children}</ul>;
  if (collapsible) return <Collapsible title={`${title} (${count})`}>{list}</Collapsible>;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
        {title} ({count})
      </h3>
      {list}
    </section>
  );
}

function Collapsible({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group/c">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-semibold tracking-wide text-slate-600 uppercase hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">
        <ChevronDown
          className="h-3.5 w-3.5 -rotate-90 transition-transform group-open/c:rotate-0"
          aria-hidden
        />
        {title}
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}
