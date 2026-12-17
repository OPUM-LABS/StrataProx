import { FileJson, FileText, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exportMarkdown, markdownFileName } from '../../engine/markdownExport.ts';
import { useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { printPlan } from '../../lib/printing.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** Export tab: Markdown, print/PDF and the JSON project file (PLAN.md §10). */
export function ExportPanel() {
  const config = useProject((s) => s.config);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const checklistState = useProject((s) => s.checklistState);
  const [includeConfigs, setIncludeConfigs] = useState(true);
  const markdown = useMemo(
    () => exportMarkdown({ config, riskAcceptances, checklistState }, { includeConfigs }),
    [config, riskAcceptances, checklistState, includeConfigs],
  );
  const mdName = markdownFileName(config.meta.name);
  const t = useT();

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-3">
        <ExportCard
          icon={<FileText className="h-5 w-5" aria-hidden />}
          title="Markdown"
          text={t.output.export.markdownText}
        >
          <Button onClick={() => downloadText(mdName, markdown, 'text/markdown')}>
            {t.output.export.downloadMd}
          </Button>
        </ExportCard>
        <ExportCard
          icon={<Printer className="h-5 w-5" aria-hidden />}
          title={t.output.export.printTitle}
          text={t.output.export.printText}
        >
          <Button onClick={printPlan}>{t.output.export.print}</Button>
        </ExportCard>
        <ExportCard
          icon={<FileJson className="h-5 w-5" aria-hidden />}
          title={t.output.export.jsonTitle}
          text={t.output.export.jsonText}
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
            {t.output.export.downloadJson}
          </Button>
        </ExportCard>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-400">{t.output.export.englishOnly}</p>

      <Toggle
        label={t.output.export.includeConfigs}
        description={t.output.export.includeConfigsDescription}
        checked={includeConfigs}
        onChange={setIncludeConfigs}
      />

      <CodeBlock title={t.output.export.preview(mdName)} code={markdown} scroll />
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
      <div>{children}</div>
    </section>
  );
}
