// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { nodeCidr, nodeInfo } from './networkRenderer.ts';

/**
 * Answer file for the Proxmox VE automated installer (PLAN.md v1.4 item 3), one per server.
 * Format: https://pve.proxmox.com/wiki/Automated_Installation#Answer_File_Format_2 (kebab-case keys, ISO 8.4+).
 * The root password and the boot disks stay for the user to fill in: the file does not
 * validate until they are set, so the installer cannot wipe a disk nobody chose.
 */

export interface AnswerFile {
  node: number;
  hostname: string;
  fqdn: string;
  filename: string;
  /** Management address with prefix, e.g. 10.10.10.11/24; null when it does not fit. */
  cidr: string | null;
  text: string;
}

const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** Name of the first port carrying management on this server, when it is a real name. */
function managementPort(config: ProjectConfig, node: number, plan: NetworkPlan): string | null {
  const p = planForNode(config, node, plan);
  const link = p.assignments.find((a) => a.role === 'management')?.link;
  const nic = p.links.find((l) => l.name === link)?.members[0];
  return nic && nic.name !== nic.slot ? nic.name : null;
}

export function renderAnswerFile(
  config: ProjectConfig,
  node: number,
  plan: NetworkPlan,
  locale: Locale = 'en',
): AnswerFile {
  const t = MESSAGES[locale].engine.install;
  const info = nodeInfo(config, node);
  const a = config.network.addressing;
  const i = config.install;
  const mgmt = a.vlans.management;
  const cidr = mgmt ? nodeCidr(info, 'management', mgmt.subnet) : null;
  const port = managementPort(config, node, plan);
  const filename = `answer-${info.hostname}.toml`;
  const lines: string[] = [
    t.header(info.hostname),
    t.prepare(filename),
    '',
    '[global]',
    `keyboard = ${q(i.keyboard)}`,
    `country = ${q(i.country)}`,
    `fqdn = ${q(info.fqdn)}`,
    `mailto = ${q(i.mailto || `root@${a.domain}`)}`,
    `timezone = ${q(i.timezone)}`,
    t.password,
    '# root-password-hashed = "$6$..."',
    '',
    '[network]',
    'source = "from-answer"',
    `cidr = ${q(cidr ?? '')}`,
    `dns = ${q(a.dnsServer)}`,
    `gateway = ${q(a.gateway)}`,
  ];
  if (port) lines.push(t.portKnown, `filter.ID_NET_NAME = ${q(port)}`);
  else lines.push(t.portUnknown, '# filter.ID_NET_NAME_MAC = "*e43d1afa379a"');
  if (mgmt?.id != null) {
    if (config.meta.pveVersion === 9)
      lines.push('', t.vlan93, '[network.vlan]', `vid = ${mgmt.id}`);
    else lines.push('', t.vlanPve8(mgmt.id));
  }
  lines.push('', '[disk-setup]');
  if (config.storage.bootDisk === 'zfs-mirror')
    lines.push(
      'filesystem = "zfs"',
      'zfs.raid = "raid1"',
      t.disksMirror,
      '# disk-list = ["<disk 1>", "<disk 2>"]',
    );
  else
    lines.push(
      'filesystem = "ext4"',
      config.storage.bootDisk === 'hw-raid' ? t.diskRaid : t.diskSingle,
      '# disk-list = ["<disk>"]',
    );
  lines.push(t.diskFilter, '# filter.ID_SERIAL = "Samsung_SSD_*"', '');
  return {
    node,
    hostname: info.hostname,
    fqdn: info.fqdn,
    filename,
    cidr,
    text: lines.join('\n'),
  };
}

/**
 * Commands that install Proxmox's tool on a Debian machine. It exists only as a Debian
 * package for 64-bit Intel/AMD (checked 2026-12-19); the repository is the one
 * Proxmox's guide for installing on Debian names. Run as root.
 */
