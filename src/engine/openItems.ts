import { channelsOf } from './notifications.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Finding } from './rules/types.ts';
import { stepOfField } from '../lib/designSteps.ts';
import type { WizardStep } from '../lib/routes.ts';
import { createDefaultConfig } from '../model/defaults.ts';
import { isHomelab } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';

/** What a step still needs: an open finding, an answer that is missing, or one to confirm. */
export type OpenItem =
  | { kind: 'finding'; step: WizardStep; severity: 'critical' | 'warning'; finding: Finding }
  | { kind: 'missing'; step: WizardStep; id: MissingId; field: string }
  /** Still what a new project starts with, though it hardly ever fits. */
  | { kind: 'confirm'; step: WizardStep; id: 'addresses' | 'dns'; field: string };
export type MissingId =
  'inventory' | 'hardware' | 'mailto' | 'gotify' | 'subscription' | 'backupAddress';

const EXAMPLE = createDefaultConfig(new Date(0)).network.addressing;

const RANK = { critical: 0, missing: 1, warning: 2, confirm: 3 };
const rank = (i: OpenItem) => RANK[i.kind === 'finding' ? i.severity : i.kind];

/** Nobody has said yet whether a production cluster gets a subscription; none is an answer too. */
export const subscriptionOpen = (config: ProjectConfig): boolean =>
  !config.meta.running &&
  !isHomelab(config) &&
  config.backup.repository === 'no-subscription' &&
  !config.meta.confirmed?.includes('subscription');

/** All that is open in the design, the most important first (pure; tested). */
export function openItems(
  config: ProjectConfig,
  findings: readonly Finding[],
  /** Servers read with the collector. */
  read: number,
): OpenItem[] {
  const { meta, cluster, network, notifications, install } = config;
  const channels = channelsOf(config);
  const out: OpenItem[] = [];
  for (const f of findings)
    if (f.status === 'open' && f.severity !== 'info' && !f.live)
      out.push({
        ...{ kind: 'finding', severity: f.severity, finding: f },
        step: stepOfField(f.step, f.field),
      });
  const count = cluster.deployment === 'cluster' ? cluster.nodeCount : 1;
  // Without Proxmox VE there is nothing to read them with yet.
  if (meta.mode === 'existing' && install.done && !meta.running && read < count)
    out.push({ kind: 'missing', step: 'servers', id: 'inventory', field: 'inventory' });
  const { coresPerSocket, ramPerNodeGb } = cluster.compute;
  if (!coresPerSocket || !ramPerNodeGb)
    out.push({
      ...{ kind: 'missing', step: 'cluster', id: 'hardware' },
      field: `cluster.compute.${coresPerSocket ? 'ramPerNodeGb' : 'coresPerSocket'}`,
    });
  if (subscriptionOpen(config))
    out.push({
      ...{ kind: 'missing', step: 'cluster', id: 'subscription' },
      field: 'backup.repository',
    });
  // Without it nobody can set it up along with the cluster, and one learns it too late.
  const { solution, pbsPlacement, pbsAddress } = config.backup;
  if (!meta.running && solution.includes('pbs') && pbsPlacement !== 'vm' && !pbsAddress)
    out.push({
      ...{ kind: 'missing', step: 'network', id: 'backupAddress' },
      field: 'network.addressing.devices',
    });
  if (channels.includes('smtp') && !notifications.mailto)
    out.push({ kind: 'missing', step: 'operations', id: 'mailto', field: 'notifications.mailto' });
  if (channels.includes('gotify') && !notifications.gotifyUrl && !meta.running)
    out.push({ kind: 'missing', step: 'operations', id: 'gotify', field: 'notifications.gotifyUrl' }); // prettier-ignore
  const { gateway, dnsServer, vlans } = network.addressing;
  if (
    !meta.running &&
    !meta.confirmed?.includes('addresses') &&
    gateway === EXAMPLE.gateway &&
    vlans.management.subnet === EXAMPLE.vlans.management.subnet
  )
    out.push({
      ...{ kind: 'confirm', step: 'network', id: 'addresses' },
      field: 'network.addressing.networks',
    });
  // The addresses were changed, and this one was left behind.
  else if (
    !meta.running &&
    !meta.confirmed?.includes('dns') &&
    dnsServer === EXAMPLE.dnsServer &&
    vlans.management.subnet !== EXAMPLE.vlans.management.subnet
  )
    out.push({
      ...{ kind: 'confirm', step: 'network', id: 'dns' },
      field: 'network.addressing.dnsServer',
    });
  return out.sort((a, b) => rank(a) - rank(b));
}

/** What is open, in words. */
export function openItemText(item: OpenItem, t: Messages): { title: string; text?: string } {
  const s = t.wizard.guide.status;
  if (item.kind === 'finding') return { title: item.finding.title };
  return item.kind === 'missing' ? s.missing[item.id] : s.confirm[item.id];
}
