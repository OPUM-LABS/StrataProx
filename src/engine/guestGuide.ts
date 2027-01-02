// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from '../lib/omit.ts';
import { usesPbs } from '../model/backupTargets.ts';
import { guestVlanId, guestVlans } from './guestVlans.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { containsIp } from '../lib/ipv4.ts';
import { planStorages, type PlanStorage, isLocal } from '../model/extraStorage.ts';
import {
  GUEST_TAG,
  isGraphics,
  type Guest,
  type GuestDevice,
  type GuestKind,
  type SharedFolder,
  type GuestDisk,
} from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { Mapping, ServerFacts } from '../model/serverFacts.ts';
import { chosenCommands, devicesRead, graphicsCommands, mappingsOf } from './deviceChoice.ts';
import { chosenSystem, downloadTemplate } from './containerSystems.ts';
import { chosenImage, driversOf } from './guestImages.ts';
import { mainBridge } from './mainBridge.ts';
import { moreBridges } from './moreBridges.ts';
import { guestNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * Guide for virtual machines and containers (PLAN.md v1.26): VM or container, the settings
 * worth choosing and why, sharing devices of the host, and the commands that create a guest
 * on the plan's own storage and networks. Pure; the page only shows what this returns.
 */

const PVE = 'https://pve.proxmox.com/pve-docs/';
const QM = `${PVE}chapter-qm.html`;
const PCT = `${PVE}chapter-pct.html`;

// ------------------------------------------------------------------- VM or container

/** What the guest needs; each one speaks for a VM or for a container. */
export const GUEST_NEEDS = [
  'windows',
  'docker',
  'liveMigration',
  'untrusted',
  'kernel',
  'light',
  'shareGpu',
] as const;
export type GuestNeed = (typeof GUEST_NEEDS)[number];
const FOR_CONTAINER: readonly GuestNeed[] = ['light', 'shareGpu'];

export interface GuestDecision {
  choice: 'vm' | 'container';
  /** Needs that decide it. */
  because: GuestNeed[];
  /** Needs the choice does not serve: one guest for each part is the way out. */
  against: GuestNeed[];
}

/** A need only a VM can serve decides; without any need a VM is the safe choice. */
export function decideGuest(needs: readonly GuestNeed[]): GuestDecision {
  const vm = needs.filter((n) => !FOR_CONTAINER.includes(n));
  const container = needs.filter((n) => FOR_CONTAINER.includes(n));
  return vm.length === 0 && container.length > 0
    ? { choice: 'container', because: container, against: [] }
    : // A small service runs well in a VM too; only a shared GPU is a real conflict.
      { choice: 'vm', because: vm, against: container.filter((n) => n === 'shareGpu') };
}

// ------------------------------------------------------------------- from the plan

export type CpuReason = 'single' | 'nested' | 'same' | 'cluster';
export interface CpuAdvice {
  type: 'host' | 'x86-64-v2-AES';
  reason: CpuReason;
  /** The CPU all servers share, for `same`. */
  model?: string;
}

/** CPU type of new VMs: `host` only where no live migration to another CPU can happen. */
export function cpuAdvice(
  config: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
): CpuAdvice {
  const nodes = allNodes(config);
  if (nodes.length === 1) return { type: 'host', reason: 'single' };
  if (config.backup.features.nestedVirt) return { type: 'host', reason: 'nested' };
  const models = nodes.map((n) => servers[String(n.index)]?.cpu?.model ?? '');
  return models[0] && models.every((m) => m === models[0])
    ? { type: 'host', reason: 'same', model: models[0] }
    : { type: 'x86-64-v2-AES', reason: 'cluster' };
}

export interface GuestNetwork {
  id: string;
  label: string;
  bridge: string;
  tag: number | null;
  gateway: string;
  /** Its range of addresses, where the plan knows one. */
  subnet?: string;
  /** Of a VNet in a VLAN zone: the bridge below it and its VLAN there, the same network on the wire. */
  wire?: { bridge: string; tag: number };
  /** Guests can also be in any VLAN on it, as `vmbr1 VLAN 20`. */
  vlans?: boolean;
}

/**
 * Networks a guest can join: the VNets with SDN and, last, the bridge below them without a VNet;
 * else the VM VLAN on the guest bridge.
 */
export function guestNetworks(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): GuestNetwork[] {
  const { stack, sdn } = config.network;
  const bridge = mainBridge(config);
  const more = moreBridges(config).map((b): GuestNetwork => ({
    id: b.name,
    label: [b.name, b.note, b.subnet].filter(Boolean).join(' · '),
    ...{ bridge: b.name, tag: null, gateway: '', vlans: b.vlanAware },
    ...(b.subnet && { subnet: b.subnet }),
  }));
  const beside = guestVlans(config).map((v): GuestNetwork => ({
    id: guestVlanId(config, v.vlan),
    label: [v.name || bridge, `VLAN ${v.vlan}`, v.subnet].filter(Boolean).join(' · '),
    ...{ bridge, tag: v.vlan, gateway: '' },
    ...(v.subnet && { subnet: v.subnet }),
  }));
  if (stack === 'sdn' && sdn.vnets.length > 0) {
    // The untagged network of the bridge, if the servers have an address in it.
    const on = plan.assignments.find((a) => a.hostAddressed && a.iface === bridge);
    const { gateway } = config.network.addressing;
    return [
      ...sdn.vnets.map((v) => ({
        id: v.id,
        label: [v.id, v.alias, v.subnet].filter(Boolean).join(' · '),
        bridge: v.id,
        tag: null,
        gateway: v.gateway,
        ...(v.subnet && { subnet: v.subnet }),
        ...(sdn.zoneType === 'vlan' && { wire: { bridge, tag: v.tag } }),
      })),
      ...beside,
      {
        id: bridge,
        label: [bridge, MESSAGES[locale].guests.withoutVnet, on?.subnet]
          .filter(Boolean)
          .join(' · '),
        bridge,
        tag: null,
        gateway: on?.subnet && containsIp(on.subnet, gateway) ? gateway : '',
        ...(on?.subnet && { subnet: on.subnet }),
        // A cluster that runs can have VMs in a VLAN of the bridge that is no VNet (round 30).
        ...(config.meta.running === true && { vlans: true }),
      },
      ...more,
    ];
  }
  const vm = guestNetwork(config);
  return [
    {
      id: bridge,
      label: [bridge, vm?.id ? `VLAN ${vm.id}` : '', vm?.subnet].filter(Boolean).join(' · '),
      bridge,
      tag: vm?.id ?? null,
      gateway: '',
      ...(vm?.subnet && { subnet: vm.subnet }),
    },
    ...beside,
    ...more,
  ];
}

/** The network with this name, also a VLAN on a bridge that passes all of them on. */
export function networkCalled(
  networks: readonly GuestNetwork[],
  id: string,
): GuestNetwork | undefined {
  const known = networks.find((n) => n.id === id);
  if (known) return known;
  const [, name, tag] = /^(\S+) VLAN (\d+)$/.exec(id) ?? [];
  const on = networks.find((n) => n.vlans && n.id === name);
  // A VLAN of its own: the range of the bridge says nothing about it.
  return on && { ...omit(on, 'subnet'), id, label: `${id} · ${on.label}`, tag: Number(tag), vlans: false };
}

/** Storages of the plan that hold guest disks. */
export const guestStorages = (config: ProjectConfig, container: boolean): PlanStorage[] =>
  planStorages(config).filter((s) => s.content.includes(container ? 'rootdir' : 'images'));

const storageFor = (config: ProjectConfig, content: 'iso' | 'vztmpl') =>
  planStorages(config).find((s) => s.content.includes(content))?.id ?? 'local';

/** A plain LVM on a SAN has no thin provisioning, so it gains nothing from TRIM. */
const thin = (s: PlanStorage | undefined) => s?.kind !== 'shared-block';

/** Only on one server: a guest there cannot start elsewhere without a copy. */
export const local = (s: PlanStorage | undefined) => s !== undefined && isLocal(s);

// ------------------------------------------------------------------- the guide

export interface GuideItem {
  id: string;
  title: string;
  text: string;
  doc?: string;
}
export type GuideSectionId = 'vm' | 'windows' | 'container' | 'mistakes';
export interface GuideSection {
  id: GuideSectionId;
  title: string;
  intro: string;
  items: GuideItem[];
}

export function guestGuide(
  config: ProjectConfig,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): GuideSection[] {
  const t = MESSAGES[locale].guests;
  const cpu = cpuAdvice(config, servers);
  const main = guestStorages(config, false)[0];
  const item = (id: string, x: { title: string; text: string }, doc?: string): GuideItem => ({
    id,
    title: x.title,
    text: x.text,
    doc,
  });
  const { vm, windows: w, container: c, mistakes: e } = t.guide;
  return [
    {
      id: 'vm',
      title: vm.title,
      intro: vm.intro,
      items: [
        item('agent', vm.agent, `${QM}#qm_qemu_agent`),
        item('virtio', vm.virtio, `${QM}#qm_hard_disk`),
        {
          id: 'cpu',
          title: vm.cpu.title(cpu.type),
          text:
            cpu.reason === 'same' ? vm.cpu.reason.same(cpu.model ?? '') : vm.cpu.reason[cpu.reason],
          doc: `${QM}#_cpu_type`,
        },
        item('memory', vm.memory, `${QM}#qm_memory`),
        {
          id: 'discard',
          title: vm.discard.title,
          text: thin(main) ? vm.discard.thin(main?.id ?? '') : vm.discard.thick(main?.id ?? ''),
          doc: `${QM}#qm_hard_disk_discard`,
        },
        item('cloudInit', vm.cloudInit, `${QM}#qm_cloud_init`),
        {
          id: 'backup',
          title: vm.backup.title,
          text: usesPbs(config) ? vm.backup.pbs : vm.backup.other,
          doc: `${QM}#qm_qga_fsfreeze`,
        },
        item('start', vm.start, `${QM}#qm_startup_and_shutdown`),
      ],
    },
    {
      id: 'windows',
      title: w.title,
      intro: w.intro,
      items: [
        item('firmware', w.firmware, `${QM}#qm_bios_and_uefi`),
        item('tpm', w.tpm, `${QM}#qm_tpm`),
        item('drivers', w.drivers, `${QM}#qm_hard_disk_bus`),
        item('tools', w.tools, `${QM}#_install_guest_agent`),
        item('secureBoot', w.secureBoot, `${QM}#qm_secure_boot_ca_expiration`),
      ],
    },
    {
      id: 'container',
      title: c.title,
      intro: c.intro,
      items: [
        item('unprivileged', c.unprivileged, `${PCT}#_unprivileged_containers`),
        item('docker', c.docker, `${PCT}#chapter_pct`),
        item('limits', c.limits, `${PCT}#pct_memory`),
        item('swap', c.swap, `${PCT}#pct_memory`),
        item('media', c.media),
        item('mounts', c.mounts, `${PCT}#_bind_mount_points`),
        item('permissions', c.permissions, `${PCT}#_unprivileged_containers`),
        item('nas', c.nas, `${PCT}#_bind_mount_points`),
        item('nested', c.nested, `${PCT}#_bind_mount_points`),
        item('migration', c.migration, `${PCT}#pct_migration`),
        item('updates', c.updates, `${PCT}#pct_container_images`),
      ],
    },
    {
      id: 'mistakes',
      title: e.title,
      intro: e.intro,
      items: [
        item('snapshot', e.snapshot, `${QM}#qm_snapshots`),
        item('privileged', e.privileged, `${PCT}#_privileged_containers`),
        item('emulated', e.emulated, `${QM}#_emulated_devices_and_paravirtualized_devices`),
        item('agentOff', e.agentOff, `${QM}#qm_qga_enable`),
        item('hostApps', e.hostApps),
        item('bindBackup', e.bindBackup, `${PCT}#_backup_of_container_mount_points`),
      ],
    },
  ];
}

// ------------------------------------------------------------------- devices

/** Whether a part of the guide matters for this kind of guest; a guest shows only those. */
export function guideApplies(section: GuideSectionId, kind: GuestKind): boolean {
  if (section === 'mistakes') return true;
  if (section === 'container') return kind === 'container';
  return section === 'windows' ? kind === 'windows' : kind !== 'container';
}

/** The common mistakes that only one of the two kinds can have. */
const MISTAKES_OF: Record<string, 'vm' | 'container'> = {
  privileged: 'container',
  bindBackup: 'container',
  emulated: 'vm',
  agentOff: 'vm',
};

/** The topics of the guide that matter for this guest. */
/** Cloud images are of Linux; and what a storage does with deleted space is told of the main one. */
const LINUX_ONLY: readonly string[] = ['cloudInit'];

export function guideItems(guide: readonly GuideSection[], guest: Guest): GuideItem[] {
  const kind = guest.kind === 'container' ? 'container' : 'vm';
  return (
    guide
      .filter((s) => guideApplies(s.id, guest.kind))
      .flatMap((s) => s.items)
      .filter((i) => (MISTAKES_OF[i.id] ?? kind) === kind)
      .filter((i) => guest.kind !== 'windows' || !LINUX_ONLY.includes(i.id))
      // Its disks are elsewhere: then that sentence is about another storage.
      .filter((i) => i.id !== 'discard' || guest.storage === '')
      .filter((i) => guest.folders.length > 0 || !['nas', 'nested', 'bindBackup'].includes(i.id))
  );
}

export const devicesFor = (kind: GuestKind): readonly GuestDevice[] =>
  kind === 'container' ? ['none', 'intel', 'amd', 'igpu', 'nvidia', 'usb'] : ['none', 'pci', 'usb'];

export const DEVICE_DOCS: Record<Exclude<GuestDevice, 'none'>, string> = {
  intel: `${PCT}#pct_options`,
  amd: `${PCT}#pct_options`,
  igpu: `${PCT}#pct_options`,
  nvidia: `${PCT}#pct_options`,
  pci: `${QM}#qm_pci_passthrough`,
  usb: `${QM}#qm_usb_passthrough`,
};
/** Intel and AMD have one text in the guide. */
export const deviceTopic = (d: Exclude<GuestDevice, 'none'>) => (isGraphics(d) ? 'igpu' : d);
export const VIRTIOFS_DOC = `${QM}#qm_virtiofs`;
export const BIND_DOC = `${PCT}#_bind_mount_points`;
export const MAPPING_DOC = `${QM}#resource_mapping`;

export const DEFAULT_FOLDER: SharedFolder = {
  host: '/mnt/bindmounts/media',
  guest: '/mnt/media',
  nested: false,
};

/** Creates a cluster-wide mapping: one name, and what it stands for on each server. */
const mapping = (type: 'usb' | 'dir', id: string, nodes: readonly string[], what: string) =>
  [
    `pvesh create /cluster/mapping/${type} --id ${id}`,
    ...nodes.map((n) => `--map 'node=${n},${what}'`),
  ].join(' \\\n  ');

/** Commands that give guest `id` a device of the host; `nodes` are the names of all servers. */
export function deviceCommands(
  device: Exclude<GuestDevice, 'none'>,
  id: number,
  {
    container,
    nodes,
    ...files
  }: { container: boolean; nodes: readonly string[] } & Pick<Guest, 'deviceCard' | 'deviceAccess'>,
  locale: Locale = 'en',
): string[] {
  const t = MESSAGES[locale].guests.comments;
  const cluster = nodes.length > 1;
  switch (device) {
    case 'intel':
    case 'amd':
    case 'igpu':
      return [
        `ls -l /dev/dri   # ${t.renderNode}`,
        ...graphicsCommands(id, 'renderD128', files, locale),
      ];
    case 'nvidia':
      return [
        `nvidia-smi   # ${t.nvidiaHost}`,
        `nvidia-modprobe -u -c=0   # ${t.nvidiaNodes}`,
        `pct set ${id} --dev0 /dev/nvidia0,mode=0666 --dev1 /dev/nvidiactl,mode=0666`,
        `pct set ${id} --dev2 /dev/nvidia-uvm,mode=0666 --dev3 /dev/nvidia-uvm-tools,mode=0666`,
        `pct reboot ${id}`,
        `# ${t.nvidiaGuest}`,
      ];
    case 'pci':
      return cluster
        ? [
            `lspci -nn | grep -Ei 'vga|3d|display'   # ${t.findCard}`,
            `# ${t.mapCard}`,
            `qm set ${id} --machine q35 --hostpci0 mapping=gpu,pcie=1`,
          ]
        : [
            `lspci -nn | grep -Ei 'vga|3d|display'   # ${t.findCard}`,
            `qm set ${id} --machine q35 --hostpci0 '<PCI-ADDRESS>,pcie=1'   # ${t.pciExample}`,
          ];
    case 'usb':
      if (container)
        return [
          `ls -l /dev/serial/by-id   # ${t.usbSerial}`,
          `pct set ${id} --dev0 /dev/ttyUSB0,gid=20   # ${t.dialout}`,
          `pct reboot ${id}`,
        ];
      return cluster
        ? [
            `lsusb   # ${t.usbFind}`,
            `# ${t.mapUsb}`,
            mapping('usb', 'usb-stick', nodes, 'id=<VENDOR:PRODUCT>'),
            `qm set ${id} --usb0 mapping=usb-stick`,
          ]
        : [`lsusb   # ${t.usbFind}`, `qm set ${id} --usb0 'host=<VENDOR:PRODUCT>'`];
  }
}

// ------------------------------------------------------------------- shared folders

export const mappingOfFolder = (host: string, mappings: readonly Mapping[]) =>
  mappings.find((m) => m.type === 'dir' && m.maps.some((x) => x.path === host));

/** Name of each folder's mapping, from the last part of its path; also its tag in the VM. */
export function folderTags(
  folders: readonly SharedFolder[],
  /** The mappings that are there: one of the same folder is used as it is. */
  mappings: readonly Mapping[] = [],
): string[] {
  const tags: string[] = [];
  const names = mappings.map((m) => m.id);
  for (const { host } of folders) {
    const there = mappingOfFolder(host, mappings);
    if (there) {
      tags.push(there.id);
      continue;
    }
    const last = host
      .split('/')
      .at(-1)!
      .replace(/[^A-Za-z0-9_-]/g, '-');
    const base = /^[A-Za-z]./.test(last) ? last : `dir-${last}`;
    let tag = base;
    for (let n = 2; tags.includes(tag) || names.includes(tag); n++) tag = `${base}-${n}`;
    tags.push(tag);
  }
  return tags;
}

/** Commands that show folders of the host in guest `id`; a container's `disks` come first. */
export function folderCommands(
  folders: readonly SharedFolder[],
  id: number,
  {
    container,
    nodes,
    disks = 0,
    mappings = [],
  }: {
    container: boolean;
    nodes: readonly string[];
    disks?: number;
    mappings?: readonly Mapping[];
  },
  locale: Locale = 'en',
): string[] {
  const t = MESSAGES[locale].guests.comments;
  const cluster = nodes.length > 1;
  const where = cluster ? t.everyServer : t.onHost;
  if (!container) {
    const tags = folderTags(folders, mappings);
    const isNew = folders.map((f) => !mappingOfFolder(f.host, mappings));
    return [
      `apt-get install -y virtiofsd   # ${cluster ? t.everyServer : t.virtiofsd}`,
      ...(isNew.includes(true) ? [`# ${t.mapFolder}`] : []),
      ...folders.flatMap((f, i) =>
        isNew[i] ? [mapping('dir', tags[i]!, nodes, `path=${f.host}`)] : [],
      ),
      [`qm set ${id}`, ...tags.map((tag, i) => `--virtiofs${i} dirid=${tag}`)].join(
        folders.length > 1 ? ' \\\n  ' : ' ',
      ),
    ];
  }
  // A mount point (`mp0`) is a plain bind without the mounts below the folder; those need
  // `rbind`, which only a raw LXC entry offers. `shared=1` lets the container migrate, and
  // without `replicate=0` a replication job fails on the bind mount.
  const points = folders.filter((f) => !f.nested);
  const entries = folders.filter((f) => f.nested);
  const conf = `/etc/pve/lxc/${id}.conf`;
  const options = cluster ? ',shared=1,replicate=0' : '';
  return [
    ...points.map((f) => `ls ${f.host}   # ${where}: ${t.folderThere}`),
    ...entries.map(
      (f) => `ls ${f.host}/* > /dev/null; findmnt -R ${f.host}   # ${where}: ${t.allMounts}`,
    ),
    ...(points.length > 0
      ? [
          [
            `pct set ${id}`,
            ...points.map((f, i) => `--mp${disks + i} ${f.host},mp=${f.guest}${options}`),
          ].join(points.length > 1 ? ' \\\n  ' : ' '),
        ]
      : []),
    ...(entries.length > 0
      ? [
          `# ${t.entryFirst}`,
          '{',
          ...entries.map(
            (f) =>
              `  echo 'lxc.mount.entry: ${f.host} ${f.guest.slice(1)} none rbind,create=dir 0 0'`,
          ),
          `  cat ${conf}`,
          `} > /root/${id}.conf`,
          `cp /root/${id}.conf ${conf}`,
        ]
      : []),
    `pct reboot ${id}`,
  ];
}

// ------------------------------------------------------------------- the commands

/**
 * A storage or network that is no longer in the plan falls back to the first. `purpose`,
 * `adopted` and `draft` say nothing to the commands.
 */
export type GuestSpec = Omit<Guest, 'purpose' | 'adopted' | 'draft'>;

export const GUEST_DEFAULTS: Record<
  GuestKind,
  Pick<GuestSpec, 'id' | 'name' | 'cores' | 'memoryGb' | 'diskGb'>
> = {
  linux: { id: 100, name: 'linux-vm', cores: 2, memoryGb: 4, diskGb: 32 },
  cloud: { id: 100, name: 'debian-vm', cores: 2, memoryGb: 4, diskGb: 32 },
  windows: { id: 100, name: 'windows-vm', cores: 4, memoryGb: 8, diskGb: 80 },
  container: { id: 200, name: 'container', cores: 2, memoryGb: 1, diskGb: 8 },
};

/** What Proxmox VE gives a new container. */
export const DEFAULT_SWAP_MB = 512;

/** `/data`, or `/data2`, `/data3`, … when it is taken. */
export function freeDiskPath(taken: readonly string[]): string {
  let path = '/data';
  for (let n = 2; taken.includes(path); n++) path = `/data${n}`;
  return path;
}

/** Where a container mounts further disk `i`; every one needs a place. */
const diskPath = (disk: GuestDisk, i: number): string =>
  disk.path || (i === 0 ? '/data' : `/data${i + 1}`);

/** Creates a pool unless it is there. */
export const ensurePool = (pool: string): string =>
  `grep -Eq '"poolid" ?: ?"${pool.replaceAll('.', '[.]')}"' <<< "$(pveum pool list --output-format json)" || pveum pool add ${pool}`;

/** One part of the commands: it stands on its own and is run as a whole. */
export interface GuestStep {
  id: 'pool' | 'template' | 'create' | 'device' | 'folders' | 'start' | 'ha';
  code: string[];
}

export interface GuestCommands {
  code: string;
  /** The same for the script that runs them (guestCreate.ts), without what is only to look at. */
  steps: GuestStep[];
  /** What is left to do inside the guest, in order. */
  after: string[];
  /** What the choices cost, and what to change (`fixable`). */
  warnings: string[];
  /** Those of the warnings that go away with another choice, not the price of a wanted one. */
  fixable: string[];
}

/** What is left to do in a new container, which depends on its system. */
const filesOf = ({ deviceCard, deviceAccess }: Pick<Guest, 'deviceCard' | 'deviceAccess'>) => ({
  ...(deviceCard ? { deviceCard } : {}),
  ...(deviceAccess ? { deviceAccess } : {}),
});

/** The files a planned container gets, as its commands name them; empty = none, or by hand. */
export function plannedFiles(guest: Guest, servers: Record<string, ServerFacts>): string[] {
  if (guest.kind !== 'container' || guest.device === 'none') return [];
  const code =
    chosenCommands(guest, true, servers)?.code ??
    deviceCommands(guest.device, guest.id, { container: true, nodes: [], ...filesOf(guest) });
  return [...code.join('\n').matchAll(/--dev\d+ (\/dev\/\S+)/g)].map((m) =>
    m[1]!.replace('$CARD', 'card*').replace('$GID', 'render').replace('$VIDEO', 'video'),
  );
}

function afterContainer(spec: GuestSpec, key: boolean, locale: Locale): string[] {
  const t = MESSAGES[locale].guests.builder.afterContainer;
  const { info } = chosenSystem(spec);
  return [
    info ? t.update(info.update) : t.updateOther,
    !info?.ssh ? t.noSsh(`pct enter ${spec.id}`) : key ? t.key : t.noKey,
  ];
}

export function guestCommands(
  spec: GuestSpec,
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): GuestCommands {
  const t = MESSAGES[locale].guests;
  const c = t.comments;
  const { kind, id, name } = spec;
  const container = kind === 'container';
  const nodes = allNodes(config).map((n) => n.hostname);
  const cluster = nodes.length > 1;
  const storages = guestStorages(config, container);
  const storage = storages.find((s) => s.id === spec.storage) ?? storages[0];
  const store = storage?.id ?? 'local-zfs';
  // Files in a directory are raw disks by default, which have no snapshots.
  const qcow2 = storage?.kind === 'local-dir' ? 'format=qcow2,' : '';
  const networks = guestNetworks(config, plan);
  const net = networkCalled(networks, spec.network) ?? networks[0]!;
  const tag = net.tag === null ? '' : `,tag=${net.tag}`;
  const memory = Math.round(spec.memoryGb * 1024);
  const cpu = cpuAdvice(config, servers).type;
  const gateway = spec.address ? spec.gateway || net.gateway : '';
  const ip = `ip=${spec.address || 'dhcp'}${gateway ? `,gw=${gateway}` : ''}`;
  const disk = `${thin(storage) ? 'discard=on,' : ''}iothread=1,ssd=1`;
  const moreStorages = spec.disks.map(
    (d) => storages.find((s) => s.id === d.storage) ?? storages[0],
  );
  const moreDisks = spec.disks.map((d, i) => {
    const s = moreStorages[i];
    const id = s?.id ?? store;
    // Proxmox VE backs up further disks of a VM by default, but not those of a container.
    if (container)
      return `--mp${i} ${id}:${d.sizeGb},mp=${diskPath(d, i)},backup=${d.backup ? 1 : 0}`;
    const file = s?.kind === 'local-dir' ? 'format=qcow2,' : '';
    return `--scsi${i + 1} ${id}:${d.sizeGb},${file}${thin(s) ? 'discard=on,' : ''}iothread=1,ssd=1${d.backup ? '' : ',backup=0'}`;
  });
  const moreNets = spec.nets.map((n, i) => {
    const to = networkCalled(networks, n.network) ?? networks[0]!;
    const on = `bridge=${to.bridge}${to.tag === null ? '' : `,tag=${to.tag}`}`;
    return container
      ? `--net${i + 1} name=eth${i + 1},${on},ip=${n.address || 'dhcp'},firewall=1`
      : `--net${i + 1} virtio,${on},firewall=1`;
  });
  const nic = `--net0 virtio,bridge=${net.bridge}${tag},firewall=1`;
  const device = devicesFor(kind).includes(spec.device) ? spec.device : 'none';
  const marks = [`--tags ${GUEST_TAG}`, ...(spec.onboot ? ['--onboot 1'] : [])];
  const pool = spec.pool ? ` --pool ${spec.pool}` : '';
  const command = (...parts: string[]) => parts.join(' \\\n  ');
  const isoStore = storageFor(config, 'iso');
  const iso = spec.iso ?? `${isoStore}:iso/<${kind === 'windows' ? 'WINDOWS' : 'LINUX'}-ISO>`;
  const drivers = driversOf(spec, servers) ?? `${isoStore}:iso/<VIRTIO-WIN-ISO>`;
  // Once every ISO is chosen, there is no name to look up.
  const listIsos = `${iso}${kind === 'windows' ? drivers : ''}`.includes('<')
    ? [`pvesm list ${isoStore} --content iso   # ${c.isoList}`]
    : [];
  const key = config.meta.guestKey ?? '';
  // Proxmox VE takes keys from a file only.
  const keyFile = key ? ['KEY=$(mktemp)', `echo '${key}' > "$KEY"`] : [];
  const dropKey = key ? ['rm -f "$KEY"'] : [];
  const mappings = mappingsOf(servers);
  const chosen = chosenCommands({ ...spec, device }, container, servers, locale);
  // Not every server has the device: the guest belongs on one that does.
  const few = chosen && chosen.nodes.length < nodes.length ? chosen.nodes.join(', ') : '';
  // In a shell of its own that ends at the first error: were the number taken meanwhile, the lines
  // after a clone that failed would change the guest of somebody else.
  const out: string[] = ['(', 'set -e'];
  const steps: GuestStep[] = [];
  const add = (id: GuestStep['id'], code: string[]) => {
    out.push(...code);
    steps.push({ id, code });
  };
  const base = [
    `--cores ${spec.cores} --memory ${memory} --cpu ${cpu}`,
    '--scsihw virtio-scsi-single --agent enabled=1',
    nic,
  ];
  // A whole graphics card works best with UEFI and q35.
  const uefi = [`--machine q35 --bios ovmf --efidisk0 ${store}:1,efitype=4m,pre-enrolled-keys=1`];

  if (spec.pool) {
    out.push(`# ${c.poolOnce}`);
    add('pool', [ensurePool(spec.pool)]);
    out.push('');
  }
  const picked = chosenImage(spec, servers);
  switch (kind) {
    case 'linux':
      out.push(...listIsos);
      add('create', [
        command(
          `qm create ${id} --name ${name}${pool} --ostype l26`,
          ...base,
          ...(device === 'pci' ? uefi : []),
          `--scsi0 ${store}:${spec.diskGb},${qcow2}${disk}`,
          ...moreDisks,
          ...moreNets,
          `--ide2 '${iso},media=cdrom' --boot 'order=scsi0;ide2'`,
          ...marks,
        ),
      ]);
      break;
    case 'windows':
      out.push(...listIsos);
      add('create', [
        command(
          `qm create ${id} --name ${name}${pool} --ostype win11`,
          ...base,
          ...uefi,
          `--tpmstate0 ${store}:1,version=v2.0`,
          `--scsi0 ${store}:${spec.diskGb},${qcow2}${disk}`,
          ...moreDisks,
          ...moreNets,
          `--ide0 '${drivers},media=cdrom'`,
          `--ide2 '${iso},media=cdrom' --boot 'order=scsi0;ide2'`,
          ...marks,
        ),
      ]);
      break;
    case 'cloud': {
      const { image, found, template } = picked;
      // A template of one's own can lack the drive that brings the user, key and address.
      const cloudInit = image !== null || found === null || found.cloudInit;
      if (image && !found) {
        const get = `${image.url}/${image.file}`;
        // Only a file that matches the maker's checksum becomes a template.
        const checked = [
          `wget -qO- ${image.url}/${image.sums} | grep '[ *]${image.file}$' | (cd /root && ${image.check} -c -)`,
          command(
            `qm create ${template} --name ${image.name} --ostype l26`,
            ...base,
            ...(device === 'pci' ? uefi : []),
            `--scsi0 ${store}:0,import-from=/root/${image.file},${qcow2}${disk}`,
            `--ide2 ${store}:cloudinit --boot order=scsi0`,
            '--serial0 socket --vga serial0',
          ),
          `qm template ${template}`,
        ];
        out.push(`# ${c.templateOnce}`, `wget -NP /root ${get}`, checked.join(' && \\\n'), '');
        steps.push({ id: 'template', code: [`wget -nv -NP /root ${get}`, ...checked] });
      }
      out.push(`# ${found ? c.cloneOn(found.node) : c.perVm}`);
      add('create', [
        ...(cloudInit ? keyFile : []),
        `qm clone ${template} ${id} --name ${name} --full 1 --storage ${store}${pool}`,
        command(
          `qm set ${id} --cores ${spec.cores} --memory ${memory}`,
          ...(cloudInit
            ? [
                `--ciuser admin --sshkeys ${key ? '"$KEY"' : "'<PUBLIC-KEY-FILE>'"} --ipconfig0 ${ip}`,
              ]
            : []),
          // The template has the network of the VM it was made for.
          nic,
          ...moreDisks,
          ...moreNets,
          ...(cloudInit
            ? spec.nets.map((n, i) => `--ipconfig${i + 1} ip=${n.address || 'dhcp'}`)
            : []),
          ...marks,
        ),
        `qm disk resize ${id} ${(!image && found?.disk) || 'scsi0'} ${spec.diskGb}G`,
        ...(cloudInit ? dropKey : []),
      ]);
      break;
    }
    case 'container': {
      const { id: system, volume, label } = chosenSystem(spec);
      const templates = storageFor(config, 'vztmpl');
      if (system) out.push(`# ${c.template(label)}`);
      add('create', [
        ...(system ? [...downloadTemplate(system, templates), ''] : []),
        ...keyFile,
        command(
          `pct create ${id} ${volume ? `'${volume}'` : `"${templates}:vztmpl/$TEMPLATE"`} --hostname ${name}${pool}`,
          '--unprivileged 1 --features nesting=1',
          `--cores ${spec.cores} --memory ${memory} --swap ${spec.swapMb ?? DEFAULT_SWAP_MB}`,
          `--rootfs ${store}:${spec.diskGb}`,
          `--net0 name=eth0,bridge=${net.bridge}${tag},${ip},firewall=1`,
          ...moreDisks,
          ...moreNets,
          ...(key ? ['--ssh-public-keys "$KEY"'] : []),
          ...marks,
        ),
        ...dropKey,
        `pct start ${id}`,
      ]);
      break;
    }
  }
  if (device !== 'none') {
    out.push(
      '',
      `# ${isGraphics(device) ? t.builder.device[device] : t.devices.kinds[deviceTopic(device)].title}`,
      ...(few && cluster ? [`# ${c.onlyOn(few)}`] : []),
    );
    add(
      'device',
      chosen?.code ?? deviceCommands(device, id, { container, nodes, ...filesOf(spec) }, locale),
    );
  }
  const { folders } = spec;
  if (folders.length > 0) {
    out.push('', `# ${t.builder.folders.title}`);
    add(
      'folders',
      folderCommands(
        folders,
        id,
        { container, nodes, disks: container ? spec.disks.length : 0, mappings },
        locale,
      ),
    );
  }
  if (!container) {
    out.push('');
    add('start', [`qm start ${id}`]);
  }
  const ha = spec.ha && cluster;
  if (ha) {
    out.push('');
    add('ha', [`ha-manager add ${container ? 'ct' : 'vm'}:${id} --state started   # ${c.ha}`]);
  }

  out.push(')');

  // Last: what is pasted after it would go to the container's shell.
  if (container) out.push('', `pct enter ${id}   # ${c.enter}`);

  const w = t.builder.warnings;
  const fixable = [
    ...((kind === 'cloud' || container) && spec.address && !gateway ? [w.noGateway] : []),
    ...(ha
      ? [
          ...new Set(
            [storage, ...moreStorages].flatMap((s) => (s && local(s) ? [w.haLocal(s.id)] : [])),
          ),
        ]
      : []),
    ...(kind === 'windows' && (spec.memoryGb < 4 || spec.diskGb < 64) ? [w.windowsSize] : []),
    ...(chosen && chosen.noIommu.length > 0
      ? [w.iommuOff(chosen.noIommu.join(', '))]
      : // Read with a group, the card is ready, whatever the plan says.
        device === 'pci' && !config.backup.features.gpuPassthrough && !chosen
        ? [w.iommu]
        : []),
    ...(spec.deviceId && !chosen && device !== 'none' && devicesRead(servers)
      ? [w.deviceGone]
      : []),
    ...(ha && few ? [w.deviceHa(few)] : []),
    ...(kind === 'cloud' && picked.found && spec.diskGb < picked.found.sizeGb
      ? [w.templateSize(picked.found.sizeGb)]
      : []),
  ];
  const warnings = [
    ...fixable,
    ...(few && cluster && !ha ? [w.deviceFew(few)] : []),
    ...(device !== 'none' && cluster
      ? [container ? w.deviceContainer : device === 'usb' ? w.usbVm : w.pciVm]
      : []),
    ...(folders.length > 0 && !container ? [cluster ? w.folderCluster : w.folderSingle] : []),
    ...(container && folders.some((f) => !f.nested) ? [w.mountPoint] : []),
    ...(container && folders.some((f) => f.nested) ? [w.entry] : []),
    ...(container && cluster && folders.length > 0 ? [w.mountEverywhere] : []),
    ...(ha && [storage, ...moreStorages].some((s) => s?.kind === 'zfs-replication')
      ? [w.haReplication]
      : []),
  ];
  const after = [
    ...(kind === 'cloud' && picked.image === null && !picked.found?.cloudInit
      ? [t.builder.ownTemplate]
      : kind === 'container'
        ? [
            ...afterContainer(spec, key !== '', locale),
            ...(isGraphics(device) ? [t.builder.graphicsDriver[device]] : []),
          ]
        : t.builder.after[kind]),
    ...(spec.disks.length > 0 && !container ? [t.builder.formatDisks(spec.disks.length)] : []),
    ...(spec.nets.length > 0 && kind !== 'cloud' && !container ? [t.builder.setNets] : []),
  ];
  if (folders.length > 0)
    after.push(
      ...(container
        ? [t.builder.checkFolder(folders.map((f) => f.guest).join(' '))]
        : kind === 'windows'
          ? [
              folders.length > 1
                ? t.builder.severalWindows(folderTags(folders, mappings).join(', '))
                : t.builder.mountWindows,
            ]
          : folderTags(folders, mappings).map((tag, i) =>
              t.builder.mountLinux(tag, folders[i]!.guest),
            )),
    );
  return { code: out.join('\n'), steps, after, warnings, fixable };
}
