// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { orderDocument, orderHead } from './orderDocument.ts';
import { fileFor } from './scriptFor.ts';
import { leftToOrder } from '../lib/orderOfChange.ts';
import { localDay } from '../lib/routines.ts';
import type { Locale } from '../i18n/types.ts';
import { describedProject } from './asBuilt.ts';
import { buildReport } from './report/build.ts';
import type { Brand } from './report/brand.ts';
import { reportMarkdown } from './report/markdown.ts';
import { picturesIn } from './report/model.ts';
import { exportTopologySvg } from './topologySvg.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { APP_NAME } from '../lib/appInfo.ts';
import { billOfMaterials, bomCsv } from './billOfMaterials.ts';
import { changePicture } from './changePicture.ts';
import { changePlanFor, blockerText, buildChangePlan } from './changePlan.ts';
import type { ZipEntry } from '../lib/zip.ts';
import { serializeProject, projectFileName } from '../model/projectFile.ts';
import type { Change, ProjectData, ReportLevel } from '../model/schema.ts';
import { COLLECTOR_FILENAME, COLLECTOR_SCRIPT } from './collectorScript.ts';
import { buildDeploymentPlan, type PlanStep } from './deploymentPlan.ts';
import { exportMarkdown, fileSlug, stepLines } from './markdownExport.ts';
import { planNetwork } from './networkGenerator.ts';

/**
 * Every file of the plan for “Download all files” (PLAN.md v1.5 item 5), in one folder
 * named after the project, ordered like the plan:
 *
 *   README.md                 the plan (Markdown, with all files)
 *   bill-of-materials.csv     what to order (counts and reasons)
 *   topology.svg              the topology diagram, light colours for print
 *   overview.svg              the picture of the overview, in plain words
 *   <project>.json            the project file, to open it again in StrataProx
 *   emergency.md              the emergency sheet
 *   strataprox-collect.sh     the collector
 *   1-prepare/                answer files and other files of the Prepare stage
 *   2-servers/<host>/         the setup script and files of each server
 *   3-cluster/                the cluster & storage script and cluster-wide files
 *
 * Of a cluster that is in use, the files describe how it runs, and none sets it up again:
 *
 *   README.md                 what the files are, and that a change is open
 *   documentation.md          the complete documentation, without setup
 *   network/                  addresses and switch ports
 *   change/                   the open change: its plan, its files, what to order, and the
 *                             setup script of a server that is new or installed again
 */
export function exportFiles(
  project: ProjectData,
  {
    locale = 'en',
    now = new Date(),
    brand = null,
    name = project.config.meta.name,
    whose = '',
  }: {
    locale?: Locale;
    now?: Date;
    brand?: Brand | null;
    /** With the customer in front, where there is one: two such folders soon lie side by side. */
    name?: string;
    /** The customer, for the scripts. */
    whose?: string;
  } = {},
): ZipEntry[] {
  const documented = describedProject(project);
  // What is described: the design, or the cluster as it runs while a change is open.
  const { config } = documented;
  const plan = planNetwork(config, undefined, locale);
  const dp = buildDeploymentPlan(config, plan, locale, documented.servers, false, whose);
  const root = fileSlug(name);
  const out: ZipEntry[] = [];
  const add = (path: string, data: string, executable = false) => {
    // Two steps can carry the same file; keep it once.
    if (!out.some((e) => e.path === `${root}/${path}`))
      out.push({ path: `${root}/${path}`, data: fileFor(path, data, whose, locale), executable }); // prettier-ignore
  };
  const stepFiles = (dir: string, steps: PlanStep[]) => {
    for (const s of steps)
      for (const f of s.files) add(`${dir}/${f.download}`, f.code, f.download.endsWith('.sh'));
  };

  const documentOf = (level: ReportLevel, chapters = config.report.chapters) =>
    buildReport(
      { ...documented, config: { ...config, report: { ...config.report, level, chapters } } },
      { locale, now, brand },
    ).report;
  const inUse = isInUse(project);

  if (inUse) add('README.md', readme(project, locale, now, name));
  else
    add(
      'README.md',
      exportMarkdown({ ...documented, whose }, { now, locale, brand, includeFiles: true }),
    );
  add(projectFileName(name), serializeProject(project, now));
  // The same for everybody: with a name of its own in it, it would name a file that is not there.
  out.push({ path: `${root}/${COLLECTOR_FILENAME}`, data: COLLECTOR_SCRIPT, executable: true });
  // Needed when something is broken, also without the app.
  add('emergency.md', reportMarkdown(documentOf('emergency')));
  add('overview.svg', documentOf('overview').diagram);
  // Which guests run is true for the day of the read only.
  const readDay = (servers: ProjectData['servers']) => {
    const at = Object.values(servers).map((f) => f.collectedAt).sort().at(-1); // prettier-ignore
    return at ? ` (${at.slice(0, 10)})` : '';
  };
  // The drawing says whose it is: two such files soon lie side by side.
  add('topology.svg', exportTopologySvg({ ...config, meta: { ...config.meta, name: `${name}${readDay(documented.servers)}` } }, plan, locale, documented.servers)); // prettier-ignore

  if (inUse) {
    const { chapters } = config.report;
    const full = { ...chapters.full, setup: false, files: false };
    const document = documentOf('full', { ...chapters, full });
    add('documentation.md', reportMarkdown(document));
    for (const p of picturesIn(document)) add(p.file, p.svg);
    // Lists of the network; what the servers are installed with stays out.
    for (const s of dp.prepare)
      for (const x of s.files.filter((y) => y.download.endsWith('.csv')))
        add(`network/${x.download}`, x.code);
    if (project.change) changeFiles(project, project.change, locale, add, whose);
    return out;
  }

  add('bill-of-materials.csv', bomCsv(billOfMaterials(config, plan, locale), locale));
  stepFiles('1-prepare', dp.prepare);

  dp.nodes.forEach((n, i) => {
    const script = dp.scripts[i];
    if (script) add(`2-servers/${n.hostname}/${script.filename}`, script.code, true);
    stepFiles(`2-servers/${n.hostname}`, dp.perNode[i] ?? []);
  });

  add(`3-cluster/${dp.clusterScript.filename}`, dp.clusterScript.code, true);
  if (dp.pbsScript) add(`3-cluster/${dp.pbsScript.filename}`, dp.pbsScript.code, true);
  stepFiles('3-cluster', dp.cluster);
  stepFiles('5-operate', dp.operate);
  return out;
}

