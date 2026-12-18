import { Check, CircleHelp, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { readCollectorFile } from '../../engine/collector.ts';
import { COLLECTOR_FILENAME, COLLECTOR_SCRIPT } from '../../engine/collectorScript.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { matchNode } from '../../engine/serverImport.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { checkCommand, verifyServers, type CheckLine } from '../../engine/verifyServers.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { CollectorInput, type CollectorText } from '../wizard/CollectorInput.tsx';

const ICON = {
  pass: { icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  fail: { icon: X, className: 'text-red-600 dark:text-red-400' },
  unknown: { icon: CircleHelp, className: 'text-slate-500 dark:text-slate-400' },
} as const;

function Lines({ lines }: { lines: CheckLine[] }) {
  const c = useT().output.check;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {lines.map((l, i) => {
        const { icon: Icon, className } = ICON[l.state];
        return (
          <li key={i} className="flex items-start gap-2">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-hidden />
            <span className="sr-only">{c.state[l.state]}: </span>
            <span className="break-words">{l.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Check the setup by reading the servers again (PLAN.md v1.5 item 3): the collector command
 * with every planned address, the read, what passes and fails, and ticking the steps it proves.
 */
export function CheckPanel() {
  const t = useT();
  const c = t.output.check;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const state = useProject((s) => s.checklistState);
  const storeServer = useProject((s) => s.storeServer);
  const setStep = useProject((s) => s.setChecklistStep);
  const network = useNetworkPlan();
  const plan = useDeploymentPlan();
  const [messages, setMessages] = useState<CheckLine[]>([]);
  const report = useMemo(
    () => verifyServers(config, network, servers, locale),
    [config, network, servers, locale],
  );

  const titles = useMemo(() => {
    const m = new Map<string, string>();
    plan.prepare.concat(plan.cluster, plan.verify).forEach((s) => m.set(s.key, s.title));
    plan.perNode.forEach((steps, i) =>
      steps.forEach((s) => {
        const host = plan.nodes[i]!.hostname;
        m.set(s.key, s.title.includes(host) ? s.title : `${s.title} (${host})`);
      }),
    );
    return m;
  }, [plan]);
  const tickable = report.passing.filter((k) => titles.has(k) && !isDone(state, k));
  const failing = report.failing.filter((k) => titles.has(k));

  const load = (items: CollectorText[]) => {
    const out: CheckLine[] = [];
    for (const { source, text } of items)
      for (const { host, parse } of readCollectorFile(text)) {
        const name = host || source;
        if (!parse.ok) {
          const e = t.wizard.inventory.errors;
          const why =
            parse.error === 'unreachable' ? e.unreachable(parse.detail ?? '') : e[parse.error];
          out.push({ state: 'fail', text: `${name}: ${why}` });
          continue;
        }
        const node = matchNode(config, parse.value);
        if (node === null) {
          out.push({ state: 'fail', text: c.unmatched(parse.value.host) });
          continue;
        }
        storeServer(node, parse.value);
        out.push({
          state: 'pass',
          text: c.loaded(parse.value.host, plan.nodes[node - 1]?.hostname ?? ''),
        });
      }
    setMessages(out);
  };

  const read = report.servers.filter((s) => s.collectedAt);
  return (
    <section
      aria-labelledby="check-title"
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <div>
        <h2 id="check-title" className="text-sm font-semibold">
          {c.title}
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {c.intro}
        </p>
      </div>
      <Commands text={checkCommand(config, network, COLLECTOR_FILENAME)} />
      <CodeBlock
        title={t.wizard.inventory.script}
        description={c.scriptHint}
        code={COLLECTOR_SCRIPT}
        filename={COLLECTOR_FILENAME}
        foldable
      />
      <CollectorInput onLoad={load} />
      <div aria-live="polite">{messages.length > 0 && <Lines lines={messages} />}</div>

      {read.length > 0 && (
        <>
          {report.cluster.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">{c.cluster}</h3>
              <Lines lines={report.cluster} />
            </div>
          )}
          {report.servers.map((s) => (
            <div key={s.node.index} className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">
                <span className="font-mono">{s.node.hostname}</span>
                <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-400">
                  {s.collectedAt
                    ? c.readAt(new Date(s.collectedAt).toLocaleString(locale))
                    : c.notRead}
                </span>
              </h3>
              {s.lines.length > 0 && <Lines lines={s.lines} />}
            </div>
          ))}
          {failing.length > 0 && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300">
              {c.failing(failing.map((k) => titles.get(k)!).join(' · '))}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={tickable.length === 0}
              onClick={() => tickable.forEach((k) => setStep(k, true))}
            >
              {c.tick(tickable.length)}
            </Button>
            {tickable.length === 0 && report.passing.some((k) => titles.has(k)) && (
              <span className="text-sm text-slate-600 dark:text-slate-400">{c.allTicked}</span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
