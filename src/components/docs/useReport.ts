import { useSyncExternalStore } from 'react';
import { buildReport, type ReportResult } from '../../engine/report/build.ts';
import { useLocale, type Locale } from '../../i18n/index.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import type { ProjectData } from '../../model/schema.ts';

type Inputs = readonly unknown[];

/** The last document: the page, its chapter list and the print version show the same one. */
let last: { inputs: Inputs; result: ReportResult } | null = null;

function reportOf(project: ProjectData, locale: Locale): ReportResult {
  const inputs = [
    project.config,
    project.riskAcceptances,
    project.checklistState,
    project.testResults,
    project.servers,
    project.guests,
    locale,
  ];
  if (!last || inputs.some((x, i) => x !== last!.inputs[i]))
    last = { inputs, result: buildReport(project, { locale }) };
  return last.result;
}

/** The document as chosen on the Documentation page, in its own language. */
export function useReport(): ReportResult {
  const ui = useLocale();
  const locale = useProject((s) => s.config.report.language) ?? ui;
  return useSyncExternalStore(projectStore.subscribe, () =>
    reportOf(projectStore.getState(), locale),
  );
}
