import { FileArchive, FileJson, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exportFiles, zipFileName } from '../../engine/exportBundle.ts';
import { LOCALES, LOCALE_LABEL, useLocale, useT, type Locale } from '../../i18n/index.ts';
import { downloadBytes, downloadText } from '../../lib/download.ts';
import { toHash } from '../../lib/hashNav.ts';
import { createZip } from '../../lib/zip.ts';
import { projectFileName, serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ShareCard } from './ShareCard.tsx';

/**
 * Export stage (PLAN.md v1.5 item 5): what the build needs, i.e. all files as a ZIP, the
 * project file and a link. Documents to read are on the Documentation page.
 */
export function ExportPanel() {
  const config = useProject((s) => s.config);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const checklistState = useProject((s) => s.checklistState);
  const testResults = useProject((s) => s.testResults);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const ui = useLocale();
  const [chosen, setChosen] = useState<Locale | null>(null);
  const locale = chosen ?? ui;
  const t = useT();
  const e = t.output.export;

  const project = useMemo(
    () => ({ config, riskAcceptances, checklistState, testResults, servers, guests }),
    [config, riskAcceptances, checklistState, testResults, servers, guests],
  );
  const files = useMemo(() => exportFiles(project, { locale }), [project, locale]);

  return (
    <div className="flex flex-col gap-5">
      <FormSection id="plan-files" title={e.files}>
        <div className="@container">
          <div className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-3">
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
            <ExportCard
              icon={<FileText className="h-5 w-5" aria-hidden />}
              title={t.app.topBar.documentation}
              text={e.docsText}
            >
              <Button onClick={() => (window.location.hash = toHash({ view: 'docs' }))}>
                {e.openDocs}
              </Button>
            </ExportCard>
          </div>
        </div>

        <Segmented
          label={e.language}
          hint={e.languageDescription}
          value={locale}
          options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABEL[l] }))}
          onChange={(l) => setChosen(l === ui ? null : l)}
        />
      </FormSection>

      <ShareCard />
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
    <section className="flex flex-col gap-3 rounded-sm border border-slate-200 p-4 dark:border-slate-800">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="text-accent-700 dark:text-accent-400">{icon}</span>
        {title}
      </h3>
      <p className="flex-1 text-xs text-slate-600 dark:text-slate-400">{text}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 [&>button]:whitespace-nowrap">
        {children}
      </div>
    </section>
  );
}
