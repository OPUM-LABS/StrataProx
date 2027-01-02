// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes } from '../../engine/networkRenderer.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { customerOfProject, withPaperCustomer, paperName } from '../../lib/paperCustomer.ts';
import { FileSpreadsheet, FileType } from 'lucide-react';
import { bomCsv, type BomLine } from '../../engine/billOfMaterials.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { orderDocument, orderHead, orderDocx, orderXlsx } from '../../engine/orderDocument.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import type { Locale } from '../../i18n/types.ts';
import { downloadBytes, downloadText } from '../../lib/download.ts';
import { useBrand } from '../../store/branding.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

const OFFICE = 'application/vnd.openxmlformats-officedocument';

/** The order for the sales department, as Excel and as Word. */
export function OrderDownloads({
  lines,
  about: of = '',
  rest = false,
}: {
  /** Worded for them, in the language of the documents. */
  lines: (locale: Locale) => BomLine[];
  /** The change it is for; '' = the whole design. */
  about?: string;
  /** Only what an order that is out lacks. */
  rest?: boolean;
}) {
  const config = useProject((s) => s.config);
  // A change is often called after a server, whose name is none of the dealer's business.
  const hosts = allNodes(config).map((n) => n.hostname);
  const about = hosts.some((h) => of.includes(h)) ? '' : of;
  const ui = useLocale();
  const brand = useBrand();
  const { findings } = useEvaluation();
  const critical = findings.filter((f) => f.severity === 'critical' && f.status === 'open').map((f) => f.title); // prettier-ignore
  const {
    output: { order: o },
    engine: { bom },
  } = useT();
  const locale = config.report.language ?? ui;
  const words = MESSAGES[locale].engine.bom.document;
  const document = (priced: boolean | 'agreed' = false) => orderDocument(withPaperCustomer({ config }, customerOfProject(projectLibrary().getIndex().activeId)).config, lines(locale), locale, new Date(), critical, priced, rest ? words.rest(about || config.meta.name) : about); // prettier-ignore
  const name = (ext: string) => `${[paperName(config.meta.name), about, rest ? o.fileNameRest : ''].filter(Boolean).map((x) => fileSlug(x)).join('-')}-${o.fileName}.${ext}`; // prettier-ignore
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        icon={<FileSpreadsheet className="h-4 w-4" aria-hidden />}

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
      {!rest && Object.keys(config.order?.prices ?? {}).length > 0 && (
        <Button
          onClick={
            () =>
            downloadBytes(name('xlsx').replace(o.fileName, o.fileNamePrices), orderXlsx(document(true), new Date(), brand), `${OFFICE}.spreadsheetml.sheet`) // prettier-ignore
          }
        >
          {o.excelPrices}
        </Button>
      )}
      {!rest && Object.keys(config.order?.prices ?? {}).length > 0 && (
        <Button
          onClick={
            () =>
            downloadBytes(name('xlsx').replace(o.fileName, o.fileNameAgreed), orderXlsx(document('agreed'), new Date(), brand), `${OFFICE}.spreadsheetml.sheet`) // prettier-ignore
          }
        >
          {o.excelAgreed}
        </Button>
      )}
      {
        <Button
          variant="ghost"

          onClick={() =>
            downloadText(
              name('csv'),
              bomCsv(lines(locale), locale, orderHead(document()), config.order ?? {}),
              'text/csv',
            )
          }
        >
          {bom.download}
        </Button>
      }
    </div>
  );
}
