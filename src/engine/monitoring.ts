// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';

/** ID of the metric server in Proxmox VE. */
export const METRICS_ID = 'strataprox';
export const MONITOR_USER = 'monitor@pve';
export const METRICS_PORT = { influxdb: 8086, graphite: 2003 } as const;

export const sendsMetrics = (c: ProjectConfig): boolean =>
  c.monitoring.system === 'influxdb' || c.monitoring.system === 'graphite';

/**
 * Tells Proxmox VE where to send its figures. One line that also works when there is an
 * entry already, so a changed address is the same line again.
 */
export function metricsCommand(c: ProjectConfig): string {
  const server = c.monitoring.server || '<MONITORING-IP>';
  const { port, organization = 'proxmox', bucket = 'proxmox' } = c.monitoring;
  const word = (x: string) => (/^[\w.-]+$/.test(x) ? x : `'${x}'`);
  const options =
    c.monitoring.system === 'graphite'
      ? `--type graphite --server ${server} --port ${port ?? METRICS_PORT.graphite} --proto tcp`
      : `--type influxdb --server ${server} --port ${port ?? METRICS_PORT.influxdb} --influxdbproto https --organization ${word(organization)} --bucket ${word(bucket)} --token '<INFLUXDB-TOKEN>'`;
  return `pvesh delete /cluster/metrics/server/${METRICS_ID} 2>/dev/null; pvesh create /cluster/metrics/server/${METRICS_ID} ${options}`;
}
