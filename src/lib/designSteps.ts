import type { WizardStep } from './routes.ts';

/**
 * The step that shows a setting, where its name does not say it: what a rule, the import or a
 * link names as its step can be the one it stood in before.
 */
const SHOWN_IN: readonly [RegExp, WizardStep][] = [
  [/^storage\.(dedicatedStorageNetwork|storageTopology|meshMode)$/, 'network'],
  [/^backup\.features\.vlanAwareBridges$/, 'network'],
  [/^(backup\.features|migration)\./, 'cluster'],
  [/^storage\.extra\.\d+\.room$/, 'rooms'],
  [/^(rooms|racks|power)\./, 'rooms'],
  [/^(operations|notifications|monitoring|security)\./, 'operations'],
];

/** Questions that open the Servers step for existing servers: the server count and the mode. */
const SERVER_COUNT_FIELDS = new Set([
  'cluster.deployment',
  'cluster.nodeCount',
  'cluster.qdevice',
  'cluster.qdeviceDualUplink',
  'meta.mode',
]);

/** The step that shows `field`; `step` for a field that is where it was, or none. */
export function stepOfField(
  step: WizardStep,
  field: string | undefined,
  mode: 'new' | 'existing' = 'new',
): WizardStep {
  if (!field) return step;
  if (mode === 'existing' && SERVER_COUNT_FIELDS.has(field)) return 'servers';
  return SHOWN_IN.find(([names]) => names.test(field))?.[1] ?? step;
}
