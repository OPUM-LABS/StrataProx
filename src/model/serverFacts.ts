// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { AccessFactsSchema, RulesFactsSchema } from './accessFacts.ts';
import { StoredBackupsSchema } from './backupFacts.ts';
import { z } from 'zod';

/**
 * What StrataProx keeps of a server's collector output (PLAN.md v1.4 item 1): the facts the
 * plan uses, plus identity (vendor, model, serials) for the documentation. The raw JSON is
 * not stored.
 */

/**
 * Text of a server, or of a project file from someone else. It gets into commands and scripts,
 * where a line break would start a command of its own, so there are none.
 */
const text = (max = 256) =>
  z
    .string()
    .max(max)
    .overwrite((s) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' '));
/** What stands in a command as it is: a server, a port, a disk, a storage. */
const nameText = (max = 64) =>
  z
    .string()
    .max(max)
    .overwrite((s) => s.replace(/[^\p{L}\p{N}._:@/+-]+/gu, '_'));

export const ServerNicSchema = z.object({
  name: nameText(),
  /** Current link speed in Mb/s; null when the link is down. */
  speedMbps: z.number().int().min(0).nullable(),
  /** Highest speed the port supports in Mb/s; null when unknown. */
  maxMbps: z.number().int().min(0).nullable(),
  state: text(32),
  mac: text(64),
  driver: text(64),
  firmware: text(128),
});
export type ServerNic = z.infer<typeof ServerNicSchema>;

/** `10.20.30.40:5432` */
const PeerSchema = z.string().regex(/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/);

/** What an SSD tells about its own wear (v1.40); null = it does not tell that part. */
export const DiskWearSchema = z.object({
  /** Used part of its rated life in percent; can go above 100. */
  used: z.number().min(0).nullable(),
  /** Hours it has been on. */
  hours: z.number().min(0).nullable(),
  /** Bytes written by the server. */
  written: z.number().min(0).nullable(),
  /** Its own health check; false = it reports a problem. */
  healthy: z.boolean().nullable(),
  /** Times it could not read data back, since it was made. */
  errors: z.number().min(0).nullable().default(null),
  /** Hard disks: bad sectors it replaced by spare ones, and those it cannot read just now. */
  moved: z.number().min(0).optional(),
  pending: z.number().min(0).optional(),
  /** In °C, at the moment of the read. */
  temperature: z.number().optional(),
  /** Bytes written since the server's last restart, and how long ago that was. */
  recent: z
    .object({ written: z.number().min(0), hours: z.number().min(0) })
    .nullable()
    .default(null),
});
export type DiskWear = z.infer<typeof DiskWearSchema>;

/** Who wrote to an SSD since the server's last restart (v1.46). */
export const SsdWriterSchema = z.object({
  kind: z.enum(['vm', 'vms', 'container', 'backup', 'log', 'service', 'user', 'other']),
  /** ID of a guest or name of a service; '' for the others, also for `vms` (all together). */
  name: text(128),
  /** Bytes. */
  written: z.number().min(0),
});
export type SsdWriter = z.infer<typeof SsdWriterSchema>;

export const ServerDiskSchema = z.object({
  name: nameText(),
  sizeBytes: z.number().min(0),
  rotational: z.boolean(),
  transport: text(32),
  model: text(128),
  serial: text(128),
  /** Has partitions, a file system, LVM, ZFS or a mount: not free for Ceph. */
  used: z.boolean(),
  /** What lies on it, as Linux calls it: `ntfs`, `zfs_member`; missing = nothing, or not read. */
  holds: z.array(text(32)).max(8).optional(),
  /** Its S.M.A.R.T. data (SSDs since v1.40, hard disks since v2.3); null = it tells nothing, missing = not read. */
  wear: DiskWearSchema.nullable().optional(),
  /** A hard disk that slept: it was not woken up to be asked. */
  asleep: z.literal(true).optional(),
  /** The largest first; missing = not read. */
  writers: z.array(SsdWriterSchema).max(16).optional(),
});
export type ServerDisk = z.infer<typeof ServerDiskSchema>;

