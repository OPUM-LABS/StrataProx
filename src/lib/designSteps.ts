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
