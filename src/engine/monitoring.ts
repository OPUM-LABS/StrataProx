import type { ProjectConfig } from '../model/schema.ts';

/** ID of the metric server in Proxmox VE. */
export const METRICS_ID = 'strataprox';
export const MONITOR_USER = 'monitor@pve';

export const sendsMetrics = (c: ProjectConfig): boolean =>
  c.monitoring.system === 'influxdb' || c.monitoring.system === 'graphite';

/**
 * Tells Proxmox VE where to send its figures. One line that also works when there is an
 * entry already, so a changed address is the same line again.
 */
export function metricsCommand(c: ProjectConfig): string {
  const server = c.monitoring.server || '<MONITORING-IP>';
  const options =
    c.monitoring.system === 'graphite'
      ? `--type graphite --server ${server} --port 2003 --proto tcp`
      : `--type influxdb --server ${server} --port 8086 --influxdbproto https --organization proxmox --bucket proxmox --token '<INFLUXDB-TOKEN>'`;
  return `pvesh delete /cluster/metrics/server/${METRICS_ID} 2>/dev/null; pvesh create /cluster/metrics/server/${METRICS_ID} ${options}`;
}
