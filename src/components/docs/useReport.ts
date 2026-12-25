import { useMemo, useSyncExternalStore } from 'react';
import { buildReport, type ReportResult } from '../../engine/report/build.ts';
import { documentConfig, documentProject } from '../../engine/report/documentProject.ts';
import { useLocale, type Locale } from '../../i18n/index.ts';
import type { Brand } from '../../engine/report/brand.ts';
import { useBrand } from '../../store/branding.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import type { ProjectConfig, ProjectData } from '../../model/schema.ts';

type Inputs = readonly unknown[];

/** The last document: the page, its chapter list and the print version show the same one. */
let last: { inputs: Inputs; result: ReportResult } | null = null;

function reportOf(project: ProjectData, locale: Locale, brand: Brand | null): ReportResult {
  const inputs = [
    project.config,
    project.change,
    project.riskAcceptances,
    project.checklistState,
    project.testResults,
    project.servers,
    project.guests,
    project.history,
    project.taskLog,
    project.approval,
    locale,
    brand,
  ];
  if (!last || inputs.some((x, i) => x !== last!.inputs[i]))
    last = { inputs, result: buildReport(documentProject(project), { locale, brand }) };
  return last.result;
}

/** What the document is about: with an open change the cluster before it, not the target. */
export function useDocumentConfig(): ProjectConfig {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  return useMemo(() => documentConfig(config, change), [config, change]);
}

/** The document as chosen on the Documentation page, in its own language. */
export function useReport(): ReportResult {
  const ui = useLocale();
  const locale = useProject((s) => s.config.report.language) ?? ui;
  const brand = useBrand();
  return useSyncExternalStore(projectStore.subscribe, () =>
    reportOf(projectStore.getState(), locale, brand),
  );
}