/** What some disks of a server are for (engine/diskUse.ts). */
export const DiskUseSchema = z.object({
  /** `volume`: a volume group. `folder`: a file system. `zfs`: a pool that is not the boot pool. */
  kind: z.enum(['system', 'ceph', 'volume', 'folder', 'zfs']),
  /** Of the pool or the volume group, or where it is mounted. */
  name: text(255),
  /** Storages of Proxmox VE that lie on it. */
  storages: z.array(nameText()).max(128),
  /** Names of `disks`. */
  disks: z.array(nameText()).max(512),
  layout: z.enum(['single', 'stripe', 'mirror', 'raidz1', 'raidz2', 'raidz3', 'other']).optional(),
  /** Where its files are on the server. */
  path: text(255).optional(),
  /** What it can hold, and what is used of it; missing = not told. */
  sizeBytes: z.number().min(0).optional(),
  usedBytes: z.number().min(0).optional(),
});
export type DiskUse = z.infer<typeof DiskUseSchema>;

/**
 * RAID controllers that keep the disks to themselves (engine/raidControllers.ts). `bundled`: these
 * disks are bundles of real ones. `empty`: it shows none, so there are none or nobody set it up.
 */
export const RaidSchema = z
  .array(
    z.object({
      name: text(200),
      state: z.enum(['bundled', 'empty']),
      disks: z.array(nameText()).max(512),
    }),
  )
  .max(16);
export type RaidFacts = z.infer<typeof RaidSchema>;

/** A network interface as `ip -d link` and `ip addr` show it (loopback left out). */
export const ServerIfaceSchema = z.object({
  name: nameText(),
  kind: z.enum(['nic', 'bond', 'bridge', 'vlan', 'other']),
  /** Bond or bridge this interface is a member of; '' for none. */
  master: text(64),
  /** Carrier is up. */
  up: z.boolean(),
  mtu: z.number().int().min(0),
  /** IPv4 addresses with prefix, e.g. 10.10.10.11/24. */
  addrs: z.array(text(64)).max(64),
});
export type ServerIface = z.infer<typeof ServerIfaceSchema>;

/**
 * State of the running server (PLAN.md v1.5 item 3): what a read after the setup is checked
 * against. Null = not read (command missing, or not in a cluster).
 */
export const ServerLiveSchema = z.object({
  ifaces: z.array(ServerIfaceSchema).max(512),
  quorate: z.boolean().nullable(),
  /** Cluster members Proxmox VE sees as online. */
  online: z.array(nameText()).max(64).nullable(),
  /** Corosync link entries to other servers that are not connected. */
  corosyncDown: z.number().int().min(0).nullable(),
  cephHealth: text(32).nullable(),
  timeSynced: z.boolean().nullable(),
  storageStatus: z
    .array(
      z.object({
        ...{ id: nameText(), type: text(32), active: z.boolean() },
        /** Missing = not told. */
        usedBytes: z.number().min(0).optional(),
        totalBytes: z.number().min(0).optional(),
      }),
    )
    .max(128)
    .nullable(),
  /** The switch at each port, as LLDP names it; null = no lldpd there, missing = not read. */
  neighbours: z
    // `about`: how the switch describes itself, with maker, model and version.
    .array(
      z.object({
        ...{ nic: text(64), name: text(255), about: text(255).optional() },
        /** Its port, as the switch calls it; missing = not told. */
        port: text(64).optional(),
      }),
    )
    .max(256)
    .nullable()
    .optional(),
  /** Answers to --peers; null when the read was made without it. */
  pings: z
    .array(z.object({ target: text(64), mtu: z.number().int().min(0), ok: z.boolean() }))
    .max(1024)
    .nullable(),
});
export type ServerLive = z.infer<typeof ServerLiveSchema>;
export const EMPTY_LIVE: ServerLive = {
  ifaces: [],
  quorate: null,
  online: null,
  corosyncDown: null,
  cephHealth: null,
  timeSynced: null,
  storageStatus: null,
  pings: null,
};

