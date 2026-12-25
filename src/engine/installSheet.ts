import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { hasCeph, storageNodes } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { formatTb, osdLayout } from './cephCapacity.ts';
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
  const ports = p.links.flatMap((l) => l.members);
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
  const onBoot = storage.primary === 'zfs-replication' && storage.zfs.place !== 'own';
  const gb = onBoot ? storage.zfs.systemDiskTb * 1000 : storage.bootDiskGb;
  const num = MESSAGES[locale].common.num;
  const size = gb >= 1000 ? num(formatTb(gb / 1000)) : gb > 0 ? `${num(String(gb))} GB` : '';
  return t.boot[storage.bootDisk](size);
}

/** The disks that hold data later and must not be chosen in the installer; '' = there are none. */
export function dataDisksInWords(config: ProjectConfig, node: number, locale: Locale): string {
  const { storage } = config;
  const size = (tb: number) => MESSAGES[locale].common.num(formatTb(tb));
  if (hasCeph(config) && storageNodes(config).includes(node)) {
    const l = osdLayout(config, node);
    return `${l.osdsPerNode} × ${size(l.osdSizeTb)}`;
  }
  return storage.primary === 'zfs-replication' && storage.zfs.place === 'own'
    ? `${storage.zfs.disksPerNode} × ${size(storage.zfs.diskSizeTb)}`
    : '';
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
  return [
    [t.start, t.startText],
    [t.disk, [bootDisksInWords(config, locale), data && t.leave(data)].filter(Boolean).join(' ')],
    [t.country, `${country.toUpperCase()} · ${timezone} · ${keyboard}`],
    [t.password, t.passwordText],
    [t.interface, managementInWords(config, plan, node, locale) ?? t.anyPort],
    ...(mgmt?.id ? [[t.vlan, t.vlanText(mgmt.id)] as [string, string]] : []),
    [t.hostname, info.fqdn],
    [t.address, cidr ?? '?'],
    [t.gateway, addressing.gateway],
    [t.dns, addressing.dnsServer],
    [t.end, t.endText(cidr?.split('/')[0] ?? '?')],
  ];
}
