import { withName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isMetro } from '../model/derive.ts';
import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { containsIp, hostIp, ipToInt, parseCidr } from '../lib/ipv4.ts';
import { allNodes } from './networkRenderer.ts';
import { backupHosts, backupSwitch, switchCount, switchLetter } from './switchFailure.ts';

/**
 * Out-of-band management (`network.oob`, v1.13): every BMC and management port the plan
 * knows of, with an address in the OOB subnet and where it is cabled. It carries no service
 * traffic: Proxmox VE fences with a watchdog, not through the BMC. It is the way back in
 * when something else is broken (remote console, power, storage management).
 */

export interface OobPort {
  id: string;
  /** Device, e.g. `pve1`, `Switch A`, `SAN san-vm`. */
  device: string;
  /** Port on the device, e.g. `BMC`, `Controller A`. */
  port: string;
  address: string | null;
  /**
   * Cluster switch it is cabled to (`shared`), null when it goes to the OOB switch
   * (`separate`) or is managed in-band (a cluster switch's own management with `shared`).
   */
  switch: number | null;
  /** Cabled at all: false for a cluster switch managed in-band, and with `none`. */
  cabled: boolean;
}

export interface OobPlan {
  placement: ProjectConfig['network']['oob']['placement'];
  subnet: string;
  vlan: number | null;
  ports: OobPort[];
}

export function oobPlan(config: ProjectConfig, locale: Locale = 'en'): OobPlan {
  const t = MESSAGES[locale].engine.network.oob;
  const { placement, subnet, vlan } = config.network.oob;
  const shared = placement === 'shared';
  const switches = switchCount(config);
  const nodes = allNodes(config);
  /** A controller's own address, as long as it is in this network. */
  const own = (node: number) => {
    const ip = config.network.oob.addresses?.[String(node)];
    return ip && containsIp(subnet, ip) ? ip : null;
  };
  const { network } = parseCidr(subnet);
  const taken = new Set(
    nodes.map((n) => {
      const ip = own(n.index);
      return ip ? ipToInt(ip) - network : n.hostId;
    }),
  );
  // Hosts other than the servers take the free host numbers from .2 upwards (.1 is the
  // gateway), around the servers' own numbers.
  let next = 2;
  const freeId = () => {
    while (taken.has(next)) next++;
    taken.add(next);
    return next;
  };
  const ip = (id: number) => (placement === 'none' ? null : hostIp(subnet, id));
  const ports: OobPort[] = [];
  const add = (id: string, device: string, port: string, hostId: number, sw: number) =>
    ports.push({
      id,
      device,
      port,
      address: ip(hostId),
      switch: shared ? sw : null,
      cabled: placement !== 'none',
    });

  // The cluster switches: their management port goes to the OOB switch; with `shared` they
  // are managed in-band, over a VLAN interface of their own.
  // Their numbers come first (.2, .3), their rows last.
  const switchPorts: OobPort[] = [];
  for (let i = 0; i < switches; i++)
    switchPorts.push({
      id: `switch-${i}`,
      device: withName(config, t.switchName(switchLetter(i), switches === 1), `switch-${i}`),
      port: shared ? t.inBand : t.mgmt,
      address: ip(freeId()),
      switch: null,
      cabled: placement === 'separate',
    });
  // The servers: the BMC keeps the server's own host number; with `shared` they alternate.
  for (const n of nodes) {
    add(`bmc-${n.index}`, n.hostname, t.bmc, n.hostId, (n.index - 1) % switches);
    const ip = own(n.index);
    if (ip && placement !== 'none') ports.at(-1)!.address = ip;
  }

  // Storage outside the servers: two controllers per SAN (four for a mirrored pair), one
  // management port per NAS. Controller A on switch A, B on B.
  for (const p of planStorages(config)) {
    if (p.kind === 'shared-file')
      add(`nas-${p.id}`, withName(config, t.nas(p.id), `nas-${p.id}`), t.mgmt, freeId(), 0);
    if (p.kind !== 'shared-block') continue;
    const arrays = p.main && isMetro(config.storage) ? ['A', 'B'] : [''];
    for (const array of arrays)
      ['A', 'B'].forEach((c, i) =>
        add(
          `san-${p.id}${array}-${c}`,
          withName(config, t.san(p.id, array), `san-${p.id}${array}`),
          t.controller(c),
          freeId(),
          i % switches,
        ),
      );
  }

  // Backup hosts on site, next to the backup server's switch.
  for (const h of backupHosts(config))
    if (!(h === 'pbs' && config.backup.pbsPlacement === 'remote'))
      add(`bmc-${h}`, withName(config, t.backupHost[h], h), t.bmc, freeId(), backupSwitch(config));

  return { placement, subnet, vlan, ports: [...ports, ...switchPorts] };
}

/** Ports cabled to cluster switch `index` (`shared`). */
export const oobOnSwitch = (p: OobPlan, index: number): OobPort[] =>
  p.ports.filter((x) => x.switch === index);

/** Cables the OOB network needs: to the OOB switch, or to the cluster switches. */
export const oobCables = (p: OobPlan): number => p.ports.filter((x) => x.cabled).length;