/** Read from servers in use, set up already, or changed while it runs: nothing may set it up again. */
export const isInUse = ({
  config,
  change,
  deployed,
}: Pick<ProjectData, 'config' | 'change' | 'deployed'>): boolean =>
  config.meta.running === true ||
  change !== undefined ||
  deployed?.complete === true ||
  config.meta.kept !== undefined;

/** What the files of a cluster in use are. */
function readme({ change }: ProjectData, locale: Locale, now: Date, name: string): string {
  const t = MESSAGES[locale].engine.markdown.inUse;
  return [
    `# ${name}`,
    t.generated(APP_NAME, localDay(now)),
    `> ${t.noSetup}`,
    ...(change ? [`> **${t.change(change.name)}** ${t.changeText}`] : []),
    [
      '- `documentation.md`: ' + t.files.documentation,
      '- `emergency.md`: ' + t.files.emergency,
      '- `overview.svg`, `topology.svg`: ' + t.files.pictures,
      '- `network/`: ' + t.files.network,
      ...(change ? ['- `change/`: ' + t.files.change] : []),
      `- \`${COLLECTOR_FILENAME}\`: ${t.files.collector}`,
      `- \`${projectFileName(name)}\`: ${t.files.project}`,
    ].join('\n'),
    '',
  ].join('\n\n');
}

/** The open change: its plan with the ticks, and the files its steps need. */
function changeFiles(
  { config, checklistState, servers, backupServer, guests }: ProjectData,
  change: Change,
  locale: Locale,
  add: (path: string, data: string, executable?: boolean) => void,
  whose: string,
): void {
  const M = MESSAGES[locale];
  const c = M.projects.change;
  const t = M.engine.markdown.inUse;
  const plan = changePlanFor(buildChangePlan(config, change, locale, servers, backupServer, guests), whose, locale); // prettier-ignore
  const out = [
    `# ${config.meta.name}: ${change.name}`,
    '',
    ...(whose ? [M.engine.script.forWhom(whose), ''] : []),
    `> ${t.changePlan}`,
    '',
  ];
  for (const b of plan.blockers) {
    const { text, ways } = blockerText(b, locale);
    const { title, wayOut } = M.engine.change.blocked;
    out.push(`## ${title}`, '', text, '', `${wayOut}:`, '', ...ways.map((w) => `- ${w}`), '');
  }
  if (plan.unplanned.length > 0)
    out.push(
      `## ${c.unplanned}`,
      '',
      ...plan.unplanned.map((a) => `- ${M.engine.change.unplanned[a]}`),
      '',
    );
  // Whoever gets only the files has to see them as well (round 30).
  const riskier = plan.rules.added.filter((f) => f.severity !== 'info');
  if (riskier.length > 0)
    out.push(`## ${c.riskier}`, '', c.riskierText, '', ...riskier.map((f) => `- **${f.title}** ${f.detail}`), ''); // prettier-ignore
  const { facts } = changePicture(change.before, config, plan.items, change, locale, plan.change, servers, change.guests && { before: change.guests, after: guests }); // prettier-ignore
  if (facts.length > 0)
    out.push(
      `## ${c.differs}`,
      '',
      ...facts.map((f) => `- ${f.group}, ${f.label}: ${f.from ?? '–'} → ${f.to ?? '–'}`),
      '',
    );
  const target = buildDeploymentPlan(
    config,
    planNetwork(config, undefined, locale),
    locale,
    servers,
    false,
    whose,
  );
  const setups = new Set(target.scripts.map((s) => s.filename));
  const isSetup = (file: string) => setups.has(file);
  for (const stage of ['before', 'change', 'after'] as const) {
    if (plan[stage].length === 0) continue;
    out.push(`## ${c.stages[stage].title}`, '', c.stages[stage].intro, '');
    out.push(...stepLines(plan[stage], checklistState, locale));
    for (const s of plan[stage])
      for (const f of s.files)
        // The scripts of new servers get a folder each, below.
        if (!isSetup(f.download)) add(`change/${f.download}`, f.code, f.download.endsWith('.sh'));
  }
  add('change/change-plan.md', `${out.join('\n').trimEnd()}\n`);
  const order = leftToOrder(change, { config, servers, guests }, locale, true);
  if (order.length > 0)
    add('change/order.csv', bomCsv(order, locale, orderHead(orderDocument(config, order, locale)), config.order)); // prettier-ignore

  // Only for servers that are not in use yet, or are installed again after a failure. By
  // number, as the plan counts them: one that only gets another name stays in use.
  if (plan.blockers.length > 0) return;
  const fresh = new Set(plan.items.flatMap((i) => (i.kind === 'add-server' ? [i.index] : [])));
  if (change.repair?.kind === 'server') fresh.add(change.repair.node);
  target.nodes.forEach((n, i) => {
    const script = target.scripts[i];
    if (script && fresh.has(n.index))
      add(`change/${n.hostname}/${script.filename}`, script.code, true);
  });
}

export function zipFileName(name: string): string {
  return `${fileSlug(name)}.zip`;
}
