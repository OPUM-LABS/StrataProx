import { toHash } from '../../lib/hashNav.ts';
import { ClipboardCopy, FileText, FileType, Printer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { chapterOn, chapterTitle, levelTitle } from '../../engine/report/build.ts';
import { reportHtml } from '../../engine/report/html.ts';
import { reportMarkdown } from '../../engine/report/markdown.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { LOCALES, LOCALE_LABEL, useLocale, useT } from '../../i18n/index.ts';
import { copyHtml, copyPng } from '../../lib/clipboard.ts';
import { downloadBytes, downloadText } from '../../lib/download.ts';
import { zodParser } from '../../lib/parsers.ts';
import { printDocument } from '../../lib/printing.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { svgToPng } from '../../lib/svgPng.ts';
import {
  REPORT_LEVELS,
  ReportSchema,
  SECURITY_FRAMEWORKS,
  type ReportChapter,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { ApprovalSection } from './ApprovalSection.tsx';
import { HelpSection } from './HelpSection.tsx';
import { OwnLogo } from './OwnLogo.tsx';
import { OpenQuestions } from './OpenQuestions.tsx';
import { PreviewPane } from './PreviewPane.tsx';
import { documentName, saveWord } from './saveWord.ts';
import { useDocumentConfig, useReport } from './useReport.ts';

const parseCustomer = zodParser(ReportSchema.shape.customer);
const parseCompany = zodParser(ReportSchema.shape.company);

type Action = 'word' | 'copy' | 'diagram';

/**
 * The Documentation page: one document in three levels of detail, its chapters to choose,
 * exported as Word, PDF and Markdown or copied with its formatting. Scripts and config files
 * as files are in the deployment plan's export.
 */
export function DocsView() {
  const settings = useProject((s) => s.config.report);
  const name = useProject((s) => s.config.meta.name);
  const config = useDocumentConfig();
  const change = useProject((s) => s.change);
  const running = config.meta.running === true;
  const update = useProject((s) => s.updateReport);
  const { counts } = useEvaluation(config);
  const { report, available } = useReport();
  const ui = useLocale();
  const t = useT();
  const d = t.output.docs;
  const [done, setDone] = useState<{ action: Action; ok: boolean; report: unknown } | null>(null);

  const toggle = (id: ReportChapter, on: boolean) => {
    update({
      chapters: {
        ...settings.chapters,
        [settings.level]: { ...settings.chapters[settings.level], [id]: on },
      },
    });
    // Shows what the tick has added, once it is written; only beside the settings.
    if (on && window.matchMedia('(min-width: 1280px)').matches)
      setTimeout(() => {
        const chapter = document.getElementById(`docs-${id}`);
        if (chapter) scrollToElement(chapter);
      }, 50);
  };
  const finish = (action: Action) => (ok: boolean) => setDone({ action, ok, report });
  // A document changed since is no longer the one copied.
  const copied = (action: Action) =>
    done?.action === action && done.ok && done.report === report ? d.copied : null;

  const [saving, setSaving] = useState(false);
  const word = () => {
    setSaving(true);
    void saveWord(documentName(name, report, 'docx'), report)
      .then(
        () => setDone(null),
        () => finish('word')(false),
      )
      .finally(() => setSaving(false));
  };

  /** Copied, or downloaded where the browser does not let a page copy pictures. */
  const diagram = async () => {
    const png = svgToPng(report.diagram).then((p) => p.blob);
    const ok = await copyPng(png);
    if (!ok)
      downloadBytes(
        `${fileSlug(name)}-diagram.png`,
        new Uint8Array(await (await png).arrayBuffer()),
        'image/png',
      );
    finish('diagram')(ok);
  };

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{d.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {config.meta.built ? d.running.introBuilt : running ? d.running.intro : d.intro}
        </p>
      </header>

      {change && (
        <Banner tone="info" title={d.changeOpen(change.name)}>
          {d.changeOpenText}
        </Banner>
      )}

      {settings.level === 'overview' && counts.critical + counts.warning > 0 && (
        <Banner
          tone="warning"
          title={
            running
              ? d.running.open(counts.critical + counts.warning)
              : d.open(counts.critical, counts.warning)
          }
        >
          {d.openText}
          <a
            href={toHash({ view: 'health' })}
            className="ml-2 font-medium underline underline-offset-2"
          >
            {t.health.all}
          </a>
        </Banner>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <FormSection id="docs-level" title={d.level}>
            <Segmented
              label={d.level}
              hideLabel
              variant="cards"
              columns={2}
              value={settings.level}
              options={REPORT_LEVELS.map((l) => ({
                value: l,
                label: levelTitle(l, running, ui),
                description: running ? d.running.levels[l] : d.levels[l],
              }))}
              onChange={(level) => update({ level })}
            />
          </FormSection>

          <FormSection id="docs-set-contents" title={d.contents}>
            <PanelRow
              bare
              cols={3}
              note={`${d.contentsNote}${running && (settings.level === 'design' || settings.level === 'full') ? ` ${d.running.contentsNote}` : ''}${available.includes('costs') ? ` ${d.costsNote}` : ''}`}
            >
              {available.map((id) => (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={chapterOn(settings, id, running)}
                    onChange={(e) => toggle(id, e.target.checked)}
                    className="h-4 w-4 accent-accent-500"
                  />
                  {chapterTitle(id, running, ui)}
                </label>
              ))}
            </PanelRow>
          </FormSection>

          <OpenQuestions />

          <HelpSection key={settings.level} folded={settings.level !== 'emergency'} />

          {chapterOn(settings, 'security', running) && (
            <FormSection id="docs-set-security" title={d.security}>
              <PanelRow bare cols={1} note={d.frameworkHint}>
                <Segmented
                  label={d.framework}
                  value={settings.framework ?? 'none'}
                  options={(['none', ...SECURITY_FRAMEWORKS] as const).map((f) => ({
                    value: f,
                    label: d.frameworks[f],
                  }))}
                  onChange={(f) => update({ framework: f === 'none' ? null : f })}
                />
              </PanelRow>
            </FormSection>
          )}

          <FormSection id="docs-set-title" title={d.titlePage}>
            <PanelRow bare>
              <Field label={d.customer}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    value={settings.customer}
                    parse={parseCustomer}
                    onCommit={(customer) => update({ customer })}
                  />
                )}
              </Field>
              <Field label={d.company}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    value={settings.company}
                    parse={parseCompany}
                    onCommit={(company) => update({ company })}
                  />
                )}
              </Field>
            </PanelRow>
            <PanelRow bare cols={1}>
              <OwnLogo />
              <Field label={d.introduction} hint={d.introductionHint}>
                {(id, describedBy) => (
                  <textarea
                    id={id}
                    aria-describedby={describedBy}
                    rows={3}
                    maxLength={4000}
                    value={settings.intro}
                    onChange={(e) => update({ intro: e.target.value.slice(0, 4000) })}
                    className={inputClass}
                  />
                )}
              </Field>
            </PanelRow>
            <PanelRow bare cols={1}>
              <Segmented
                label={d.language}
                value={settings.language ?? ui}
                options={LOCALES.map((l) => ({ value: l, label: LOCALE_LABEL[l] }))}
                onChange={(language) => update({ language })}
              />
            </PanelRow>
          </FormSection>

          <ApprovalSection />

          <FormSection id="docs-export" title={d.exportTitle}>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
              <ExportCard icon={FileType} title={d.word} text={d.wordText}>
                <Button variant="primary" busy={saving} disabled={saving} onClick={word}>
                  {d.downloadWord}
                </Button>
              </ExportCard>
              <ExportCard icon={Printer} title={d.pdf} text={d.pdfText}>
                <Button onClick={printDocument}>{d.print}</Button>
              </ExportCard>
              <ExportCard icon={ClipboardCopy} title={d.copy} text={d.copyText}>
                <Button
                  onClick={() =>
                    void copyHtml(reportHtml(report), reportMarkdown(report)).then(finish('copy'))
                  }
                >
                  {copied('copy') ?? d.copyFormatted}
                </Button>
                <Button onClick={() => void diagram().catch(() => finish('word')(false))}>
                  {copied('diagram') ?? d.copyDiagram}
                </Button>
              </ExportCard>
              <ExportCard icon={FileText} title={d.markdown} text={d.markdownText}>
                <Button
                  onClick={() =>
                    downloadText(
                      documentName(name, report, 'md'),
                      reportMarkdown(report),
                      'text/markdown',
                    )
                  }
                >
                  {d.downloadMarkdown}
                </Button>
              </ExportCard>
            </div>
            <p role="status" className="text-sm text-red-700 dark:text-red-400">
              {done && !done.ok && (done.action === 'diagram' ? d.diagramSaved : d.failed)}
            </p>
          </FormSection>
        </div>
        <PreviewPane report={report} onWord={word} busy={saving} />
      </div>
    </div>
  );
}

function ExportCard({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: typeof FileText;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 p-4 dark:border-slate-800">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="h-4 w-4 text-accent-700 dark:text-accent-400" aria-hidden />
        {title}
      </h3>
      <p className="flex-1 text-xs text-slate-600 dark:text-slate-400">{text}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
