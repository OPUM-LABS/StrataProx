import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { planStorages, type PlanStorage } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import type { NetworkPlan } from './networkGenerator.ts';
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
}

/** Networks a guest can join: the VNets with SDN, else the VM VLAN on the guest bridge. */
export function guestNetworks(config: ProjectConfig, plan: NetworkPlan): GuestNetwork[] {
  const { stack, sdn } = config.network;
  if (stack === 'sdn' && sdn.vnets.length > 0)
    return sdn.vnets.map((v) => ({
      id: v.id,
      label: [v.id, v.alias, v.subnet].filter(Boolean).join(' · '),
      bridge: v.id,
      tag: null,
      gateway: v.gateway,
    }));
  const bridge = plan.links.find((l) => l.purposes.includes('frontend'))?.bridge ?? 'vmbr0';
  const vm = config.network.addressing.vlans.vm;
  return [
    {
      id: bridge,
      label: [bridge, vm?.id ? `VLAN ${vm.id}` : '', vm?.subnet].filter(Boolean).join(' · '),
      bridge,
      tag: vm?.id ?? null,
      gateway: '',
    },
  ];
}

/** Storages of the plan that hold guest disks. */
export const guestStorages = (config: ProjectConfig, container: boolean): PlanStorage[] =>
  planStorages(config).filter((s) => s.content.includes(container ? 'rootdir' : 'images'));

const storageFor = (config: ProjectConfig, content: 'iso' | 'vztmpl') =>
  planStorages(config).find((s) => s.content.includes(content))?.id ?? 'local';

/** A plain LVM on a SAN has no thin provisioning, so it gains nothing from TRIM. */
const thin = (s: PlanStorage | undefined) => s?.kind !== 'shared-block';

/** Only on one server: a guest there cannot start elsewhere without a copy. */
const local = (s: PlanStorage | undefined) => s?.kind === 'local-zfs' || s?.kind === 'local-lvm';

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
  const usesPbs = config.backup.solution === 'pbs' || config.backup.solution === 'pbs+veeam';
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
          text: usesPbs ? vm.backup.pbs : vm.backup.other,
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

export type GuestKind = 'linux' | 'cloud' | 'windows' | 'container';
export const GUEST_KINDS: readonly GuestKind[] = ['linux', 'cloud', 'windows', 'container'];

/** Whether a part of the guide matters for this kind of guest; the page folds the others. */
export function guideApplies(section: GuideSectionId, kind: GuestKind): boolean {
  if (section === 'mistakes') return true;
  if (section === 'container') return kind === 'container';
  return section === 'windows' ? kind === 'windows' : kind !== 'container';
}

/** `igpu` and `nvidia` share the card with the host; `pci` gives a whole card to one VM. */
export type GuestDevice = 'none' | 'igpu' | 'nvidia' | 'pci' | 'usb';
export const devicesFor = (kind: GuestKind): readonly GuestDevice[] =>
  kind === 'container' ? ['none', 'igpu', 'nvidia', 'usb'] : ['none', 'pci', 'usb'];

export const DEVICE_DOCS: Record<Exclude<GuestDevice, 'none'>, string> = {
  igpu: `${PCT}#pct_options`,
  nvidia: `${PCT}#pct_options`,
  pci: `${QM}#qm_pci_passthrough`,
  usb: `${QM}#qm_usb_passthrough`,
};
export const VIRTIOFS_DOC = `${QM}#qm_virtiofs`;
export const BIND_DOC = `${PCT}#_bind_mount_points`;
export const MAPPING_DOC = `${QM}#resource_mapping`;

