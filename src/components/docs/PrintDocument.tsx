// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ReportDocument } from './ReportDocument.tsx';
import { useReport } from './useReport.ts';

/** The document as chosen on the Documentation page; only mounted while printing. */
export function PrintDocument() {
  const { report } = useReport();
  return (
    <div className="hidden print:block">
      <ReportDocument report={report} top={1} />
    </div>
  );
}
