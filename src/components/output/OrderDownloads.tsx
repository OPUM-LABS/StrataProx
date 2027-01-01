import { useEvaluation } from '../../engine/useEvaluation.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { customerOfProject, withPaperCustomer, paperName } from '../../lib/paperCustomer.ts';
import { FileSpreadsheet, FileType } from 'lucide-react';
import type { ReactNode } from 'react';
import { bomCsv, type BomLine } from '../../engine/billOfMaterials.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { orderDocument, orderHead, orderDocx, orderXlsx } from '../../engine/orderDocument.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { Locale } from '../../i18n/types.ts';
import { downloadBytes, downloadText } from '../../lib/download.ts';
import { useBrand } from '../../store/branding.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

const OFFICE = 'application/vnd.openxmlformats-officedocument';

/** The order for the sales department, as Excel and as Word. */
export function OrderDownloads({
  lines,
  disabled = false,
  csv = false,
  children,
}: {
  /** As CSV too: the same words, and the same questions above the table. */
  csv?: boolean;
  /** Worded for them, in the language of the documents. */
  lines: (locale: Locale) => BomLine[];
  disabled?: boolean;
  children?: ReactNode;
}) {
  const config = useProject((s) => s.config);
  const ui = useLocale();
  const brand = useBrand();
  const { findings } = useEvaluation();
  const critical = findings.filter((f) => f.severity === 'critical' && f.status === 'open').map((f) => f.title); // prettier-ignore
  const {
    output: { order: o },
    engine: { bom },
  } = useT();
  const locale = config.report.language ?? ui;
  const document = (priced = false) => orderDocument(withPaperCustomer({ config }, customerOfProject(projectLibrary().getIndex().activeId)).config, lines(locale), locale, new Date(), critical, priced); // prettier-ignore
  const name = (ext: string) => `${fileSlug(paperName(config.meta.name))}-${o.fileName}.${ext}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        icon={<FileSpreadsheet className="h-4 w-4" aria-hidden />}
        disabled={disabled}
        onClick={() =>
          downloadBytes(
            name('xlsx'),
            orderXlsx(document(), new Date(), brand),
            `${OFFICE}.spreadsheetml.sheet`,
          )
        }
      >
        {o.excel}
      </Button>
      <Button
        icon={<FileType className="h-4 w-4" aria-hidden />}
        disabled={disabled}
        onClick={() =>
          downloadBytes(
            name('docx'),
            orderDocx(document(), new Date(), brand),
            `${OFFICE}.wordprocessingml.document`,
          )
        }
      >
        {o.word}
      </Button>
      {csv && Object.keys(config.order?.prices ?? {}).length > 0 && (
        <Button
          disabled={disabled}
          onClick={
            () =>
            downloadBytes(name('xlsx').replace(o.fileName, o.fileNamePrices), orderXlsx(document(true), new Date(), brand), `${OFFICE}.spreadsheetml.sheet`) // prettier-ignore
          }
        >
          {o.excelPrices}
        </Button>
      )}
      {csv && (
        <Button
          variant="ghost"
          disabled={disabled}
          onClick={() =>
            downloadText(
              name('csv'),
              bomCsv(lines(locale), locale, orderHead(document())),
              'text/csv',
            )
          }
        >
          {bom.download}
        </Button>
      )}
      {children}
    </div>
  );
}
