import { builtConfig } from './asBuilt.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';
import { buildDeploymentPlan, planProgress } from './deploymentPlan.ts';
import { haReadiness } from './haReadiness.ts';
import { planNetwork } from './networkGenerator.ts';
import { evaluate } from './rulesEngine.ts';
import { addressFacts, summaryFacts } from './summaryFacts.ts';
import { whatChanged } from './whatChanged.ts';

/**
 * Key numbers of two projects side by side (PLAN.md v1.5 item 6): health first, then the
 * summary facts, matched by group and label so a fact only one of them has still shows.
 */

export interface CompareRow {
  label: string;
  a: string | null;
  b: string | null;
  differs: boolean;
}

export interface CompareGroup {
  title: string;
  rows: CompareRow[];
}

type Facts = { title: string; facts: [string, string][] }[];

function keyNumbers(project: ProjectData, locale: Locale): Facts {
  const M = MESSAGES[locale];
  const t = M.projects.compareView;
  const { config, riskAcceptances, checklistState, servers } = project;
  const plan = planNetwork(config);
  const evaluation = evaluate(
    builtConfig(config, project),
    riskAcceptances,
    undefined,
    locale,
    servers,
    project.guests,
    project.moves,
  );
  const ha = haReadiness(config, plan.derived, evaluation, locale);
  const progress = planProgress(buildDeploymentPlan(config, plan, locale, servers), checklistState);
  const c = evaluation.counts;
  return [
    {
      title: t.health,
      facts: [
        [t.score, `${evaluation.score}/100`],
        [t.findings, `${c.critical} · ${c.warning} · ${c.info}`],
        [t.ha, ha.label],
        // Nobody carries out the plan of a cluster that is there.
        ...(config.meta.running
          ? []
          : [[t.steps, t.stepsDone(progress.done, progress.total)] as [string, string]]),
      ],
    },
    ...summaryFacts(config, plan, locale),
    addressFacts(config, locale),
  ];
}

export function compareProjects(
  a: ProjectData | null,
  b: ProjectData | null,
  locale: Locale = 'en',
): CompareGroup[] {
  const left = a ? keyNumbers(a, locale) : [];
  const right = b ? keyNumbers(b, locale) : [];
  const titles = [...new Set([...left, ...right].map((g) => g.title))];
  const groups = titles.map((title) => {
    const la = new Map(left.find((g) => g.title === title)?.facts ?? []);
    const lb = new Map(right.find((g) => g.title === title)?.facts ?? []);
    const labels = [...new Set([...la.keys(), ...lb.keys()])];
    return {
      title,
      rows: labels.map((label) => {
        const va = la.get(label) ?? null;
        const vb = lb.get(label) ?? null;
        return { label, a: va, b: vb, differs: va !== vb };
      }),
    };
  });
  if (!a || !b) return groups;
  // The key numbers name what matters; this names whatever else is not the same.
  const M = MESSAGES[locale];
  const w = M.projects.whatChanged;
  const rows = whatChanged(a, b, M).map((c) => ({
    label: c.label,
    ...{ a: c.from || w.differs, b: c.to || w.differs, differs: true },
  }));
  return rows.length > 0 ? [...groups, { title: w.every, rows }] : groups;
}
