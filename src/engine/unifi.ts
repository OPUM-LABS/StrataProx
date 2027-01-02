// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * What of Ubiquiti can be entered with its version: how its list of firmware calls it, and under
 * which names the holes are reported. Read by itself is none of it: UniFi OS throws a key away at
 * an update or a restart. Pure.
 */

export interface UniFiThing {
  /** As it is chosen and shown. */
  name: string;
  /** `product/platform` in Ubiquiti's list of firmware. */
  firmware: string;
  /** As the reports of holes name it, in small letters. */
  reported: readonly string[];
  /** It runs applications with versions of their own. */
  os?: true;
}

const os = (name: string, firmware: string, ...reported: string[]): UniFiThing => ({ name, firmware, reported: [...reported, 'unifi os'], os: true }); // prettier-ignore
const app = (name: string, firmware: string, ...reported: string[]): UniFiThing => ({ name, firmware, reported }); // prettier-ignore

export const UNIFI: readonly UniFiThing[] = [
  os('UniFi Cloud Gateway Ultra', 'unifi-dream/UDRULT', 'cloud gateways', 'ucg-ultra'),
  os('UniFi Cloud Gateway Max', 'unifi-dream/UCGMAX', 'cloud gateways', 'ucg-max'),
  os('UniFi Cloud Gateway Fiber', 'unifi-dream/UCGF', 'cloud gateways', 'ucg-fiber'),
  os('UniFi Dream Machine', 'unifi-dream/UDM', 'dream machines', 'udm'),
  os('UniFi Dream Machine Pro', 'unifi-dream/UDMPRO', 'dream machines', 'udm-pro'),
  os('UniFi Dream Machine SE', 'unifi-dream/UDMPROSE', 'dream machines', 'udm-se'),
  os('UniFi Dream Machine Pro Max', 'unifi-dream/UDMPROMAX', 'dream machines', 'udm-pro-max'),
  os('UniFi Dream Router', 'unifi-dream/UDR', 'dream routers', 'udr'),
  os('UniFi Dream Router 7', 'unifi-dream/UDR7', 'dream routers', 'udr7'),
  os('UniFi Dream Router 5G', 'unifi-dream/UDR5G', 'dream routers', 'udr-5g'),
  os('UniFi Dream Wall', 'unifi-dream/UDW', 'dream wall', 'udw'),
  os('UniFi Express', 'unifi-dream/UX', 'express', 'unifi express'),
  os('UniFi Express 7', 'unifi-dream/UXMAX', 'express 7'),
  os('UniFi Enterprise Fortress Gateway', 'unifi-dream/UDMENT', 'enterprise fortress gateway', 'enterprise firewalls', 'efg'), // prettier-ignore
  app('UniFi Gateway (UXG)', 'unifi-firmware/UXG', 'unifi gateways'),
  os('UniFi Cloud Key Gen2', 'unifi-cloudkey/UCKG2', 'cloud keys', 'uck'),
  os('UniFi Cloud Key Gen2 Plus', 'unifi-cloudkey/UCKP', 'cloud keys', 'uckp'),
  os('UniFi NVR', 'unifi-nvr/UNVR', 'network video recorders', 'unvr'),
  os('UniFi NVR Pro', 'unifi-nvr/UNVRPRO', 'network video recorders', 'unvr-pro', 'unvr pro'),
  os('UniFi NAS 2', 'unifi-drive/UNAS2', 'network attached storage', 'unas-2'),
  os('UniFi NAS 4', 'unifi-drive/UNAS4', 'network attached storage', 'unas-4'),
  os('UniFi NAS Pro', 'unifi-drive/UNASPRO', 'network attached storage', 'unas-pro'),
  os('UniFi OS Server', 'unifi-os-server/linux-x64', 'unifi os server'),
  app('UniFi Network', 'unifi-controller/debian', 'unifi network application', 'unifi network server', 'unifi network controller'), // prettier-ignore
  app('UniFi Protect', 'unifi-protect/uos-deb11-arm64', 'unifi protect application'),
  app('UniFi Access', 'unifi-access/uos-deb11-arm64', 'unifi access application'),
  app('UniFi Talk', 'unifi-talk/uos-deb11-arm64', 'unifi talk application'),
];
export const uniFiOf = (name: string): UniFiThing | undefined => UNIFI.find((u) => u.name === name);
