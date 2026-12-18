import { FileArchive, FileJson, FileText, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { exportFiles, zipFileName } from '../../engine/exportBundle.ts';
import { exportMarkdown, markdownFileName } from '../../engine/markdownExport.ts';
import { LOCALES, LOCALE_LABEL, useLocale, useT, type Locale } from '../../i18n/index.ts';
import { downloadBytes, downloadText } from '../../lib/download.ts';
import { printPlan, setPrintOptions } from '../../lib/printing.ts';
import { createZip } from '../../lib/zip.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ShareCard } from './ShareCard.tsx';

/**
 * Export stage (PLAN.md v1.5 item 5): the plan as Markdown or PDF in its own order, all
 * files as a ZIP, and the project file. The document language defaults to the UI's.
 */
export function ExportPanel() {
  const config = useProject((s) => s.config);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const checklistState = useProject((s) => s.checklistState);
  const servers = useProject((s) => s.servers);
  const ui = useLocale();
  const [chosen, setChosen] = useState<Locale | null>(null);
  const locale = chosen ?? ui;
  const [includeFiles, setIncludeFiles] = useState(true);
  const t = useT();
  const e = t.output.export;

  // The PDF is printed by the app shell; tell it what this panel chose.
  useEffect(() => setPrintOptions({ locale: chosen, files: includeFiles }), [chosen, includeFiles]);

  const project = useMemo(
    () => ({ config, riskAcceptances, checklistState, servers }),
    [config, riskAcceptances, checklistState, servers],
  );
  const markdown = useMemo(
    () => exportMarkdown(project, { includeFiles, locale }),
    [project, includeFiles, locale],
  );
  const files = useMemo(() => exportFiles(project, { locale }), [project, locale]);
  const mdName = markdownFileName(config.meta.name);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <ExportCard
          icon={<FileText className="h-5 w-5" aria-hidden />}
          title="Markdown"
          text={e.markdownText}
        >
          <Button onClick={() => downloadText(mdName, markdown, 'text/markdown')}>
            {e.downloadMd}
          </Button>
        </ExportCard>
        <ExportCard
          icon={<Printer className="h-5 w-5" aria-hidden />}
          title={e.printTitle}
          text={e.printText}
        >
          <Button onClick={printPlan}>{e.print}</Button>
        </ExportCard>
        <ExportCard
          icon={<FileArchive className="h-5 w-5" aria-hidden />}
          title={e.zipTitle}
          text={e.zipText}
        >
          <Button
            onClick={() =>
              downloadBytes(zipFileName(config.meta.name), createZip(files), 'application/zip')
            }
          >
            {e.downloadZip}
          </Button>
          <span className="text-xs text-slate-600 dark:text-slate-400">
            {e.zipCount(files.length)}
          </span>
        </ExportCard>
        <ExportCard
          icon={<FileJson className="h-5 w-5" aria-hidden />}
          title={e.jsonTitle}
          text={e.jsonText}
        >
          <Button
            variant="ghost"
            onClick={() =>
              downloadText(
                projectFileName(config.meta.name),
                serializeProject(pickProjectData(projectStore.getState())),
                'application/json',
              )
            }
          >
            {e.downloadJson}
          </Button>
        </ExportCard>
      </div>

      <ShareCard />

      <Segmented
        label={e.language}
        hint={e.languageDescription}
        value={locale}
        options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABEL[l] }))}
        onChange={(l) => setChosen(l === ui ? null : l)}
      />

      <Toggle
        label={e.includeFiles}
        description={e.includeFilesDescription}
        checked={includeFiles}
        onChange={setIncludeFiles}
      />

      <CodeBlock title={e.preview(mdName)} code={markdown} scroll />
    </div>
  );
}

function ExportCard({
  icon,
  title,
  text,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <span className="text-accent-700 dark:text-accent-400">{icon}</span>
        {title}
      </h2>
      <p className="flex-1 text-xs text-slate-600 dark:text-slate-400">{text}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 [&>button]:whitespace-nowrap">
        {children}
      </div>
    </section>
  );
}