export function isoToolCommands(pveVersion: 8 | 9, locale: Locale = 'en'): string {
  const t = MESSAGES[locale].engine.install;
  const suite = pveVersion === 9 ? 'trixie' : 'bookworm';
  const key =
    pveVersion === 9 ? 'proxmox-archive-keyring-trixie.gpg' : 'proxmox-release-bookworm.gpg';
  const keyring = `/usr/share/keyrings/${key}`;
  return [
    t.wsl,
    '# wsl --install -d Debian',
    t.debianCheck(pveVersion === 9 ? 13 : 12),
    'cat /etc/os-release',
    t.addRepo,
    'apt update && apt install -y wget ca-certificates',
    `wget https://enterprise.proxmox.com/debian/${key} -O ${keyring}`,
    `echo "deb [arch=amd64 signed-by=${keyring}] http://download.proxmox.com/debian/pve ${suite} pve-no-subscription" > /etc/apt/sources.list.d/proxmox.list`,
    t.installTool,
    'apt update && apt install -y proxmox-auto-install-assistant xorriso whois',
  ].join('\n');
}

/** Commands to check the answer files and build an installation ISO per server. */
export function prepareIsoCommands(
  files: AnswerFile[],
  pveVersion: 8 | 9,
  locale: Locale = 'en',
): string {
  const t = MESSAGES[locale].engine.install;
  const iso = `proxmox-ve_${pveVersion}.x-1.iso`;
  return [
    t.hash,
    'mkpasswd --method=sha-512',
    t.build,
    ...files.flatMap((f) => [
      `proxmox-auto-install-assistant validate-answer ${f.filename}`,
      `proxmox-auto-install-assistant prepare-iso ${iso} --fetch-from iso --answer-file ${f.filename} --output ${f.hostname}-auto.iso`,
    ]),
  ].join('\n');
}

/** What the service fills into an answer it sends to the installer (v2.0 item 6). */
export interface FetchedAnswer {
  /** `$6$…`: the installer writes it to /etc/shadow as it is. */
  passwordHash: string;
  /** MAC address of the port that carries management, as the installer reported it. */
  managementMac: string;
  /**
   * Picks the boot disks by a udev property, or names them (`list`: device names such as
   * `sda nvme0n1`); everything on them is erased.
   */
  bootDisks: BootDisks;
  /** The service's address and certificate, as the installer reached it. */
  base: string;
  fingerprint: string;
  /** Sent back with the report, so only this server's report counts. */
  reportToken: string;
  /** Names the script that installs the deploy key at the first boot. */
  firstBootToken: string;
}

/** A value for a udev filter: letters, digits and few signs, `*` as wildcard. */
export const FILTER_PATTERN = /^[A-Za-z0-9_.:*-]{1,128}$/;

export interface BootDisks {
  property: 'ID_SERIAL' | 'ID_MODEL' | 'list';
  pattern: string;
}

/** Device names as the installer sees them (sda, nvme0n1, vda), up to 8, or null. */
export function diskNames(text: string): string[] | null {
  const names = text.split(/[\s,]+/).filter(Boolean);
  const ok =
    names.length > 0 && names.length <= 8 && names.every((n) => /^[a-z][a-z0-9]{1,31}$/.test(n));
  return ok && new Set(names).size === names.length ? names : null;
}

/**
 * Whether the choice of boot disks can go into an answer; a pattern of only `*` cannot, and a
 * mirror needs two named disks.
 */
export function bootDisksOk(
  b: { property: string; pattern: string },
  mirror = false,
): b is BootDisks {
  if (b.property === 'list') return (diskNames(b.pattern)?.length ?? 0) >= (mirror ? 2 : 1);
  return (
    (b.property === 'ID_SERIAL' || b.property === 'ID_MODEL') &&
    FILTER_PATTERN.test(b.pattern) &&
    !/^\*+$/.test(b.pattern)
  );
}