/** From a guest's configuration and the backup jobs; null = the file does not tell. */
export const GuestCheckSchema = z.object({
  /** A backup job of Proxmox VE includes it. */
  backup: z.boolean().nullable(),
  /** Its disks that backups leave out, e.g. mp0. */
  noBackup: z.array(text(16)).max(300),
  onboot: z.boolean(),
  /** HA watches over it. */
  ha: z.boolean(),
  /** Snapshots, and the time of the oldest one in seconds; null = not read. */
  snapshots: z.object({ count: z.number().int().min(0), oldest: z.number().min(0) }).nullable(),
  /** QEMU guest agent; null for containers too. */
  agent: z.boolean().nullable(),
  /** CPU type of a VM; null for containers too. */
  cpu: text(64).nullable(),
  /** The kind of system set in Proxmox VE, `l26` or `debian`; missing = not read. */
  ostype: text(16).optional(),
  /** Swap of a container in MB, as set; missing = not read, or a VM. */
  swapMb: z.number().min(0).optional(),
  /** ID of the template a linked clone was made of; missing = none, or not read. */
  template: z.number().int().min(0).optional(),
  /** Folders of the server in a container (v1.34); missing = not read. */
  folders: z
    .array(
      z.object({
        host: text(255),
        /** The container starts without the folder too. */
        optional: z.boolean(),
      }),
    )
    .max(300)
    .optional(),
  /** Fixed IP addresses in its settings (v1.34). */
  addresses: z.array(text(64)).max(64).optional(),
  /** The bridge or VNet of each network card and its tag, null = none; missing = not read. */
  nets: z
    .array(z.object({ bridge: text(64), tag: z.number().int().min(0).nullable() }))
    .max(64)
    .optional(),
  /**
   * Disks of a container in a backup job that its storage cannot take a snapshot of (v1.43), so
   * a backup while it runs copies everything first; missing = not read, or a VM.
   */
  copied: z.array(text(16)).max(300).optional(),
  /**
   * What it uses of the server: a mapping (`mapping:gpu`), the address of a card, the ID or port
   * of a USB device, a device file, or the mapping of a folder; missing = not read.
   */
  devices: z
    .array(
      z.object({
        type: z.enum(['pci', 'usb', 'file', 'dir']),
        ref: text(128),
        /** Its line in the configuration, `dev0`; missing = read before v2.0 told it. */
        slot: text(16).optional(),
        /** Of a device file, as entered: 0666, and the user and group inside the container. */
        mode: text(4).optional(),
        uid: z.number().int().min(0).optional(),
        gid: z.number().int().min(0).optional(),
        readOnly: z.literal(true).optional(),
      }),
    )
    .max(64)
    .optional(),
});
export type GuestLiveCheck = z.infer<typeof GuestCheckSchema>;

/** A VM or container as Proxmox VE lists it for the whole cluster; templates are left out. */
export const LiveGuestSchema = z.object({
  id: z.number().int().min(0),
  type: z.enum(['vm', 'container']),
  name: text(256),
  node: nameText(),
  running: z.boolean(),
  cores: z.number().int().min(0),
  memoryGb: z.number().min(0),
  /** The boot disk; 0 = not told. */
  diskGb: z.number().min(0),
  tags: z.array(text(128)).max(128),
  pool: text(256),
  /** What the gap check looks at (v1.30); missing = not read. */
  check: GuestCheckSchema.optional(),
});
export type LiveGuest = z.infer<typeof LiveGuestSchema>;

