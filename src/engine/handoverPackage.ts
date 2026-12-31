import { localDay } from '../lib/routines.ts';
import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { APP_NAME } from '../lib/appInfo.ts';
import type { ZipEntry } from '../lib/zip.ts';
import { projectFileName, serializeProject } from '../model/projectFile.ts';
import type { ProjectData, ReportChapter, ReportLevel } from '../model/schema.ts';
import { buildDeploymentPlan, type PlanStep } from './deploymentPlan.ts';
import { isInUse } from './exportBundle.ts';
import { fileSlug } from './markdownExport.ts';
import { planNetwork } from './networkGenerator.ts';
import { buildReport, chaptersOf, chapterTitle } from './report/build.ts';
import { describedProject } from './asBuilt.ts';
import type { Brand } from './report/brand.ts';
import { reportDocx, type DocxPicture } from './report/docx.ts';
import { picturesIn } from './report/model.ts';
import type { Report } from './report/model.ts';

type Options = { locale: Locale; now?: Date; brand?: Brand | null };

/** A document of the project; `chapters` over what is chosen on the Documentation page. */
function documentOf(
  project: ProjectData,
  level: ReportLevel,
  chapters: Partial<Record<ReportChapter, boolean>>,
  { locale, now = new Date(), brand = null }: Options,
): Report {
  const p = describedProject(project);
  const { report } = p.config;
  const chosen = { ...report.chapters, [level]: { ...report.chapters[level], ...chapters } };
  const config = { ...p.config, report: { ...report, level, chapters: chosen } };
  return buildReport({ ...p, config }, { locale, now, brand }).report;
}

/** The handover record as a document of its own, to print and sign. */
export function handoverRecord(project: ProjectData, options: Options): Report {
  // The overview, as it is short: no table of contents.
  const only = Object.fromEntries(chaptersOf('overview').map((c) => [c, c === 'handover']));
  const report = documentOf(project, 'overview', only, options);
  const running = describedProject(project).config.meta.running === true;
  // What is not as it should be is in its open points.
  const chapters = report.chapters.filter((c) => c.id !== 'state');
  return {
    ...report,
    chapters,
    subtitle: chapterTitle('handover', running, options.locale),
    intro: [],
  };
}

/**
 * What the new team gets, in one folder: every document as Word, the emergency sheet to print,
 * the record to sign, the project file, the network as tables and the configuration files.
 * No script: whoever takes over a cluster in use must not find one that sets it up again.
 */
export async function handoverPackage(
  project: ProjectData,
  {
    locale,
    now = new Date(),
    brand = null,
    picture,
  }: Options & {
    /** Draws a picture for Word; the browser does that. */
    picture: (svg: string) => Promise<DocxPicture>;
  },
): Promise<ZipEntry[]> {
  const t = MESSAGES[locale].engine.markdown.package;
  const { config, servers } = describedProject(project);
  const root = `${fileSlug(config.meta.name)}-${t.folder}`;
  const out: ZipEntry[] = [];
  const add = (path: string, data: ZipEntry['data']) => {
    if (!out.some((e) => e.path === `${root}/${path}`)) out.push({ path: `${root}/${path}`, data });
  };

  // The record is a document of its own here; the scripts of the setup have done their work.
  const documents: [keyof typeof t.files, Report][] = [
    ['overview', documentOf(project, 'overview', { handover: false }, { locale, now, brand })],
    ['design', documentOf(project, 'design', { handover: false }, { locale, now, brand })],
    [
      'full',
      documentOf(project, 'full', { handover: false, files: false }, { locale, now, brand }),
    ],
    ['emergency', documentOf(project, 'emergency', {}, { locale, now, brand })],
    ['record', handoverRecord(project, { locale, now, brand })],
  ];
  const plan = planNetwork(config, undefined, locale);
  const dp = buildDeploymentPlan(config, plan, locale, servers);
  const tables = dp.prepare.flatMap((s) => s.files.filter((f) => f.download.endsWith('.csv')));
  // Neither a script nor the template of a file that holds a password.
  const files = (steps: PlanStep[]) =>
    isInUse(project)
      ? []
      : steps.flatMap((s) => s.files.filter((f) => !/\.sh$|\.priv\./.test(f.download)));

  const pictures = new Map<string, DocxPicture>();
  const words: [string, Uint8Array][] = [];
  for (const [id, report] of documents) {
    const shows = report.chapters.some((c) => c.blocks.some((b) => b.kind === 'diagram'));
    if (shows && !pictures.has(report.diagram))
      pictures.set(report.diagram, await picture(report.diagram));
    for (const { svg } of picturesIn(report))
      if (!pictures.has(svg)) pictures.set(svg, await picture(svg));
    const main = shows ? { picture: pictures.get(report.diagram)! } : {};
    words.push([`${t.files[id]}.docx`, reportDocx(report, { ...main, drawn: pictures, now })]);
  }
  const configuration = [
    ...dp.nodes.flatMap((n, i) =>
      files(dp.perNode[i] ?? []).map((f) => [`${n.hostname}/${f.download}`, f.code] as const),
    ),
    ...files(dp.cluster).map((f) => [f.download, f.code] as const),
  ];

  const file = projectFileName(config.meta.name);
  const line = (name: string, what: string) => `- ${name}: ${what}`;
  add(
    `${t.readme}.txt`,
    [
      config.meta.name,
      t.generated(APP_NAME, localDay(now)),
      '',
      ...documents.map(([id]) => line(`${t.files[id]}.docx`, t.what[id])),
      line(file, t.what.project),
      ...(tables.length ? [line(`${t.network}/`, t.what.network)] : []),
      ...(configuration.length ? [line(`${t.configuration}/`, t.what.configuration)] : []),
      '',
      ...(project.change ? [t.change(project.change.name), ''] : []),
      t.signed,
      t.passwords,
      '',
    ].join('\r\n'),
  );
  for (const [path, data] of words) add(path, data);
  add(file, serializeProject(project, now));
  for (const f of tables) add(`${t.network}/${f.download}`, f.code);
  for (const [path, code] of configuration) add(`${t.configuration}/${path}`, code);
  return out;
}

export const packageName = (name: string, locale: Locale): string =>
  `${fileSlug(name)}-${MESSAGES[locale].engine.markdown.package.folder}.zip`;