/**
 * An answer that installs nothing: the installer reads it, notes that it has to restart after an
 * error, and stops at the country, its first check. So a machine nobody assigned yet restarts
 * and asks again by itself; without this it stands at a prompt until someone types there. The
 * message stands in the error it prints. Each of the other lines would stop it as well, long
 * before a disk: no such time zone, no root password, no disk of that name.
 * https://github.com/proxmox/pve-installer: proxmox-auto-installer (reboot-on-error, parse_answer)
 */
export const waitAnswer = (message: string): string =>
  [
    '# Nothing is installed with this: the machine waits for StrataProx.',
    '[global]',
    'reboot-on-error = true',
    // ASCII only, so JSON writes it as TOML would.
    `country = ${JSON.stringify(message)}`,
    'timezone = "none"',
    'keyboard = "en-us"',
    'fqdn = "waits.home.arpa"',
    'mailto = "root@home.arpa"',
    '',
    '[network]',
    'source = "from-dhcp"',
    '',
    '[disk-setup]',
    'filesystem = "ext4"',
    'disk-list = ["strataprox-waits"]',
    '',
  ].join('\n');

/**
 * The answer for one server, complete: nothing left to fill in. Only the service makes it,
 * for a machine that was assigned to this server.
 */
export function fetchedAnswer(config: ProjectConfig, node: number, o: FetchedAnswer): string {
  const info = nodeInfo(config, node);
  const a = config.network.addressing;
  const i = config.install;
  const mgmt = a.vlans.management;
  const cidr = mgmt ? nodeCidr(info, 'management', mgmt.subnet) : null;
  if (!cidr) throw new Error('no management address');
  if (!bootDisksOk(o.bootDisks)) throw new Error('boot disk filter');
  const mac = o.managementMac.toLowerCase().replace(/[^0-9a-f]/g, '');
  if (mac.length !== 12) throw new Error('MAC address');
  const lines = [
    `# Proxmox VE automated installation for ${info.hostname}, sent by StrataProx.`,
    '[global]',
    `keyboard = ${q(i.keyboard)}`,
    `country = ${q(i.country)}`,
    `fqdn = ${q(info.fqdn)}`,
    `mailto = ${q(i.mailto || `root@${a.domain}`)}`,
    `timezone = ${q(i.timezone)}`,
    `root-password-hashed = ${q(o.passwordHash)}`,
    '',
    '[network]',
    'source = "from-answer"',
    `cidr = ${q(cidr)}`,
    `dns = ${q(a.dnsServer)}`,
    `gateway = ${q(a.gateway)}`,
    `filter.ID_NET_NAME_MAC = ${q(`*${mac}`)}`,
  ];
  if (mgmt?.id != null) lines.push('', '[network.vlan]', `vid = ${mgmt.id}`);
  lines.push('', '[disk-setup]');
  if (config.storage.bootDisk === 'zfs-mirror')
    lines.push('filesystem = "zfs"', 'zfs.raid = "raid1"');
  else lines.push('filesystem = "ext4"');
  lines.push(
    o.bootDisks.property === 'list'
      ? `disk-list = [${diskNames(o.bootDisks.pattern)!.map(q).join(', ')}]`
      : `filter.${o.bootDisks.property} = ${q(o.bootDisks.pattern)}`,
    '',
    '[post-installation-webhook]',
    `url = ${q(`${o.base}/install/done`)}`,
    `cert-fingerprint = ${q(o.fingerprint)}`,
    `auth-token = ${q(o.reportToken)}`,
    '',
    '[first-boot]',
    'source = "from-url"',
    // After pveproxy, which sets up root's keys: see firstBootScript.
    'ordering = "fully-up"',
    `url = ${q(`${o.base}/install/first-boot/${o.firstBootToken}`)}`,
    `cert-fingerprint = ${q(o.fingerprint)}`,
    '',
  );
  return lines.join('\n');
}