/** `console` = the plain graphics of a server board or a virtual machine: of no use to a guest. */
export const PCI_KINDS = [
  'gpu',
  'accelerator',
  'media',
  'network',
  'storage',
  'usb',
  'console',
  'other',
] as const;
export const PciDeviceSchema = z.object({
  /** 0000:01:00.0 */
  address: text(16),
  /** Vendor and device, 10de:2204; the subsystem's the same way, '' = none. */
  id: text(9),
  subsystem: text(9),
  kind: z.enum(PCI_KINDS),
  name: text(200),
  driver: text(64),
  /** null = the IOMMU is off. */
  group: z.number().int().min(0).nullable(),
  /** Its device file for containers, renderD128; '' = none. */
  render: text(16),
});
export type PciDevice = z.infer<typeof PciDeviceSchema>;
export const UsbDeviceSchema = z.object({
  id: text(9),
  name: text(200),
  /** The port, 1-2. */
  path: text(32),
  /** Its serial port, ttyUSB0; '' = none. */
  tty: text(16),
});
export type UsbDevice = z.infer<typeof UsbDeviceSchema>;

export const MappingSchema = z.object({
  type: z.enum(['pci', 'usb', 'dir']),
  id: text(128),
  /** `path` is a card's address, a USB port or a folder; `device` the ID, '' for a folder. */
  maps: z.array(z.object({ node: nameText(), path: text(4096), device: text(9) })).max(1000),
});
export type Mapping = z.infer<typeof MappingSchema>;

/** A VM template; `disk` is its boot disk, '' = not told. */
export const TemplateSchema = z.object({
  id: z.number().int().min(0),
  name: text(256),
  node: nameText(),
  cloudInit: z.boolean(),
  disk: text(16),
  sizeGb: z.number().min(0),
});
export type Template = z.infer<typeof TemplateSchema>;

/** What a guest used in the last month at most, as Proxmox VE recorded it. */
export const GuestUsageSchema = z.object({
  id: z.number().int().min(0),
  /** Days with figures. */
  days: z.number().min(0),
  /** Cores at the highest moment, and those it needed less of for 95 % of the time. */
  cpuPeak: z.number().min(0),
  cpuHigh: z.number().min(0),
  memPeakGb: z.number().min(0),
  /** When its memory was full, at the size it has now; missing = not read. */
  memFull: z
    .object({
      /** On how many days. */
      days: z.number().int().min(0),
      /** The last time; missing = never. */
      at: text(64).optional(),
      /** The highest moment of each day on which 90 % or more were in use. */
      near: z.array(text(64)).max(40).optional(),
      /** The most it used after that. */
      sinceGb: z.number().min(0).optional(),
    })
    .optional(),
});
export type GuestUsageFacts = z.infer<typeof GuestUsageSchema>;

/** What a running guest says about its operating system. */
export const GuestSystemSchema = z.object({
  id: z.number().int().min(0),
  /** `debian` and `13`, as in /etc/os-release; Windows is `mswindows`. */
  os: text(64),
  version: text(64),
  name: text(100),
});

/**
 * What runs in a guest and whom it talks to (engine/insideScript.ts), for the suggestions under
 * Services. Of a VM only with a tag on it.
 */
export const InsideSchema = z.object({
  id: z.number().int().min(0),
  /** `agent`: it does not answer. `refused`: it may not hand this out. */
  failed: z.enum(['agent', 'refused']).optional(),
  /** Where it waits for others. */
  ports: z.array(z.number().int().min(1).max(65535)).max(200).default([]),
  /** Known processes, or services of Windows. */
  programs: z.array(text(40)).max(200).default([]),
  /** Its own addresses. */
  own: z.array(z.ipv4()).max(200).default([]),
  /** Address and port it talks to, and of a database who talks to it: address and its own port. */
  to: z.array(PeerSchema).max(200).default([]),
  from: z.array(PeerSchema).max(200).default([]),
});
export type Inside = z.infer<typeof InsideSchema>;

