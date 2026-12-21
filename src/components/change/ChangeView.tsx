import { CircleAlert, CircleCheck, Pencil, Undo2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import {
  buildChangePlan,
  DEFAULT_SAFETY_MINUTES,
  QUICK_CHANGE_FIELD,
  quickChanges,
  repairKinds,
  type QuickChange,
} from '../../engine/changePlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { allNodes, nodeInfo } from '../../engine/networkRenderer.ts';
import type { NetworkRisk } from '../../engine/networkChange.ts';
import type { StorageClass } from '../../engine/storageChange.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import type { Finding } from '../../engine/rulesEngine.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { MESSAGES, useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { ChangeSchema, type Repair } from '../../model/schema.ts';
import { projectLibrary, type LibraryResult } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { SEVERITY_STYLE } from '../health/severity.ts';
import { PlanSteps } from '../output/PlanSteps.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FoldAll } from '../ui/FoldAll.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';

interface ChangeViewProps {
  onEditTarget: () => void;
  onDone: (result: LibraryResult) => void;
  /** What failed, from a failure simulation's link: preselected in the start form. */
  repair?: Repair;
}

/**
 * A change to the running cluster (PLAN.md v1.8 item 4): start one, see what the target
 * changes and the plan from Before to After, and finish or cancel it.
 */
export function ChangeView({ onEditTarget, onDone, repair }: ChangeViewProps) {
  const change = useProject((s) => s.change);
  const t = useT();
  const c = t.projects.change;
  const [finished, setFinished] = useState<string | null>(null);

  return (
    <div className="flex w-full flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
          {change ? change.name : t.app.topBar.change}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{c.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>
      </header>
      {finished && (
        <Banner tone="success" title={c.finished(finished)} onDismiss={() => setFinished(null)} />
      )}
      {change ? (
        <OpenChange
          onEditTarget={onEditTarget}
          onFinished={(name, r) => {
            onDone(r);
            if (r.ok) setFinished(name);
          }}
        />
      ) : (
        <StartChange key={repair ? `${repair.kind}-${repair.node}` : 'plan'} initial={repair} />
      )}
    </div>
  );
}

const parseName = ChangeSchema.shape.name;

type Kind = 'plan' | Repair['kind'];

const RISKS: readonly NetworkRisk[] = ['cluster', 'server', 'none'];
const CLASSES: StorageClass[] = ['move', 'rewrite', 'settings'];
const CLASS_STYLE: Record<StorageClass, string> = {
  settings: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  rewrite: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  move: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
};

const RISK_STYLE: Record<NetworkRisk, string> = {
  none: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  server: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  cluster: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
};

function StartChange({ initial }: { initial?: Repair | undefined }) {
  const start = useProject((s) => s.startChange);
  const config = useProject((s) => s.config);
  const nodes = allNodes(config);
  const kinds = repairKinds(config);
  const [kind, setKind] = useState<Kind>(
    initial && kinds.includes(initial.kind) ? initial.kind : 'plan',
  );
  const [node, setNode] = useState(
    initial && nodes.some((n) => n.index === initial.node) ? initial.node : nodes[0]!.index,
  );
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const c = t.projects.change;
  const id = useId();
  const host = nodes.find((n) => n.index === node)?.hostname ?? '';
  const repair: Repair | undefined = kind === 'plan' ? undefined : { kind, node };
  const select =
    'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950';
  return (
    <>
      <QuickStart />
      <FormSection id="change-own" title={c.ownTitle}>
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const r = parseName.safeParse(
              name.trim() || (repair ? c.repairName(repair.kind, host) : ''),
            );
            if (!r.success) {
              setError(t.common.validationError(r.error.issues[0]?.message ?? ''));
              return;
            }
            start(r.data, repair);
          }}
        >
          <div className="flex flex-wrap items-end gap-3">
            <Segmented
              label={c.kindLabel}
              value={kind}
              options={(['plan', ...kinds] as Kind[]).map((k) => ({ value: k, label: c.kinds[k] }))}
              onChange={setKind}
            />
            {repair && (
              <label className="flex flex-col gap-1 text-sm font-medium">
                {c.serverLabel}
                <select
                  value={node}
                  onChange={(e) => setNode(Number(e.target.value))}
                  className={select}
                >
                  {nodes.map((n) => (
                    <option key={n.index} value={n.index}>
                      {n.hostname}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {repair && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {c.repairText[repair.kind]}
            </p>
          )}
          <label htmlFor={id} className="text-sm font-medium">
            {c.nameLabel}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={id}
              value={name}
              maxLength={80}
              placeholder={repair ? c.repairName(repair.kind, host) : c.namePlaceholder}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-hint`}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              className="min-w-64 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <Button type="submit" variant="primary">
              {c.start}
            </Button>
          </div>
          <p id={`${id}-hint`} className="text-xs text-slate-600 dark:text-slate-400">
            {error ?? c.nameHint}
          </p>
        </form>
      </FormSection>
    </>
  );
}

/** One click for the common planned changes: start, make the edit, open the setting. */
function QuickStart() {
  const config = useProject((s) => s.config);
  const start = useProject((s) => s.startChange);
  const updateCluster = useProject((s) => s.updateCluster);
  const updateMeta = useProject((s) => s.updateMeta);
  const t = useT();
  const c = t.projects.change;
  const n = config.cluster.nodeCount;
  // The server a change adds or removes: the next one, or the last one.
  const hostOf = (q: QuickChange) =>
    q === 'add-server'
      ? nodeInfo(config, n + 1).hostname
      : q === 'remove-server'
        ? nodeInfo(config, n).hostname
        : '';
  const run = (q: QuickChange) => {
    start(c.quickName[q](hostOf(q)));
    if (q === 'add-server') updateCluster({ nodeCount: n + 1 });
    if (q === 'remove-server') updateCluster({ nodeCount: n - 1 });
    if (q === 'upgrade') updateMeta({ pveVersion: 9 });
    if (q === 'qdevice') updateCluster({ qdevice: 'available' });
    const target = QUICK_CHANGE_FIELD[q];
    if (target.field) goToField(target.step, target.field, config.meta.mode);
  };
  return (
    <FormSection id="change-quick" title={c.quickTitle}>
      <div className="flex flex-wrap gap-2">
        {quickChanges(config).map((q) => (
          <Button key={q} onClick={() => run(q)}>
            {c.quick[q](hostOf(q))}
          </Button>
        ))}
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-400">{c.quickHint}</p>
    </FormSection>
  );
}

function OpenChange({
  onEditTarget,
  onFinished,
}: {
  onEditTarget: () => void;
  onFinished: (beforeName: string, result: LibraryResult) => void;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change)!;
  const state = useProject((s) => s.checklistState);
  const cancel = useProject((s) => s.cancelChange);
  const setMinutes = useProject((s) => s.setSafetyMinutes);
  const locale = useLocale();
  const dates = useDateLocale();
  const t = useT();
  const c = t.projects.change;
  const e = MESSAGES[locale].engine.change;
  const plan = useMemo(() => buildChangePlan(config, change, locale), [config, change, locale]);
  const date = new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const all = [...plan.before, ...plan.change, ...plan.after];
  const done = all.filter((s) => isDone(state, s.key)).length;
  const network = plan.items.flatMap((i) => (i.kind === 'network' ? [i] : []));
  const storage = plan.items.flatMap((i) => (i.kind === 'storage' ? [i] : []));
  /** New critical findings and warnings: the target is less safe than the cluster today. */
  const riskier = plan.rules.added.filter((f) => f.severity !== 'info');

  const stages = [
    { id: 'before', steps: plan.before, text: c.stages.before },
    { id: 'change', steps: plan.change, text: c.stages.change },
    { id: 'after', steps: plan.after, text: c.stages.after },
  ] as const;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm text-slate-600 dark:text-slate-400">
          {c.started(date.format(new Date(change.startedAt)))} · {c.progress(done, all.length)}
        </span>
        <Button icon={<Pencil className="h-4 w-4" />} onClick={onEditTarget}>
          {c.editTarget}
        </Button>
        <Button
          variant="primary"
          icon={<CircleCheck className="h-4 w-4" />}
          onClick={() => {
            if (!window.confirm(c.finishConfirm)) return;
            const name = c.beforeName(change.before.meta.name, change.name);
            onFinished(name, projectLibrary().finishChange(name));
          }}
        >
          {c.finish}
        </Button>
        <Button
          variant="ghost"
          icon={<Undo2 className="h-4 w-4" />}
          onClick={() => window.confirm(c.cancelConfirm) && cancel()}
        >
          {c.cancel}
        </Button>
      </div>

      {riskier.length > 0 && (
        <Banner
          tone={riskier.some((f) => f.severity === 'critical') ? 'error' : 'warning'}
          title={c.riskier}
        >
          <p>{c.riskierText}</p>
          <ul className="mt-1 list-disc pl-5">
            {riskier.map((f) => (
              <li key={f.ruleId}>
                <span className="font-medium">{f.title}</span> — {f.detail}
              </li>
            ))}
          </ul>
        </Banner>
      )}

      <FoldAll />

      <FormSection id="change-differs" title={c.differs}>
        <div>
          {plan.change.length === 0 && network.length === 0 && storage.length === 0 ? (
            plan.unplanned.length === 0 && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.nothing}</p>
            )
          ) : (
            <ul className="mt-1 list-disc pl-5 text-sm">
              {plan.change.map((s) => (
                <li key={s.key}>{s.title}</li>
              ))}
            </ul>
          )}
          {network.length > 0 && (
            <>
              <h3 className="mt-3 text-sm font-semibold">{c.network}</h3>
              {RISKS.filter((r) => network.some((n) => n.risk === r)).map((r) => (
                <div key={r} className="mt-2">
                  <p className="text-sm">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${RISK_STYLE[r]}`}>
                      {e.network.risk[r]}
                    </span>{' '}
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {e.network.riskHint[r]}{' '}
                      {r === 'server'
                        ? e.network.planned
                        : r === 'none'
                          ? e.network.plannedNone
                          : network.some((n) => n.risk === 'cluster' && n.change.area !== 'zone')
                            ? `${e.network.plannedCluster}${network.some((n) => n.change.area === 'zone') ? ` ${e.network.zonePending}` : ''}`
                            : e.network.pending}
                    </span>
                  </p>
                  {r === 'server' && (
                    <label className="mt-1 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      {e.network.minutesLabel}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={change.safetyMinutes ?? DEFAULT_SAFETY_MINUTES}
                        onChange={(ev) => setMinutes(Number(ev.target.value))}
                        className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  )}
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {network
                      .filter((n) => n.risk === r)
                      .map((n) => {
                        const text = e.network.describe(
                          n.change,
                          n.change.area === 'vlan'
                            ? t.common.labels.trafficRole[n.change.role]
                            : '',
                        );
                        return <li key={text}>{text}</li>;
                      })}
                  </ul>
                </div>
              ))}
            </>
          )}
          {storage.length > 0 && (
            <>
              <h3 className="mt-3 text-sm font-semibold">{c.storage}</h3>
              {CLASSES.filter((k) => storage.some((s) => s.class === k)).map((k) => (
                <div key={k} className="mt-2">
                  <p className="text-sm">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${CLASS_STYLE[k]}`}>
                      {e.storage.cls[k]}
                    </span>{' '}
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {e.storage.clsHint[k]}
                    </span>
                  </p>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {storage
                      .filter((s) => s.class === k)
                      .map((s) => {
                        const text = e.storage.describe(s.change, t.common.labels.primaryStorage);
                        return (
                          <li key={text}>
                            {text}
                            <span className="block text-xs text-slate-600 dark:text-slate-400">
                              {e.storage.planned}
                            </span>
                            {s.space && (
                              <span
                                className={`block text-xs ${s.space.state === 'over' ? 'font-medium text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-400'}`}
                              >
                                {e.storage.space(s.space, formatTb)}
                              </span>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                </div>
              ))}
            </>
          )}
          {plan.order.length > 0 && (
            <>
              <h3 className="mt-3 text-sm font-semibold">{c.order}</h3>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {plan.order.map((l) => (
                  <li key={l.id}>
                    {l.count}× {l.item}
                  </li>
                ))}
              </ul>
            </>
          )}
          {(plan.rules.added.length > 0 || plan.rules.resolved.length > 0) && (
            <>
              <h3 className="mt-3 text-sm font-semibold">{c.rules}</h3>
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {plan.rules.added.map((f) => (
                  <RuleLine key={`+${f.ruleId}`} finding={f} tag={c.rulesNew} />
                ))}
                {plan.rules.resolved.map((f) => (
                  <RuleLine key={`-${f.ruleId}`} finding={f} tag={c.rulesResolved} resolved />
                ))}
              </ul>
            </>
          )}
          {plan.unplanned.length > 0 && (
            <>
              <h3 className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-amber-800 dark:text-amber-300">
                <CircleAlert className="h-4 w-4" aria-hidden />
                {c.unplanned}
              </h3>
              <ul className="mt-1 list-disc pl-5 text-sm text-slate-700 dark:text-slate-300">
                {plan.unplanned.map((a) => (
                  <li key={a}>{e.unplanned[a]}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </FormSection>

      {stages.map((s, i) => (
        <section
          key={s.id}
          aria-labelledby={`change-${s.id}`}
          className="flex scroll-mt-20 flex-col gap-3"
        >
          <div>
            <h2 id={`change-${s.id}`} className="text-lg font-semibold tracking-tight">
              {i + 1}. {s.text.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{s.text.intro}</p>
          </div>
          <PlanSteps steps={s.steps} level={3} />
        </section>
      ))}
    </>
  );
}

function RuleLine({
  finding,
  tag,
  resolved,
}: {
  finding: Finding;
  tag: string;
  resolved?: boolean;
}) {
  const t = useT();
  const style = SEVERITY_STYLE[finding.severity];
  const Icon = style.icon;
  return (
    <li className="flex items-start gap-2">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${resolved ? 'text-slate-400' : style.text}`}
        aria-hidden
      />
      <span className={resolved ? 'text-slate-600 line-through dark:text-slate-400' : ''}>
        <span className="sr-only">{t.common.labels.severity[finding.severity]}: </span>
        {finding.title}
      </span>
      <span className="ml-auto shrink-0 rounded bg-slate-500/10 px-1.5 text-xs text-slate-700 dark:text-slate-300">
        {tag}
      </span>
    </li>
  );
}