/** A folder of the host in a VM (virtiofs) or a container (bind mount). */
export interface SharedFolder {
  /** On the host and in the guest. */
  host: string;
  guest: string;
  /** Further file systems are mounted below it, e.g. the datasets of a TrueNAS share. */
  nested: boolean;
}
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
  { container, nodes }: { container: boolean; nodes: readonly string[] },
  locale: Locale = 'en',
): string[] {
  const t = MESSAGES[locale].guests.comments;
  const cluster = nodes.length > 1;
  switch (device) {
    case 'igpu':
      return [
        `ls -l /dev/dri   # ${t.renderNode}`,
        `# ${t.containerRuns}`,
        `GID=$(pct exec ${id} -- getent group render | cut -d: -f3)`,
        `pct set ${id} --dev0 /dev/dri/renderD128,gid=$GID`,
        `pct reboot ${id}`,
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

/** Proxmox VE has `virtiofs0` to `virtiofs9`. */
export const MAX_FOLDERS = 10;

/** Name of each folder's mapping, from the last part of its path; also its tag in the VM. */
export function folderTags(folders: readonly SharedFolder[]): string[] {
  const tags: string[] = [];
  for (const { host } of folders) {
    const last = host
      .split('/')
      .at(-1)!
      .replace(/[^A-Za-z0-9_-]/g, '-');
    const base = /^[A-Za-z]./.test(last) ? last : `dir-${last}`;
    let tag = base;
    for (let n = 2; tags.includes(tag); n++) tag = `${base}-${n}`;
    tags.push(tag);
  }
  return tags;
}

/** Commands that show folders of the host in guest `id`. */
export function folderCommands(
  folders: readonly SharedFolder[],
  id: number,
  { container, nodes }: { container: boolean; nodes: readonly string[] },
  locale: Locale = 'en',
): string[] {
  const t = MESSAGES[locale].guests.comments;
  const cluster = nodes.length > 1;
  const where = cluster ? t.everyServer : t.onHost;
  if (!container) {
    const tags = folderTags(folders);
    return [
      `apt-get install -y virtiofsd   # ${cluster ? t.everyServer : t.virtiofsd}`,
      `# ${t.mapFolder}`,
      ...folders.map((f, i) => mapping('dir', tags[i]!, nodes, `path=${f.host}`)),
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
            ...points.map((f, i) => `--mp${i} ${f.host},mp=${f.guest}${options}`),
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

export interface GuestSpec {
  kind: GuestKind;
  id: number;
  name: string;
  cores: number;
  memoryGb: number;
  diskGb: number;
  /** Storage ID and network ID; one no longer in the plan falls back to the first. */
  storage: string;
  network: string;
  /** Address with prefix; '' = DHCP. Only cloud images and containers are told it. */
  address: string;
  gateway: string;
  onboot: boolean;
  ha: boolean;
  device: GuestDevice;
  folders: readonly SharedFolder[];
}

export const GUEST_DEFAULTS: Record<
  GuestKind,
  Pick<GuestSpec, 'id' | 'name' | 'cores' | 'memoryGb' | 'diskGb'>
> = {
  linux: { id: 100, name: 'linux-vm', cores: 2, memoryGb: 4, diskGb: 32 },
  cloud: { id: 100, name: 'debian-vm', cores: 2, memoryGb: 4, diskGb: 32 },
  windows: { id: 100, name: 'windows-vm', cores: 4, memoryGb: 8, diskGb: 80 },
  container: { id: 200, name: 'container', cores: 2, memoryGb: 1, diskGb: 8 },
};

const TEMPLATE_ID = 9000;
const CLOUD_IMAGE = 'debian-13-generic-amd64.qcow2';

export interface GuestCommands {
  code: string;
  /** What is left to do inside the guest, in order. */
  after: string[];
  /** What the choices cost. */
  warnings: string[];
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
  const networks = guestNetworks(config, plan);
  const net = networks.find((n) => n.id === spec.network) ?? networks[0]!;
  const tag = net.tag === null ? '' : `,tag=${net.tag}`;
  const memory = Math.round(spec.memoryGb * 1024);
  const cpu = cpuAdvice(config, servers).type;
  const gateway = spec.address ? spec.gateway || net.gateway : '';
  const ip = `ip=${spec.address || 'dhcp'}${gateway ? `,gw=${gateway}` : ''}`;
  const disk = `${thin(storage) ? 'discard=on,' : ''}iothread=1,ssd=1`;
  const nic = `--net0 virtio,bridge=${net.bridge}${tag},firewall=1`;
  const device = devicesFor(kind).includes(spec.device) ? spec.device : 'none';
  const onboot = spec.onboot ? ['--onboot 1'] : [];
  const command = (...parts: string[]) => parts.join(' \\\n  ');
  const iso = storageFor(config, 'iso');
  const out: string[] = [];
  const base = [
    `--cores ${spec.cores} --memory ${memory} --cpu ${cpu}`,
    '--scsihw virtio-scsi-single --agent enabled=1',
    nic,
  ];
  // A whole graphics card works best with UEFI and q35.
  const uefi = [`--machine q35 --bios ovmf --efidisk0 ${store}:1,efitype=4m,pre-enrolled-keys=1`];

  switch (kind) {
    case 'linux':
      out.push(
        `pvesm list ${iso} --content iso   # ${c.isoList}`,
        command(
          `qm create ${id} --name ${name} --ostype l26`,
          ...base,
          ...(device === 'pci' ? uefi : []),
          `--scsi0 ${store}:${spec.diskGb},${disk}`,
          `--ide2 '${iso}:iso/<LINUX-ISO>,media=cdrom' --boot 'order=scsi0;ide2'`,
          ...onboot,
        ),
      );
      break;
    case 'windows':
      out.push(
        `pvesm list ${iso} --content iso   # ${c.isoList}`,
        command(
          `qm create ${id} --name ${name} --ostype win11`,
          ...base,
          ...uefi,
          `--tpmstate0 ${store}:1,version=v2.0`,
          `--scsi0 ${store}:${spec.diskGb},${disk}`,
          `--ide0 '${iso}:iso/<VIRTIO-WIN-ISO>,media=cdrom'`,
          `--ide2 '${iso}:iso/<WINDOWS-ISO>,media=cdrom' --boot 'order=scsi0;ide2'`,
          ...onboot,
        ),
      );
      break;
    case 'cloud':
      out.push(
        `# ${c.templateOnce}`,
        `wget -P /root https://cloud.debian.org/images/cloud/trixie/latest/${CLOUD_IMAGE}`,
        command(
          `qm create ${TEMPLATE_ID} --name debian-13-template --ostype l26`,
          ...base,
          ...(device === 'pci' ? uefi : []),
          `--scsi0 ${store}:0,import-from=/root/${CLOUD_IMAGE},${disk}`,
          `--ide2 ${store}:cloudinit --boot order=scsi0`,
          '--serial0 socket --vga serial0',
        ),
        `qm template ${TEMPLATE_ID}`,
        '',
        `# ${c.perVm}`,
        `qm clone ${TEMPLATE_ID} ${id} --name ${name} --full 1`,
        command(
          `qm set ${id} --cores ${spec.cores} --memory ${memory}`,
          `--ciuser admin --sshkeys '<PUBLIC-KEY-FILE>' --ipconfig0 ${ip}`,
          ...onboot,
        ),
        `qm disk resize ${id} scsi0 ${spec.diskGb}G`,
      );
      break;
    case 'container': {
      const templates = storageFor(config, 'vztmpl');
      out.push(
        `# ${c.template}`,
        'pveam update',
        "TEMPLATE=$(pveam available --section system | awk '/debian-13-standard/ { print $2 }' | tail -n 1)",
        `pveam download ${templates} "$TEMPLATE"`,
        '',
        command(
          `pct create ${id} "${templates}:vztmpl/$TEMPLATE" --hostname ${name}`,
          '--unprivileged 1 --features nesting=1',
          `--cores ${spec.cores} --memory ${memory} --swap 512`,
          `--rootfs ${store}:${spec.diskGb}`,
          `--net0 name=eth0,bridge=${net.bridge}${tag},${ip},firewall=1`,
          ...onboot,
        ),
        `pct start ${id}`,
      );
      break;
    }
  }
  if (device !== 'none')
    out.push(
      '',
      `# ${t.devices.kinds[device].title}`,
      ...deviceCommands(device, id, { container, nodes }, locale),
    );
  const { folders } = spec;
  if (folders.length > 0)
    out.push(
      '',
      `# ${t.builder.folders.title}`,
      ...folderCommands(folders, id, { container, nodes }, locale),
    );
  if (!container) out.push('', `qm start ${id}`);
  const ha = spec.ha && cluster;
  if (ha)
    out.push('', `ha-manager add ${container ? 'ct' : 'vm'}:${id} --state started   # ${c.ha}`);

  // Last: what is pasted after it would go to the container's shell.
  if (container) out.push('', `pct enter ${id}   # ${c.enter}`);

  const w = t.builder.warnings;
  const warnings = [
    ...((kind === 'cloud' || container) && spec.address && !gateway ? [w.noGateway] : []),
    ...(device !== 'none' && cluster
      ? [container ? w.deviceContainer : device === 'usb' ? w.usbVm : w.pciVm]
      : []),
    ...(folders.length > 0 && !container ? [cluster ? w.folderCluster : w.folderSingle] : []),
    ...(container && folders.some((f) => !f.nested) ? [w.mountPoint] : []),
    ...(container && folders.some((f) => f.nested) ? [w.entry] : []),
    ...(container && cluster && folders.length > 0 ? [w.mountEverywhere] : []),
    ...(ha && local(storage) ? [w.haLocal(store)] : []),
    ...(ha && storage?.kind === 'zfs-replication' ? [w.haReplication] : []),
    ...(kind === 'windows' && (spec.memoryGb < 4 || spec.diskGb < 64) ? [w.windowsSize] : []),
    ...(device === 'pci' && !config.backup.features.gpuPassthrough ? [w.iommu] : []),
  ];
  const after = [...t.builder.after[kind]];
  if (folders.length > 0)
    after.push(
      ...(container
        ? [t.builder.checkFolder(folders.map((f) => f.guest).join(' '))]
        : kind === 'windows'
          ? [
              folders.length > 1
                ? t.builder.severalWindows(folderTags(folders).join(', '))
                : t.builder.mountWindows,
            ]
          : folderTags(folders).map((tag, i) => t.builder.mountLinux(tag, folders[i]!.guest))),
    );
  return { code: out.join('\n'), after, warnings };
}
