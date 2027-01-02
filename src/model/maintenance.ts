// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { networkCidr } from '../lib/ipv4.ts';
import type { OobConfig, ProjectConfig, Vlan } from './schema.ts';
import { onlyForMaintenance } from './switches.ts';

/**
 * The network of the remote maintenance (iDRAC, iLO, IPMI, switches): one of its own, or that of the
 * management, as in many smaller installations. Everybody who needs its VLAN or its addresses asks
 * here: with the second, what stands in `network.oob` is only what it had before. Pure.
 */

type Of = Pick<ProjectConfig, 'network'>;

const management = (c: Of): Vlan => c.network.addressing.vlans.management;

/**
 * It is in the network of the management: somebody has said so, or has entered the very same
 * addresses and VLAN for it.
 */
export function inManagement(c: Of): boolean {
  const { oob } = c.network;
  if (oob.placement === 'none') return false;
  if (oob.uses === 'management') return true;
  const { id, subnet } = management(c);
  // On a switch for it alone its ports have no VLAN of their own anyway.
  return networkCidr(oob.subnet) === networkCidr(subnet) && (onlyForMaintenance(c) || oob.vlan === id); // prettier-ignore
}

/** Its addresses, and the VLAN its ports are in; null = no number. */
export function maintenanceNet(c: Of): Vlan {
  const { oob } = c.network;
  return inManagement(c)
    ? { id: management(c).id, subnet: management(c).subnet }
    : { id: onlyForMaintenance(c) ? null : oob.vlan, subnet: oob.subnet };
}

/** The same subnet as the management, and another VLAN: the switches could not tell who is where. */
export const sharesAddressesOnly = (c: Of): boolean =>
  c.network.oob.placement !== 'none' &&
  !inManagement(c) &&
  networkCidr(c.network.oob.subnet) === networkCidr(management(c).subnet);

/**
 * Into the network of the management. Its numbers are counted anew, beside what is there. Without any
 * remote maintenance so far it runs over the switches of the cluster, where that network is.
 */
export function withManagementNet(c: ProjectConfig): ProjectConfig {
  const oob: OobConfig = { ...c.network.oob, uses: 'management' };
  if (oob.placement === 'none') oob.placement = 'shared';
  delete oob.hosts;
  return { ...c, network: { ...c.network, oob } };
}
