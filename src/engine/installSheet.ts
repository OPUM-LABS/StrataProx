// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { bootDiskGb, disksOn, planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { formatTb } from './cephCapacity.ts';
import { nodeCidr, nodeInfo } from './networkRenderer.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';

/**
 * What somebody needs in front of a server, with an installer that asks: its answers, screen by
 * screen, for exactly this server. Which disks to take and which to leave alone, and which hole
 * at the back is the port the plan calls `nic1`. Pure.
 */

const ordinal = (n: number, locale: Locale) =>
  locale === 'de' ? `${n}.` : `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`; // prettier-ignore

/** `nic1, the 2nd 1 GbE port`: the name of the plan, and how to find it at the machine. */
export function portInWords(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  slot: string,
  locale: Locale,
): string {
  const M = MESSAGES[locale];
  const p = planForNode(config, node, plan);
  // All it has at the back, also those that lead straight to another server or to nothing.
  const ports = p.nics;
  const mine = ports.find((m) => m.slot === slot);
  if (!mine) return slot;
  // The slots count from the slowest port to the fastest, each speed in its order at the back.
  const same = [...new Set(ports.filter((m) => m.speed === mine.speed).map((m) => m.slot))].sort(
    (a, b) => a.localeCompare(b, 'en', { numeric: true }),
  );
  const speed = M.common.num(NIC_SPEED_LABEL[mine.speed]);
  const place = ordinal(same.indexOf(slot) + 1, locale);
  return M.engine.install.sheet.port(mine.name, place, speed, same.length);
}

/** What the port with the management network is called on this server; null = on none. */
export function managementNic(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
): string | null {
  const p = planForNode(config, node, plan);
  const link = p.assignments.find((a) => a.role === 'management')?.link;
  return p.links.find((l) => l.name === link)?.members[0]?.name ?? null;
}

/** The port that carries the management network on this server, in words; null = on none. */
export function managementInWords(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  locale: Locale,
): string | null {
  const p = planForNode(config, node, plan);
  const link = p.assignments.find((a) => a.role === 'management')?.link;
  const slot = p.links.find((l) => l.name === link)?.members[0]?.slot;
  return slot ? portInWords(config, plan, node, slot, locale) : null;
}

/** The boot disks as planned, `2 disks of 480 GB, mirrored`; the size is '' when not given. */
export function bootDisksInWords(config: ProjectConfig, locale: Locale): string {
  const t = MESSAGES[locale].engine.install.sheet;
  const { storage } = config;
  const { gb } = bootDiskGb(config);
  const num = MESSAGES[locale].common.num;
  const size = gb >= 1000 ? num(formatTb(gb / 1000)) : gb > 0 ? `${num(String(gb))} GB` : '';
  return t.boot[storage.bootDisk](size);
}

/** The disks that hold data later and must not be chosen in the installer; '' = there are none. */
export function dataDisksInWords(config: ProjectConfig, node: number, locale: Locale): string {
  const size = (tb: number) => MESSAGES[locale].common.num(formatTb(tb));
  const sets = new Map<number, number>();
  for (const p of planStorages(config)) {
    const set = disksOn(config, p, node);
    if (set) sets.set(set.sizeTb, (sets.get(set.sizeTb) ?? 0) + set.disks);
  }
  return [...sets].map(([tb, n]) => `${n} × ${size(tb)}`).join(' + ');
}

/** The screens of the installer with the answers for this server, in their order. */
export function installSheet(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  locale: Locale,
): [string, string][] {
  const t = MESSAGES[locale].engine.install.sheet;
  const info = nodeInfo(config, node);
  const { addressing } = config.network;
  const { country, timezone, keyboard } = config.install;
  const mgmt = addressing.vlans.management;
  const cidr = mgmt ? nodeCidr(info, 'management', mgmt.subnet) : null;
  const data = dataDisksInWords(config, node, locale);
  // The switch port puts it into its VLAN: with a tag of its own the server would not be reached.
  const bySwitch = planForNode(config, node, plan).assignments.some((a) => a.role === 'management' && a.vlan === null); // prettier-ignore
  return [
    [t.start, t.startText],
    [t.disk, [bootDisksInWords(config, locale), data && t.leave(data)].filter(Boolean).join(' ')],
    [t.country, `${country.toUpperCase()} · ${timezone} · ${keyboard}`],
    [t.password, t.passwordText],
    [t.interface, managementInWords(config, plan, node, locale) ?? t.anyPort],
    ...(mgmt?.id ? [[t.vlan, bySwitch ? t.vlanEmpty(mgmt.id) : t.vlanText(mgmt.id)] as [string, string]] : []), // prettier-ignore
    [t.hostname, info.fqdn],
    [t.address, cidr ?? '?'],
    [t.gateway, addressing.gateway],
    [t.dns, addressing.dnsServer],
    [t.end, t.endText(cidr?.split('/')[0] ?? '?')],
  ];
}
