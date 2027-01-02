// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { toHash } from '../../lib/hashNav.ts';
import { waitingChanges } from '../../lib/pausedChange.ts';
import { ClipboardCopy, FileText } from 'lucide-react';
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
import { Info } from '../ui/Info.tsx';
import { SectionInfoContext, type SectionInfo } from '../ui/sectionInfo.ts';
import { Segmented } from '../ui/Segmented.tsx';
import { QuietContext } from '../ui/short.ts';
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
  /** Named, not counted among what nobody needs: the security concept was one of them (round 31). */
  const offNames = running ? available.filter((id) => !chapterOn(settings, id, running)).map((id) => chapterTitle(id, running, ui)) : []; // prettier-ignore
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

  const levels = running ? d.running.levels : d.levels;
  const info = (text: string) => ({ text, isDefault: false, folded: true });
  const chosen = available.filter((id) => chapterOn(settings, id, running)).length;
  /** What is seldom changed is one line, with how it is set. */
  const infos: Record<string, SectionInfo> = {
    'docs-set-contents': info(d.chosen(chosen, available.length)),
    'docs-set-security': info(d.frameworks[settings.framework ?? 'none']),
    'docs-set-title': info(
      [settings.customer, settings.company, LOCALE_LABEL[settings.language ?? ui]]
        .filter(Boolean)
        .join(' · '),
    ),
  };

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
          {change.paused
            ? d.changeWaitsText(waitingChanges(change).map((w) => w.change.name))
            : d.changeOpenText}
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
        <SectionInfoContext value={infos}>
          <div className="flex min-w-0 flex-col gap-4">
            <FormSection id="docs-level" title={d.level}>
              <QuietContext value={true}>
                <Segmented
                  label={d.level}
                  hideLabel
                  variant="cards"
                  columns={2}
                  value={settings.level}
                  hint={levels[settings.level]}
                  options={REPORT_LEVELS.map((l) => ({
                    value: l,
                    label: levelTitle(l, running, ui),
                    description: levels[l],
                  }))}
                  onChange={(level) => update({ level })}
                />
              </QuietContext>
            </FormSection>

            <FormSection id="docs-set-contents" title={d.contents}>
              <PanelRow
                bare
                cols={3}
                note={`${d.contentsNote}${offNames.length > 0 && (settings.level === 'design' || settings.level === 'full') ? ` ${d.running.contentsNote(offNames.join(', '))}` : ''}${available.includes('costs') ? ` ${d.costsNote}` : ''}`}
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
              <ul className="-my-2.5 divide-y divide-slate-200 dark:divide-slate-800">
                <ExportLine icon={ClipboardCopy} title={d.copy} text={d.copyText}>
                  <Button
                    onClick={() =>
                      void copyHtml(reportHtml(report), reportMarkdown(report, true)).then(
                        finish('copy'),
                      )
                    }
                  >
                    {copied('copy') ?? d.copyFormatted}
                  </Button>
                  <Button onClick={() => void diagram().catch(() => finish('diagram')(false))}>
                    {copied('diagram') ?? d.copyDiagram}
                  </Button>
                </ExportLine>
                <ExportLine icon={FileText} title={d.markdown} text={d.markdownText}>
                  <Button
                    onClick={() =>
                      downloadText(
                        documentName(name, report, 'md'),
                        reportMarkdown(report, true),
                        'text/markdown',
                      )
                    }
                  >
                    {d.downloadMarkdown}
                  </Button>
                </ExportLine>
              </ul>
              <p role="status" className="text-sm text-red-700 dark:text-red-400">
                {done &&
                  !done.ok &&
                  done.action !== 'word' &&
                  (done.action === 'diagram' ? d.diagramSaved : d.failed)}
              </p>
            </FormSection>
          </div>
        </SectionInfoContext>
        <PreviewPane
          report={report}
          onWord={word}
          busy={saving}
          failed={done?.action === 'word' && !done.ok}
        />
      </div>
    </div>
  );
}

/** One way to take the document along; what it is good for opens beside its name. */
function ExportLine({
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
    <li className="flex flex-col gap-2 py-2.5">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Icon className="h-4 w-4 text-accent-700 dark:text-accent-400" aria-hidden />
        {title}
        <Info of={title}>{text}</Info>
      </h3>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}
