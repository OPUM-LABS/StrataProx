import { FileJson, FileText, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exportMarkdown, markdownFileName } from '../../engine/markdownExport.ts';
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

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-3">
        <ExportCard
          icon={<FileText className="h-5 w-5" aria-hidden />}
          title="Markdown"
          text="The full plan for a wiki, Git repository or ticket: summary, review, network, configs, guide and checklist with ticks."
        >
          <Button onClick={() => downloadText(mdName, markdown, 'text/markdown')}>
            Download .md
          </Button>
        </ExportCard>
        <ExportCard
          icon={<Printer className="h-5 w-5" aria-hidden />}
          title="Print / PDF"
          text={
            'A print layout of all sections and every node. Choose "Save as PDF" as the printer to get a PDF.'
          }
        >
          <Button onClick={printPlan}>Print…</Button>
        </ExportCard>
        <ExportCard
          icon={<FileJson className="h-5 w-5" aria-hidden />}
          title="Project file (JSON)"
          text="Everything you entered, incl. accepted risks and checklist ticks. Re-import it via the top bar on any device."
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
            Download .json
          </Button>
        </ExportCard>
      </div>

      <Toggle
        label="Include per-node config files in the Markdown"
        description="Turn off for a shorter document on large clusters."
        checked={includeConfigs}
        onChange={setIncludeConfigs}
      />

      <CodeBlock title={`${mdName} — preview`} code={markdown} scroll />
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
