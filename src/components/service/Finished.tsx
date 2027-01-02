// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, Check, CircleAlert, Clock } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { isDone, type PlanStep } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { goToStep } from '../../lib/goToStep.ts';
import { openPage } from '../../lib/hashNav.ts';
import type { OutputTab } from '../../lib/routes.ts';
import { FILED, onceSteps } from '../../lib/handover.ts';
import { goToPart } from '../../lib/places.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

const SHOWN = 6;

/**
 * After the deployment has ended: it stays, so that nobody takes the empty page for a loss and
 * starts over. What is there, what is still open, and what can wait.
 */
export function Finished({ children }: { children: ReactNode }) {
  const t = useT().service.deploy.finished;
  const dates = useDateLocale();
  const deployed = useProject((s) => s.deployed)!;
  const ticks = useProject((s) => s.checklistState);
  const name = useProject((s) => s.config.cluster.clusterName);
  const plan = useDeploymentPlan();
  // Ended early, starting again is a likely next thing; otherwise nobody should do it by mistake.
  const [again, setAgain] = useState(!deployed.complete);
  const alone = plan.nodes.length === 1;
  const left = plan.cluster.filter((s) => s.kind !== 'check' && !isDone(ticks, s.key));
  const once = onceSteps(plan).filter((s) => !isDone(ticks, s.key));
  const later = [
    ...[...plan.perNode.flat(), ...plan.cluster].filter((s) => s.kind === 'check'),
    ...plan.verify,
  ]
    .filter((s) => !isDone(ticks, s.key))
    // The same check of each server is named once.
    .filter((s, i, all) => all.findIndex((x) => x.id === s.id) === i);
  const at = new Date(deployed.at).toLocaleString(dates, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  // Without disks for them, nobody can put a VM on it.
  const storage = left.some((s) => s.phase === 'storage');
  const ready = deployed.complete && !storage;
  const handedOver = isDone(ticks, FILED);
  const go = (tab: OutputTab, s: PlanStep) => goToStep(tab, s.key);
  return (
    <>
      <section
        aria-labelledby="deploy-finished"
        className={`flex flex-col gap-4 rounded-md border-l-4 p-5 ${ready ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500' : 'border-amber-500 bg-amber-50 dark:bg-amber-500/10'}`}
      >
        <div>
          <h2 id="deploy-finished" className="text-xl font-semibold">
            {deployed.complete ? (alone ? t.titleAlone : t.title(name)) : t.early}
          </h2>
          <p className="mt-1 text-sm">
            {t.at(at)} {ready ? t.ready : storage ? t.noStorage : t.earlyText}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* The plan goes on: with what is left, then its tests, and at last the handover. */}
          {!handedOver && (
            <Button
              variant="primary"
              icon={<ArrowRight className="h-4 w-4" aria-hidden />}
              onClick={() =>
                openPage({
                  view: 'output',
                  tab: left.length > 0 ? 'cluster' : later.length > 0 ? 'verify' : 'export',
                })
              }
            >
              {left.length > 0 ? t.goOn : later.length > 0 ? t.goVerify : t.goHandover}
            </Button>
          )}
          {ready && (
            <Button
              variant={handedOver ? 'primary' : 'secondary'}
              onClick={() => openPage({ view: 'guests' })}
            >
              {t.firstVm}
            </Button>
          )}
          <Button onClick={() => openPage({ view: 'operation' })}>{t.toOperation}</Button>
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <Group
          icon={left.length + once.length > 0 ? CircleAlert : Check}
          title={left.length + once.length > 0 ? t.open(left.length + once.length) : t.nothingOpen}
          text={left.length + once.length > 0 ? t.openText : ''}
          steps={[...left, ...once]}
          onGo={(s) => (once.includes(s) ? goToPart('op-once') : go('cluster', s))}
          more={t.more}
        />
        <Group
          icon={Clock}
          title={t.later(later.length)}
          text={later.length > 0 ? t.laterText : ''}
          steps={later}
          onGo={(s) => go('verify', s)}
          more={t.more}
        />
      </div>
      <details className="text-sm" open={again} onToggle={(e) => setAgain(e.currentTarget.open)}>
        <summary className="cursor-pointer font-medium">{t.again}</summary>
        <p className="mt-2 max-w-prose">{t.againText}</p>
        {again && <div className="mt-3 flex flex-col gap-4">{children}</div>}
      </details>
    </>
  );
}

function Group({
  icon: Icon,
  title,
  text,
  steps,
  onGo,
  more,
}: {
  icon: typeof Check;
  title: string;
  text: string;
  steps: PlanStep[];
  onGo: (step: PlanStep) => void;
  more: (n: number) => string;
}) {
  return (
    <section className="flex flex-col gap-2 bg-white dark:bg-slate-900 rounded-md border border-slate-300 p-4 text-sm dark:border-slate-700">
      <h3 className="flex items-center gap-2 font-semibold">
        <Icon className="h-4 w-4 shrink-0" aria-hidden />
        {title}
      </h3>
      {text && <p className="text-slate-600 dark:text-slate-400">{text}</p>}
      <ul className="flex flex-col gap-1">
        {steps.slice(0, SHOWN).map((s) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => onGo(s)}
              className="cursor-pointer text-left font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {s.title}
            </button>
          </li>
        ))}
        {steps.length > SHOWN && <li>{more(steps.length - SHOWN)}</li>}
      </ul>
    </section>
  );
}
