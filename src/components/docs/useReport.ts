// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { selfBackup } from '../../engine/selfBackup.ts';
import { useActivity } from '../../store/activity.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useAccess } from '../../store/access.ts';
import { customerOfProject, withPaperCustomer } from '../../lib/paperCustomer.ts';
import { useMemo, useSyncExternalStore } from 'react';
import { buildReport, type ReportResult } from '../../engine/report/build.ts';
import { builtConfig, describedProject } from '../../engine/asBuilt.ts';
import { documentConfig } from '../../engine/report/documentProject.ts';
import { useLocale, type Locale } from '../../i18n/index.ts';
import type { Brand } from '../../engine/report/brand.ts';
import { useBrand } from '../../store/branding.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import type { ProjectConfig, ProjectData } from '../../model/schema.ts';

type Inputs = readonly unknown[];

/** The last document: the page, its chapter list and the print version show the same one. */
let last: { inputs: Inputs; result: ReportResult } | null = null;

function reportOf(
  project: ProjectData,
  locale: Locale,
  brand: Brand | null,
  customer: string,
): ReportResult {
  // All of it: what a chapter takes from the project is nobody's to remember here. A handover point
  // that was settled stayed on the paper until the page was loaded again (round 24).
  const inputs = [...Object.entries(pickProjectData(project)).flat(), locale, brand, customer, selfBackup()]; // prettier-ignore
  if (!last || inputs.length !== last.inputs.length || inputs.some((x, i) => x !== last!.inputs[i]))
    last = {
      inputs,
      result: buildReport(describedProject(withPaperCustomer(project, customer)), {
        locale,
        brand,
      }),
    };
  return last.result;
}

/** What the document is about: with an open change the cluster before it, not the target. */
export function useDocumentConfig(): ProjectConfig {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const deployed = useProject((s) => s.deployed);
  return useMemo(
    () => builtConfig(documentConfig(config, change, asRuns), { deployed }),
    [config, change, asRuns, deployed],
  );
}

/** The document as chosen on the Documentation page, in its own language. */
export function useReport(): ReportResult {
  const ui = useLocale();
  const locale = useProject((s) => s.config.report.language) ?? ui;
  const brand = useBrand();
  const { activeId } = useLibraryIndex();
  const customer = customerOfProject(activeId, useAccess());
  // Drawn again once the service has said how it is backed up itself.
  useActivity();
  return useSyncExternalStore(projectStore.subscribe, () =>
    reportOf(projectStore.getState(), locale, brand, customer),
  );
}