/** Swap of a server, and who uses it. */
export const SwapSchema = z.object({
  /** 0 = it has none. */
  totalGb: z.number().min(0),
  usedGb: z.number().min(0),
  /** RAM that programs can still get. */
  availableGb: z.number().min(0),
  /** How eagerly Linux swaps, 60 by default; null = not told. */
  swappiness: z.number().int().min(0).nullable(),
  /** It is on a ZFS volume. */
  onZfs: z.boolean(),
  /** Processes killed since the server started, because memory ran out; null = not told. */
  killed: z.number().int().min(0).nullable(),
  /** The guests that run. */
  guests: z
    .array(
      z.object({
        id: z.number().int().min(0),
        type: z.enum(['vm', 'container']),
        usedGb: z.number().min(0),
        /** How much of the server's swap it may use; null = as much as there is. */
        limitGb: z.number().min(0).nullable(),
        /** Killed in it since it started. */
        killed: z.number().int().min(0),
      }),
    )
    .max(10_000),
  /** What the log of the kernel says about them, the oldest first; missing = not read. */
  kills: z
    .array(
      z.object({
        at: text(64),
        process: text(64),
        /** The guest it was in; missing = a process of the server itself. */
        id: z.number().int().min(0).optional(),
        type: z.enum(['vm', 'container']).optional(),
        /** What was full: the guest, something with a limit of its own in it, or the server. */
        limit: z.enum(['guest', 'inside', 'server']),
        /** What the process had. */
        usedGb: z.number().min(0).optional(),
        /** What was full, and with what: programs, or files in RAM (/tmp, /dev/shm). */
        limitGb: z.number().min(0).optional(),
        programsGb: z.number().min(0).optional(),
        filesGb: z.number().min(0).optional(),
        /** Who used most at that moment, all processes of a name together. */
        top: z
          .array(z.object({ name: text(64), usedGb: z.number().min(0) }))
          .max(5)
          .optional(),
      }),
    )
    .max(200)
    .optional(),
});
const PeaksSchema = z.object({
  /** Missing = the server has no swap. */
  swap: z
    .object({
      usedGb: z.number().min(0),
      totalGb: z.number().min(0),
      /** The least in the same time: a swap that is always full did not fill up. */
      lowGb: z.number().min(0),
      /** RAM that was free at that moment. */
      freeGb: z.number().min(0),
      at: text(64),
    })
    .optional(),
  /** When the least RAM was free. */
  ram: z.object({ freeGb: z.number().min(0), totalGb: z.number().min(0), at: text(64) }),
});
/** The highest values Proxmox VE recorded before the read. */
export const MemoryPeaksSchema = z.object({
  day: PeaksSchema.optional(),
  month: PeaksSchema.optional(),
});
export type MemoryPeaks = z.infer<typeof MemoryPeaksSchema>;
export type SwapFacts = z.infer<typeof SwapSchema>;

/** One backup job as `/etc/pve/jobs.cfg` has it: the fields of `BackupJob`, without any remark. */
const LiveJobSchema = z.object({
  id: text(64).optional(),
  schedule: text(128),
  storage: text(64),
  all: z.boolean(),
  guests: z.array(z.number().int().min(0)).max(1000),
  pool: text(128),
  node: text(64),
  retention: z
    .object({
      last: z.number(),
      daily: z.number(),
      weekly: z.number(),
      monthly: z.number(),
      yearly: z.number(),
    })
    .nullable(),
});

