import type { Locale } from '../i18n/types.ts';
import { documentProject } from './report/documentProject.ts';
import { buildReport } from './report/build.ts';
import { reportMarkdown } from './report/markdown.ts';
import { exportTopologySvg } from './topologySvg.ts';
import { billOfMaterials, bomCsv } from './billOfMaterials.ts';
import type { ZipEntry } from '../lib/zip.ts';
import { serializeProject, projectFileName } from '../model/projectFile.ts';
import type { ProjectData, ReportLevel } from '../model/schema.ts';
import { COLLECTOR_FILENAME, COLLECTOR_SCRIPT } from './collectorScript.ts';
import { buildDeploymentPlan, type PlanStep } from './deploymentPlan.ts';
import { exportMarkdown, fileSlug } from './markdownExport.ts';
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
 */
export function exportFiles(
  project: ProjectData,
  { locale = 'en', now = new Date() }: { locale?: Locale; now?: Date } = {},
): ZipEntry[] {
  const { config } = project;
  const plan = planNetwork(config, undefined, locale);
  const dp = buildDeploymentPlan(config, plan, locale, project.servers);
  const root = fileSlug(config.meta.name);
  const out: ZipEntry[] = [];
  const add = (path: string, data: string, executable = false) => {
    // Two steps can carry the same file; keep it once.
    if (!out.some((e) => e.path === `${root}/${path}`))
      out.push({ path: `${root}/${path}`, data, executable });
  };
  const stepFiles = (dir: string, steps: PlanStep[]) => {
    for (const s of steps)
      for (const f of s.files) add(`${dir}/${f.download}`, f.code, f.download.endsWith('.sh'));
  };

  add('README.md', exportMarkdown(project, { now, locale, includeFiles: true }));
  add(projectFileName(config.meta.name), serializeProject(project, now));
  add(COLLECTOR_FILENAME, COLLECTOR_SCRIPT, true);
  add('bill-of-materials.csv', bomCsv(billOfMaterials(config, plan, locale), locale));
  // Needed when something is broken, also without the app.
  const documented = documentProject(project);
  const documentOf = (level: ReportLevel) =>
    buildReport(
      { ...documented, config: { ...documented.config, report: { ...config.report, level } } },
      { locale, now },
    ).report;
  add('emergency.md', reportMarkdown(documentOf('emergency')));
  add('overview.svg', documentOf('overview').diagram);
  add('topology.svg', exportTopologySvg(config, plan, locale, project.servers));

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

export function zipFileName(name: string): string {
  return `${fileSlug(name)}.zip`;
}
