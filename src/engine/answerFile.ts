import { MESSAGES, type Locale } from '../i18n/index.ts';
import { hostCidr } from '../lib/ipv4.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { nodeInfo } from './networkRenderer.ts';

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
  const cidr = mgmt ? hostCidr(mgmt.subnet, info.hostId) : null;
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
      '# disk-list = ["sda", "sdb"]',
    );
  else
    lines.push(
      'filesystem = "ext4"',
      config.storage.bootDisk === 'hw-raid' ? t.diskRaid : t.diskSingle,
      '# disk-list = ["sda"]',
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

/** Commands to build an installation ISO per server from the answer files. */
export function prepareIsoCommands(files: AnswerFile[], pveVersion: 8 | 9): string {
  const iso = `proxmox-ve_${pveVersion}.x-1.iso`;
  return [
    'apt install proxmox-auto-install-assistant xorriso',
    ...files.flatMap((f) => [
      `proxmox-auto-install-assistant validate-answer ${f.filename}`,
      `proxmox-auto-install-assistant prepare-iso ${iso} --fetch-from iso --answer-file ${f.filename} --output ${f.hostname}-auto.iso`,
    ]),
  ].join('\n');
}
