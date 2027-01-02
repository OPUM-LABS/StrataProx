// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { FileType, Printer } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Report } from '../../engine/report/model.ts';
import { useT } from '../../i18n/index.ts';
import { printDocument } from '../../lib/printing.ts';
import { useNarrow } from '../../lib/useNarrow.ts';
import { registerSection } from '../../lib/sections.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';
import { ReportDocument } from './ReportDocument.tsx';

/**
 * The document beside its settings: on a wide screen it stays in view and scrolls by itself, so
 * every change shows at once; else it stands below them. With the two exports used most.
 */
export function PreviewPane({
  report,
  onWord,
  busy,
  failed,
}: {
  report: Report;
  onWord: () => void;
  busy: boolean;
  /** The Word file could not be made. */
  failed: boolean;
}) {
  const d = useT().output.docs;
  const narrow = useNarrow();
  const root = useRef<HTMLElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => registerSection('docs-preview', d.preview, root.current!), [d.preview]);
  // Another document starts at its beginning. In braces: scrollTo returns a promise in newer
  // browsers, and React would call it as the effect's cleanup.
  useEffect(() => {
    pane.current?.scrollTo({ top: 0 });
  }, [report.level]);
  return (
    <section
      ref={root}
      id="docs-preview"
      data-section="docs-preview"
      aria-labelledby="docs-preview-title"
      className="flex min-w-0 scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-col bg-white dark:bg-slate-900 rounded-sm border border-slate-300 xl:sticky xl:top-[calc(var(--header-h,4rem)+1rem)] xl:h-[calc(100vh-var(--header-h,4rem)-2rem)] dark:border-slate-700"
    >
      <div className="flex flex-wrap items-center gap-2 bg-slate-200 px-3 py-1.5 dark:bg-slate-800">
        <h2
          id="docs-preview-title"
          className="min-w-0 flex-1 truncate text-base font-semibold max-sm:basis-full"
        >
          {d.preview}
        </h2>
        <Info of={d.printOrPdf}>
          {d.pdfText} {d.wordText}
        </Info>
        <Button icon={<Printer className="h-4 w-4" aria-hidden />} onClick={printDocument}>
          {d.printOrPdf}
        </Button>
        <Button
          variant="primary"
          icon={<FileType className="h-4 w-4" aria-hidden />}
          busy={busy}
          disabled={busy}
          onClick={onWord}
        >
          {d.word}
        </Button>
      </div>
      <p role="status" className="px-3 text-sm text-red-700 not-empty:py-2 dark:text-red-400">
        {failed && d.failed}
      </p>
      <div
        ref={pane}
        data-scroll-pane
        tabIndex={0}
        role="region"
        aria-labelledby="docs-preview-title"
        className="min-h-0 flex-1 bg-slate-100 p-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500 sm:p-4 xl:overflow-y-auto dark:bg-slate-900"
      >
        <ReportDocument report={report} top={2} anchor="docs" folds={narrow} />
      </div>
    </section>
  );
}
