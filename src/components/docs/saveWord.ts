// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { paperName } from '../../lib/paperCustomer.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { reportDocx, type DocxPicture } from '../../engine/report/docx.ts';
import { picturesIn, type Report } from '../../engine/report/model.ts';
import { downloadBytes } from '../../lib/download.ts';
import { svgToPng } from '../../lib/svgPng.ts';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** File name of a document of the project `name`. */
export const documentName = (name: string, report: Report, ext: string): string =>
  `${fileSlug(paperName(name))}-${fileSlug(report.subtitle)}.${ext}`;

/** A picture for Word. */
export async function wordPicture(svg: string): Promise<DocxPicture> {
  const { blob, width, height } = await svgToPng(svg);
  return { png: new Uint8Array(await blob.arrayBuffer()), width, height };
}

/** Downloads the document as Word, with its picture. */
export async function saveWord(name: string, report: Report): Promise<void> {
  const picture = await wordPicture(report.diagram);
  const drawn = new Map<string, DocxPicture>();
  for (const { svg } of picturesIn(report)) drawn.set(svg, await wordPicture(svg));
  downloadBytes(name, reportDocx(report, { picture, drawn }), DOCX);
}
