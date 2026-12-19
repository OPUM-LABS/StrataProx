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
