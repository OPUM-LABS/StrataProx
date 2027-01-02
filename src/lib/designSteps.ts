// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { SEARCH_FIELDS } from '../engine/searchFields.ts';
import type { WizardStep } from './routes.ts';

/**
 * The step that shows a setting, where its name does not say it: what a rule, the import or a
 * link names as its step can be the one it stood in before.
 */
const SHOWN_IN: readonly [RegExp, WizardStep][] = [
  [
    /^(meta\.(mode|purpose)|cluster\.(deployment|nodeCount|clusterName|qdevice|qdeviceDualUplink|qdeviceAddress)|inventory)$/,
    'servers',
  ],
  [/^network\.(naming\.|addressing\.domain$)/, 'servers'],
  // Decided with the copy itself.
  [/^rooms\.offsite$/, 'backup'],
  [/^storage\.(dedicatedStorageNetwork|storageTopology|meshMode)$/, 'network'],
  [/^backup\.features\.vlanAwareBridges$/, 'network'],
  // Where a finding about the storage is solved with more ports.
  [/^network\.nicGroups$/, 'network'],
  [/^((backup\.features|migration)\.|cluster\.vmIds$)/, 'cluster'],
  [/^storage\.extra\.\d+\.room$/, 'rooms'],
  [/^(rooms|racks|power)\./, 'rooms'],
  [/^(operations|notifications|monitoring|manager|security)\./, 'operations'],
];

/** The step that shows `field`; `step` for a field that is where it was, or none. */
export const stepOfField = (step: WizardStep, field: string | undefined): WizardStep =>
  SHOWN_IN.find(([names]) => field !== undefined && names.test(field))?.[1] ?? step;

/** The step of a part of the design no setting stands for by itself, such as the ports of a switch. */
const PART_IN: Record<string, WizardStep> = {
  ...{ network: 'network', switchFaces: 'network', storage: 'storage', backup: 'backup' },
  ...{ rooms: 'rooms', racks: 'rooms', power: 'rooms', meta: 'servers' },
};
/** The step of a setting by its name alone. */
export const stepOfSetting = (field: string): WizardStep =>
  stepOfField(SEARCH_FIELDS.find((f) => f.field === field)?.step ?? PART_IN[field.split('.')[0]!] ?? 'cluster', field); // prettier-ignore
/** Shown instead where the field is not there now: the choice it hangs on. */
export const viaOf = (field: string): string[] =>
  SEARCH_FIELDS.flatMap((f) => (f.field === field && f.via ? [f.via] : []));
