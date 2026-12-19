import { useT } from '../../i18n/index.ts';
import { JumpRail } from '../ui/JumpRail.tsx';
import { useReport } from './useReport.ts';

/**
 * The left column of the Documentation page: the document's chapters, each a jump to it. Navigation is in the
 * app's language, also when the document itself is in another one.
 */
export function DocsRail() {
  const { report } = useReport();
  const t = useT();
  return (
    <JumpRail
      label={t.output.docs.chaptersNav}
      items={report.chapters.map((c) => ({
        id: `docs-${c.id}`,
        title: t.engine.report.chapters[c.id],
      }))}
    />
  );
}