export const ServerFactsSchema = z.object({
  collectedAt: text(64),
  /** When it was away without anybody wanting it (engine/outages.ts), the oldest first. */
  outages: z
    .array(
      z.object({
        /** Between these two reads it went away. */
        from: text(64),
        until: text(64),
        /** The first read it answered again. */
        back: text(64).optional(),
        /** Who ran on it then. */
        guests: z.array(z.object({ id: z.number().int(), name: text(256) })).max(500),
      }),
    )
    .max(30)
    .optional(),
  /** Serial numbers of disks that came in with a change of StrataProx: nobody has to ask what is on them. */
  ours: z.array(text(128)).max(64).optional(),
  host: nameText(253),
  fqdn: nameText(253),
  hardware: z.object({
    vendor: text(),
    product: text(),
    serial: text(),
    board: text(),
    bios: text(),
  }),
  pveVersion: text(),
  cpu: z
    .object({
      model: text(),
      sockets: z.number().int().min(0),
      coresPerSocket: z.number().int().min(0),
      threads: z.number().int().min(0),
    })
    .nullable(),
  /** MemTotal in GiB (a little less than the installed RAM). */
  memGib: z.number().min(0).nullable(),
  uefi: z.boolean().nullable(),
  /** CPU virtualization (VT-x / AMD-V) is on. */
  virtualization: z.boolean(),
  iommu: z.boolean(),
  nics: z.array(ServerNicSchema).max(256),
  disks: z.array(ServerDiskSchema).max(512),
  /** Address and gateway of the interface with the default route. */
  management: z
    .object({ iface: text(64), cidr: text(64), gateway: text(64).nullable() })
    .nullable(),
  dns: text(64).nullable(),
  /** What chrony asks, without the ones of Debian; missing = not read. */
  timeServers: z.array(text(253)).max(32).optional(),
  bootDisk: z.enum(['single', 'zfs-mirror', 'hw-raid']).nullable(),
  cluster: z.object({ name: text(64), nodes: z.array(nameText()).max(64) }).nullable(),
  ceph: z.boolean(),
  storages: z.array(z.object({ id: nameText(), type: text(32) })).max(128),
  guests: z.object({
    count: z.number().int().min(0),
    vcpu: z.number().int().min(0),
    ramGb: z.number().min(0),
    /** Added in v1.27; null = not read. */
    list: z.array(LiveGuestSchema).max(10_000).nullable().default(null),
  }),
  repository: z.enum(['enterprise', 'no-subscription']).nullable(),
  /** For the gap check (v1.30); missing = read before, null = the file does not tell. */
  setup: z
    .object({
      corosyncLinks: z.number().int().min(0).nullable(),
      /** Backup jobs that are on. */
      backupJobs: z.number().int().min(0).nullable(),
      /** SSH accepts passwords. */
      sshPasswords: z.boolean().nullable(),
      /** ZFS pools of this server without `rpool` (v1.34); `known` = a storage of Proxmox VE. */
      zpools: z
        .array(
          z.object({
            name: text(64),
            known: z.boolean(),
            /** ONLINE, DEGRADED …; missing = not read. */
            health: text(32).optional(),
          }),
        )
        .max(64)
        .optional(),
      /** Addresses of the backup servers among the storages (v1.34). */
      backupServers: z.array(text(253)).max(64).optional(),
      /** Who gets the messages about failures, as a sum without any address; missing = not told. */
      hearers: text(64).optional(),
    })
    .optional(),
  /**
   * The backup jobs of the cluster that are on: when, whom, where to and how long, and no remarks.
   * Missing = not read.
   */
  backupJobs: z.array(LiveJobSchema).max(200).optional(),
  /** Jobs that copy a guest's ZFS disks to another server; missing = not read. */
  replication: z
    .array(z.object({ guest: z.number().int().min(0), target: nameText() }))
    .max(1000)
    .optional(),
  /** Services that failed or that systemd keeps restarting (v1.44); missing = not read. */
  services: z
    .array(
      z.object({
        name: text(128),
        state: z.enum(['failed', 'restarting']),
        /** Since the server's last restart. */
        restarts: z.number().int().min(0),
        /** The UPS a driver with a cryptic name is for (v1.46). */
        about: text(128).optional(),
      }),
    )
    .max(100)
    .optional(),
  /** Major version of the Ceph this server has installed; missing = not read, or no Ceph. */
  cephMajor: z.number().int().min(1).max(99).optional(),
  /** Ceph as the whole cluster sees it; missing = not read, or no Ceph. */
  cephCluster: z
    .object({
      osds: z
        .array(
          z.object({
            id: z.number().int().min(0),
            host: text(64),
            up: z.boolean(),
            /** Ceph keeps data on it. */
            in: z.boolean(),
            /** The numbers of `ceph osd df` and `ceph osd perf`; missing = not told. */
            kind: text(32).optional(),
            sizeBytes: z.number().min(0).optional(),
            used: z.number().min(0).optional(),
            pgs: z.number().int().min(0).optional(),
            ms: z.number().min(0).optional(),
          }),
        )
        .max(4096),
      /** Servers whose monitor takes part; null = not told. */
      mons: z.array(text(64)).max(64).nullable(),
      /** Ceph's own pools left out; missing = not read. */
      pools: z
        .array(
          z.object({
            name: text(128),
            size: z.number().int().min(0),
            minSize: z.number().int().min(0),
            pgs: z.number().int().min(0).optional(),
            storedBytes: z.number().min(0).optional(),
            /** Used part of what it could hold, 0 to 1, and what still fits. */
            used: z.number().min(0).optional(),
            freeBytes: z.number().min(0).optional(),
          }),
        )
        .max(64)
        .optional(),
      /** What Ceph itself reports, in its own words. */
      problems: z.array(text(300)).max(64),
      /** Used part of its raw space, 0 to 1; missing = not read. */
      usedRatio: z.number().min(0).optional(),
      /** At the moment of the read; missing = not told. */
      now: z
        .object({
          /** The parts the data is in (PGs), by state, such as `active+clean`. */
          pgs: z.array(z.object({ state: text(128), count: z.number().int().min(0) })).max(100),
          /** Part of the data that lacks a copy, or is in the wrong place; 0 to 1. */
          degraded: z.number().min(0),
          misplaced: z.number().min(0),
          /** Per second. */
          readBytes: z.number().min(0),
          writtenBytes: z.number().min(0),
          reads: z.number().min(0),
          writes: z.number().min(0),
          repairedBytes: z.number().min(0),
        })
        .optional(),
    })
    .optional(),
  /** Whether its firewall is switched on, and works; missing = not read. */
  firewall: z.object({ on: z.boolean(), running: z.boolean() }).optional(),
  /** All ZFS pools, the boot pool too; `well` = online and without errors. Missing = not read. */
  zfs: z
    .array(z.object({ name: text(64), well: z.boolean() }))
    .max(64)
    .optional(),
  /** What the disks are used for; missing = read before v2.3. */
  diskUse: z.array(DiskUseSchema).max(64).optional(),
  /** Watts it draws (engine/measuredPower.ts); missing = not read. */
  power: z
    .object({
      /** Null = the server does not tell. */
      now: z.number().int().min(0).nullable(),
      /** The highest of all reads, and what the server itself remembers. */
      high: z.number().int().min(0).nullable(),
      /** When the first of these reads was made. */
      since: text(64),
      /** It has a management controller, but not the program that asks it. */
      toolMissing: z.boolean().optional(),
    })
    .optional(),
  /** HA services that are not well, e.g. `vm:100 (error)`; missing = not read. */
  haProblems: z.array(text(200)).max(1000).optional(),
  /** The last finished backup jobs of this server, the newest first; missing = not read. */
  backups: z
    .array(
      z.object({
        /** Seconds. */
        end: z.number().min(0),
        /** A job of one guest only. */
        guest: z.number().int().min(0).nullable(),
        result: z.enum(['ok', 'warnings', 'failed']),
      }),
    )
    .max(100)
    .optional(),
  /** Accounts and permissions of the cluster, and the firewall files; missing = not read. */
  access: AccessFactsSchema.optional(),
  firewallRules: RulesFactsSchema.optional(),
  /** What a dry run of apt would do (engine/updateRound.ts); missing = not read. */
  updates: z
    .object({
      /** When the server last looked for updates; '' = not told. */
      looked: text(64),
      /** apt could work it out; false = packages are broken. */
      ok: z.boolean(),
      total: z.number().int().min(0),
      security: z.number().int().min(0),
      /** A new kernel is among them. */
      kernel: z.boolean(),
      /** What it would remove. */
      removes: z.array(text(128)).max(50),
      /** The ones that matter most, security first. */
      packages: z
        .array(z.object({ name: text(128), to: text(128), security: z.boolean() }))
        .max(40),
      /** An installed kernel that runs after a restart only; '' = none. */
      restart: text(64),
    })
    .optional(),
  /** Load of the guests on this server; missing = not read. */
  guestUsage: z.array(GuestUsageSchema).max(10_000).optional(),
  /** Missing = not read. */
  swap: SwapSchema.optional(),
  memoryPeaks: MemoryPeaksSchema.optional(),
  /** Systems of the guests that ran on this server and gave an answer; missing = not read. */
  guestSystems: z.array(GuestSystemSchema).max(10_000).optional(),
  /** VMs on it that run with the guest agent switched on, but got no answer; missing = not read. */
  silentAgents: z.array(z.number().int().min(0)).max(10_000).optional(),
  /** Its containers, and its VMs that allow it, from the inside; missing = not read. */
  insides: z.array(InsideSchema).max(10_000).optional(),
  /** The backups its storages hold; missing = not read. */
  stored: z.array(StoredBackupsSchema).max(64).optional(),
  /** Cards and USB devices a guest could get; missing = not read. */
  devices: z
    .object({ pci: z.array(PciDeviceSchema).max(512), usb: z.array(UsbDeviceSchema).max(256) })
    .optional(),
  /** Resource mappings and VM templates of the whole cluster; missing = not read. */
  mappings: z.array(MappingSchema).max(1000).optional(),
  templates: z.array(TemplateSchema).max(1000).optional(),
  /** ISO files this server reaches, `local:iso/debian-13.iso`; missing = not read. */
  isos: z.array(text(300)).max(5000).optional(),
  /** Container templates on its storages, `local:vztmpl/…`; missing = not read. */
  containerTemplates: z.array(text(300)).max(5000).optional(),
  /** What the server knows of its UPS (v1.44); missing = not read. */
  ups: z
    .object({
      /** UPSs plugged in by USB. */
      usb: z.array(text(260)).max(16),
      /** UPSs that NUT or apcupsd asks for; `status` null = no answer. */
      monitors: z
        .array(
          z.object({
            name: text(128),
            status: text(64).nullable(),
            /** Minutes the battery lasts at the load it has now, and that load in percent. */
            minutes: z.number().min(0).optional(),
            load: z.number().min(0).optional(),
          }),
        )
        .max(16),
      /** The program that shuts the server down is on. */
      running: z.boolean(),
      /** A program of a maker looks after it; what it knows is not read. */
      other: z.boolean(),
    })
    .optional(),
  /**
   * Read before the server is installed anew: its hardware still counts, not what was set up.
   * A new read replaces it.
   */
  outdated: z.boolean().optional(),
  /** Missing = every disk is handed over by itself, or it cannot be told. */
  raid: RaidSchema.optional(),
  /** Read by the installer ISO, before there is Proxmox VE: only its hardware is known. */
  bare: z.literal(true).optional(),
  /** Added in v1.5 (empty for reads stored before). */
  live: ServerLiveSchema.default(() => structuredClone(EMPTY_LIVE)),
});
export type ServerFacts = z.infer<typeof ServerFactsSchema>;

/** The reads that tell how the servers are set up now. */
export const currentReads = (servers: Record<string, ServerFacts>): Record<string, ServerFacts> =>
  Object.fromEntries(Object.entries(servers).filter(([, f]) => !f.outdated && !f.bare));

/** The servers name their guests, and there is none yet: what needs one waits for the first. */
export function noGuestsYet(servers: Record<string, ServerFacts>): boolean {
  const lists = Object.values(currentReads(servers)).flatMap((f) =>
    f.guests.list === null ? [] : [f.guests.list],
  );
  return lists.length > 0 && lists.every((l) => l.length === 0);
}
