// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { KeptAccessSchema } from './accessFacts.ts';
import { BackupServerFactsSchema } from './backupFacts.ts';
import { GuestKeySchema, GuestsSchema } from './guests.ts';
import { LiveGuestSchema, ServerFactsSchema, TemplateSchema } from './serverFacts.ts';
import { z } from 'zod';

/**
 * Single source of truth for the StrataProx project model.
 * Every TypeScript type used by the store, rule engine and generators is inferred from here,
 * and the same schemas validate persisted state and imported JSON files.
 *
 * Design choice: fields that only matter for some selections (e.g. `sharedBlockProtocol`)
 * are always present with a sensible default instead of being optional. Switching a choice
 * back and forth therefore never loses what the user entered, and generators never have
 * to deal with `undefined`.
 */

export const SCHEMA_VERSION = 1 as const;
export const MAX_NODES = 32;
export const MAX_NICS_PER_GROUP = 16;
export const MAX_NIC_GROUPS = 8;

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const NIC_SPEEDS = ['1G', '2.5G', '10G', '25G', '40G', '100G'] as const;
export const NicSpeedSchema = z.enum(NIC_SPEEDS);
export type NicSpeed = z.infer<typeof NicSpeedSchema>;

export const TRAFFIC_ROLES = [
  'management',
  'corosync0',
  'corosync1',
  'vm',
  'storage',
  // The second path to a SAN: a network, a port and a switch of its own.
  'storage2',
  'cephPublic',
  'cephCluster',
  'migration',
  'backup',
] as const;
export const TrafficRoleSchema = z.enum(TRAFFIC_ROLES);
export type TrafficRole = z.infer<typeof TrafficRoleSchema>;

export const PrimaryStorageSchema = z.enum([
  'zfs-replication',
  'ceph',
  'shared-block',
  'shared-file',
  'local',
]);
export type PrimaryStorage = z.infer<typeof PrimaryStorageSchema>;

export const MeshModeSchema = z.enum([
  'frr-openfabric',
  'frr-ospf',
  'routed-simple',
  'broadcast-bond',
]);
export type MeshMode = z.infer<typeof MeshModeSchema>;

export const BackupSolutionSchema = z.enum([
  'none',
  'pbs',
  'veeam',
  'pbs+veeam',
  'other',
  'pbs+other',
]);
export type BackupSolution = z.infer<typeof BackupSolutionSchema>;

// ---------------------------------------------------------------------------
// Reusable field validators
// ---------------------------------------------------------------------------

const isoDate = z.iso.datetime({ offset: true });

/** Proxmox cluster names: letters, digits and dashes, at most 15 characters. */
const clusterName = z.string().regex(/^[A-Za-z0-9-]{1,15}$/, {
  error: 'Use 1–15 letters, digits or dashes (Proxmox cluster name rules)',
});

const hostnamePrefix = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/, {
  error: 'Lowercase letters, digits and dashes; must start with a letter',
});

/** One label of a host name. */
export const HostLabelSchema = z.string().regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/, {
  error: 'Lowercase letters, digits and dashes; no dash at the start or end',
});

/** The name of a device that is no host: as it stands on its label. */
export const DeviceLabelSchema = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} ._()/&+-]{0,31}$/u, {
  error: 'Up to 32 letters, digits, spaces and . _ ( ) / & + -',
});

/** What a name pattern tells apart with `{type}`, with the short name each gets. */
export const DEFAULT_TYPE_NAMES = {
  pve: 'pve',
  pbs: 'pbs',
  veeam: 'veeam',
  nas: 'nas',
  san: 'san',
  sw: 'sw',
  qdevice: 'qdev',
  pdm: 'pdm',
  oob: 'oob',
  fc: 'fc',
  ups: 'ups',
  fw: 'fw',
  offsite: 'offsite',
  witness: 'witness',
};
export type DeviceType = keyof typeof DEFAULT_TYPE_NAMES;

const TypeNameSchema = HostLabelSchema.max(15, { error: 'At most 15 characters' });

/** `abc-{type}-###`: the hashes are the number, one per digit; `{type}` and `{room}` once each. */
export const NamePatternSchema = z
  .string()
  .max(40, { error: 'At most 40 characters' })
  .refine((p) => (p.match(/#+/g) ?? []).length === 1 && !p.includes('#####'), {
    error: 'One group of 1 to 4 # for the number, e.g. abc-pve-###',
  })
  .refine(
    (p) => {
      const rest = p.replace('{type}', 'x').replace('{room}', 'x').replace(/#+/, '0');
      return /^[a-z0-9-]+$/.test(rest) && !/^-|-$/.test(rest) && /[a-z]/.test(rest);
    },
    { error: 'Lowercase letters, digits, dashes, {type} and {room}; no dash at the start or end' },
  );

/** The highest number a name pattern may start with. */
export const MAX_START_NUMBER = 9000;

/** Names of servers and devices (v1.23), see model/naming.ts. */
export const NamingSchema = z.object({
  /** '' = `addressing.nodeNamePrefix` and the plain number, as before v1.23. */
  pattern: z.union([z.literal(''), NamePatternSchema]),
  /** Number of the first server. Devices always count from 1. */
  start: z.number().int().min(0).max(MAX_START_NUMBER),
  /** Servers that do not follow the pattern: name by node number. */
  own: z.record(z.string().regex(/^\d+$/), HostLabelSchema),
  types: z.object({
    pve: TypeNameSchema,
    pbs: TypeNameSchema,
    veeam: TypeNameSchema,
    nas: TypeNameSchema,
    san: TypeNameSchema,
    sw: TypeNameSchema,
    qdevice: TypeNameSchema,
    pdm: TypeNameSchema.default(DEFAULT_TYPE_NAMES.pdm),
    oob: TypeNameSchema.default(DEFAULT_TYPE_NAMES.oob),
    fc: TypeNameSchema.default(DEFAULT_TYPE_NAMES.fc),
    ups: TypeNameSchema.default(DEFAULT_TYPE_NAMES.ups),
    fw: TypeNameSchema.default(DEFAULT_TYPE_NAMES.fw),
    offsite: TypeNameSchema.default(DEFAULT_TYPE_NAMES.offsite),
    witness: TypeNameSchema.default(DEFAULT_TYPE_NAMES.witness),
  }),
  /** For the devices beside the servers; '' = none. Missing = the servers', if it has `{type}`. */
  devicePattern: z.union([z.literal(''), NamePatternSchema]).optional(),
  /** Devices with a name of their own, by key (model/naming.ts). */
  devices: z.record(z.string().max(80), DeviceLabelSchema).optional(),
});
export type Naming = z.infer<typeof NamingSchema>;
export const DEFAULT_NAMING: Naming = {
  pattern: '',
  start: 1,
  own: {},
  types: { ...DEFAULT_TYPE_NAMES },
};

const dnsDomain = z
  .string()
  .regex(
    /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/,
    {
      error: 'Enter a valid DNS domain, e.g. home.arpa',
    },
  );

/** Node number (1-based) as a record key. */
const NodeKeySchema = z.string().regex(/^[1-9]\d*$/);

export const VlanSchema = z.object({
  /** 802.1Q VLAN ID; `null` = untagged / native VLAN. */
  id: z.number().int().min(1).max(4094).nullable(),
  subnet: z.cidrv4({ error: 'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.20.0/24' }),
});
export type Vlan = z.infer<typeof VlanSchema>;

/**
 * Linux interface name as used in /etc/network/interfaces: 1–15 characters, starting with a
 * letter. Dots are excluded because ifupdown2 reads `name.N` as a VLAN interface.
 */
export const IFACE_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,14}$/;
export const IfaceNameSchema = z.string().regex(IFACE_NAME_RE, {
  error: 'Use 1–15 letters, digits, - or _, starting with a letter',
});

/** The bridge of the guests; short enough for a VLAN behind it, as in `vmbr0.4094`. */
export const DEFAULT_BRIDGE = 'vmbr0';
export const BridgeNameSchema = z.string().regex(/^(?!(?:lo|bond\d+)$)[a-zA-Z][a-zA-Z0-9_]{0,9}$/, {
  error: 'Use 1–10 letters, digits or _, starting with a letter',
});

export const NicGroupSchema = z.object({
  count: z.number().int().min(1).max(MAX_NICS_PER_GROUP),
  speed: NicSpeedSchema,
  /** The NICs of this row support RDMA (RoCE v2), as NVMe/RoCE needs. Missing = no. */
  rdma: z.boolean().optional(),
  /**
   * Optional real interface names (`eno1`, `enp65s0f0np0`) for the NICs of this group, in
   * order; '' or missing = automatic `nicN`. Kept with the group so they follow it when
   * other groups change. Entries beyond `count` are kept but unused.
   */
  names: z
    .array(z.union([IfaceNameSchema, z.literal('')]))
    .max(MAX_NICS_PER_GROUP)
    .optional(),
});
export type NicGroup = z.infer<typeof NicGroupSchema>;

// ---------------------------------------------------------------------------
// Config sections
// ---------------------------------------------------------------------------

export const MetaSchema = z.object({
  name: z.string().trim().min(1, { error: 'Project name is required' }).max(80),
  /** The state before a change, kept to look at: the project it is of. */
  kept: z
    .object({
      of: z.string().max(80),
      /** Not an older state, but work that could not be stored: the newest there is. */
      unsent: z.literal(true).optional(),
    })
    .optional(),
  pveVersion: z.literal([8, 9]),
  /**
   * new: planning hardware that does not exist yet; existing: the servers are there and
   * the wizard starts by reading them (v1.4; defaults on load).
   */
  mode: z.enum(['new', 'existing']).default('new'),
  /** Homelab or test setup: missing redundancy is a note there. Not set = production. */
  purpose: z.enum(['production', 'homelab']).optional(),
  /** The public SSH key that new VMs from a template and containers let in. */
  guestKey: GuestKeySchema.optional(),
  /** Read from a running cluster (v1.29): the steps for new servers are not for it. */
  running: z.boolean().optional(),
  /** Set up by its own plan; only worked out (engine/asBuilt.ts), in no saved project. */
  built: z.boolean().optional(),
  /** Health checks on things no server told, until the user answers them (v1.30). */
  unread: z.array(z.string().max(64)).max(64).optional(),
  /** Answers to what no server tells (engine/confirm.ts), by question. */
  answers: z.record(z.string().max(40), z.string().max(20)).optional(),
  /** Parts of the design that are right though they are what a new project starts with. */
  confirmed: z.array(z.string().max(64)).max(64).optional(),
  /** Recommendations that do not matter here: the fingerprint of each, by check. */
  hidden: z.record(z.string().max(64), z.string().max(4000)).optional(),
  createdAt: isoDate,
  updatedAt: isoDate,
});

export const MAX_SOCKETS = 8;

/** Hardware per server and the planned guest load, for the compute sizing (0 = not specified). */
export const ComputeSchema = z.object({
  /** Physical cores of one CPU (not threads); a server has `coresPerServer` of them. */
  coresPerSocket: z.number().int().min(0).max(1024),
  /** Occupied CPU sockets per server: Proxmox VE is licensed by them. Added in v1.14. */
  socketsPerNode: z.number().int().min(1).max(MAX_SOCKETS).default(1),
  /** RAM per server in GB. */
  ramPerNodeGb: z.number().int().min(0).max(65_536),
  /**
   * `guests` = the two sums below follow the project's VMs and containers (engine/guestLoad.ts);
   * `own` = a number of the user's own. Not set = nobody chose yet, so they are typed in.
   */
  loadFrom: z.enum(['guests', 'own']).optional(),
  /** vCPUs of all guests together. */
  plannedVcpu: z.number().int().min(0).max(1_000_000),
  /** RAM of all guests together, in GB. */
  plannedRamGb: z.number().int().min(0).max(10_000_000),
  /**
   * The disks of all guests, with those that are still to move here, in TB (engine/guestLoad.ts):
   * counted once, for the page, the order list, the checks and the papers alike. Nobody types it in.
   */
  counted: z
    .object({
      /** On the main storage, and on all of them. */
      mainTb: z.number().min(0),
      allTb: z.number().min(0),
      /** What the jobs send to the backup server; of it in use, as far as the storages tell. */
      backupTb: z.number().min(0),
    })
    .optional(),
  /**
   * Servers with other hardware than the fields above, keyed by node number: what an imported
   * cluster really has. Nodes beyond the node count are ignored. Added in v1.35.
   */
  nodes: z
    .record(
      NodeKeySchema,
      z.object({
        coresPerSocket: z.number().int().min(0).max(1024),
        socketsPerNode: z.number().int().min(1).max(MAX_SOCKETS),
        ramPerNodeGb: z.number().int().min(0).max(65_536),
      }),
    )
    .optional(),
});
export type ComputeConfig = z.infer<typeof ComputeSchema>;

export const DEFAULT_COMPUTE: ComputeConfig = {
  coresPerSocket: 0,
  socketsPerNode: 1,
  ramPerNodeGb: 0,
  plannedVcpu: 0,
  plannedRamGb: 0,
};

/** A room's own name, e.g. `RZ Nord`; empty = its letter. Plain text: it ends up in comments. */
export const SiteNameSchema = z
  .string()
  .trim()
  .max(24, { error: 'At most 24 characters' })
  .regex(/^[\p{L}\p{N} ._()/&,+-]*$/u, {
    error: 'Letters, digits, spaces and . _ ( ) / & , + - only',
  });

/** A room for the servers and what they need: A or B. */
/**
 * The switches of a design, up to eight (model/switches.ts). `oob` is the third one: projects from
 * before had it for remote maintenance only, and their names, places and cables go by this ID.
 */
export const SWITCH_IDS = ['0', '1', 'oob', '3', '4', '5', '6', '7'] as const;
export const SwitchIdSchema = z.enum(SWITCH_IDS);
export type SwitchId = z.infer<typeof SwitchIdSchema>;
/** Beside the first three. */
export const MAX_MORE_SWITCHES = SWITCH_IDS.length - 3;

/** The switch of a host or storage: `a` and `b` are the first two. With two cables, the first one. */
export const UplinkSwitchSchema = z.enum(['a', 'b', 'oob', '3', '4', '5', '6', '7']);
export type UplinkSwitch = z.infer<typeof UplinkSwitchSchema>;

export const ServerRoomSchema = z.enum(['a', 'b']);
export type ServerRoom = z.infer<typeof ServerRoomSchema>;
/** The QDevice's room: A or B, or room C, which is kept for it. */
export const QdeviceRoomSchema = z.enum(['a', 'b', 'c']);
export type QdeviceRoom = z.infer<typeof QdeviceRoomSchema>;

/**
 * Where the parts stand (v1.14). A room has its own power and fire protection: a server
 * room, a rack room or a building. A and B hold the servers and what they need, C only the
 * QDevice, D only the offsite copy. A room counts once something stands in it: servers in
 * A and B make a cluster stretched over two rooms.
 */
export const RoomsSchema = z.object({
  /** Names of rooms A, B, C and D; empty = the letter. */
  names: z
    .tuple([SiteNameSchema, SiteNameSchema, SiteNameSchema, SiteNameSchema])
    .default(['', '', '', '']),
  /** The room of each server, by node number − 1; missing = A. */
  servers: z.array(ServerRoomSchema).max(MAX_NODES).default([]),
  /** Switch A and switch B. */
  switches: z.tuple([ServerRoomSchema, ServerRoomSchema]).default(['a', 'a']),
  /** The switches from the fourth on; missing = A. The third one is `oob`. */
  moreSwitches: z.array(ServerRoomSchema).max(MAX_MORE_SWITCHES).optional(),
  /** The main SAN or NAS (one array; a mirrored pair has one array in A and one in B). */
  storage: ServerRoomSchema.default('a'),
  /** The backup server (a PBS of its own, or Veeam). */
  backup: ServerRoomSchema.default('a'),
  /** The QDevice (witness). */
  qdevice: QdeviceRoomSchema.default('c'),
  /** The third switch. */
  oob: ServerRoomSchema.default('a'),
  /** A firewall or router of its own; missing = A. */
  router: ServerRoomSchema.optional(),
  /** Both rooms are there, also while nothing stands in one of them (v2.2). */
  both: z.literal(true).optional(),
  /** Room D, the offsite copy's: another room in the same building, or outside it. */
  offsite: z.enum(['building', 'external']).default('external'),
  /**
   * What goes from room A to room B: cables laid straight through, fibres of the building, or
   * nothing yet; missing = nobody has said.
   */
  between: z
    .object({
      way: z.enum(['direct', 'fibre', 'none']),
      /** Single fibres that are free; 0 = not known. */
      fibres: z.int().min(0).max(9999).default(0),
    })
    .optional(),
  /** Length of a cable from room A to room B, in metres; missing = nobody has said. */
  distanceM: z.number().min(1).max(40_000).optional(),
});
export type Rooms = z.infer<typeof RoomsSchema>;
export const DEFAULT_ROOMS: Rooms = {
  names: ['', '', '', ''],
  servers: [],
  switches: ['a', 'a'],
  storage: 'a',
  backup: 'a',
  qdevice: 'c',
  oob: 'a',
  offsite: 'external',
};

/** Address of a device outside the servers; '' = not decided yet (commands show a placeholder). */
export const DeviceAddressSchema = z.union([
  z.ipv4({ error: 'Enter an IPv4 address' }),
  z.literal(''),
]);
export const MAX_TIME_SERVERS = 4;
/** An address or a name; it goes into a file of chrony. The end of a name is never a number. */
export const TimeServerSchema = z
  .string()
  .refine(
    (x) =>
      z.ipv4().safeParse(x).success ||
      (x.length <= 253 &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x)),
    { error: 'Enter an address or a name such as ntp.example.com' },
  );
export const MAX_OWN_DEVICES = 200;
/** An access point, a printer, or a device of the design that has no place for its address. */
export const OwnDeviceSchema = z.object({
  id: z.string().regex(/^device\.\d+$/),
  name: z.string().trim().max(40, { error: 'At most 40 characters' }),
  /** The device of the project it is, by its key; then that says the name. */
  device: z.string().max(80).optional(),
  /** Its network is the one this is in. */
  address: DeviceAddressSchema,
});
export type OwnDevice = z.infer<typeof OwnDeviceSchema>;
/** A NAS has one address, a SAN one per portal; missing entries are not decided yet. */
const StorageAddressesSchema = z.array(DeviceAddressSchema).max(16).default([]);

export const MAX_VMID = 999_999_999;
export const VmIdRangeSchema = z
  .object({ from: z.int().min(100).max(MAX_VMID), to: z.int().min(100).max(MAX_VMID) })
  .refine((r) => r.from < r.to, { error: 'The first number has to be below the last one' });
export type VmIdRange = z.infer<typeof VmIdRangeSchema>;

/** As Proxmox Backup Server takes it: up to 7 parts, each as an ID. */
export const PbsNamespaceSchema = z
  .string()
  .trim()
  .max(100, { error: 'At most 100 characters' })
  .regex(/^[A-Za-z0-9_][A-Za-z0-9._-]{0,31}(\/[A-Za-z0-9_][A-Za-z0-9._-]{0,31}){0,6}$/, {
    error: 'Letters, digits, dots, dashes or underscores',
  });

export const ClusterSchema = z.object({
  deployment: z.enum(['standalone', 'cluster']),
  nodeCount: z.number().int().min(1).max(MAX_NODES),
  haRequired: z.boolean(),
  /** External QDevice/witness (corosync-qnetd). Asked for when the node count is even. */
  qdevice: z.enum(['none', 'available']),
  /** IPv4 of the QDevice/witness host; empty = not decided yet (guides show a placeholder). */
  qdeviceAddress: DeviceAddressSchema.default(''),
  /**
   * The QDevice host has a second NIC on the other switch, so a switch failure does not cost
   * the tie-break vote. Only with redundant switches, and the default there
   * (`quorum.qdevice-single-uplink` warns without it). Added in v1.13.
   */
  qdeviceDualUplink: z.boolean().default(true),
  /** The one switch without a second NIC; null = the switch in its room. Added in v1.14. */
  qdeviceUplink: UplinkSwitchSchema.nullable().default(null),
  clusterName,
  /**
   * Numbers for the VMs and containers of this cluster, so that no other one has them (v2.2).
   * Missing = from 100 on, as Proxmox VE does it.
   */
  vmIds: VmIdRangeSchema.optional(),
  /** Added in v1.3; older projects get "not specified" on load. */
  compute: ComputeSchema.default(() => ({ ...DEFAULT_COMPUTE })),
});

// ---------------------------------------------------------------------------
// Proxmox SDN (zones and VNets for guest networks)
// ---------------------------------------------------------------------------

export const SDN_ZONE_TYPES = ['vlan', 'vxlan', 'evpn', 'simple'] as const;
export const SdnZoneTypeSchema = z.enum(SDN_ZONE_TYPES);
export type SdnZoneType = z.infer<typeof SdnZoneTypeSchema>;
export const MAX_VNETS = 32;
/** VXLAN network identifier range (24 bit). */
export const MAX_VNI = 16_777_215;

/** Proxmox SDN zone and VNet IDs: up to 8 letters/digits, starting with a letter. */
export const SdnIdSchema = z.string().regex(/^[a-z][a-z0-9]{0,7}$/, {
  error: 'Up to 8 lowercase letters or digits, starting with a letter',
});

const SPELLED: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss', æ: 'ae', ø: 'oe', å: 'aa' }; // prettier-ignore
/** The name of a VNet as Proxmox VE takes it: without umlauts and accents. */
export const pveAlias = (name: string): string =>
  name
    .normalize('NFC')
    .replace(/[äöüÄÖÜßæøå]/g, (x) => SPELLED[x]!)
    .normalize('NFD')
    .replace(/[^\w\s().-]/g, '');

export const VnetSchema = z.object({
  id: SdnIdSchema,
  /** Description shown in the GUI; Proxmox VE gets it as `pveAlias` writes it. */
  alias: z
    .string()
    .trim()
    .max(64)
    .regex(/^[\p{L}\p{N}\s()._-]*$/u, { error: 'Letters, digits, spaces and ( ) - _ . only' }),
  /** VLAN ID (VLAN zone) or VNI (VXLAN/EVPN); ignored by simple zones. */
  tag: z.number().int().min(1).max(MAX_VNI),
  /** Optional guest subnet (IPAM, DHCP, gateway); '' = layer 2 only. */
  subnet: z.union([
    z.cidrv4({ error: 'Enter an IPv4 subnet in CIDR notation, e.g. 10.20.0.0/24' }),
    z.literal(''),
  ]),
  /** Gateway in the subnet; required by EVPN and simple zones to route. '' = none. */
  gateway: z.union([z.ipv4({ error: 'Enter an IPv4 address' }), z.literal('')]),
  /** Source NAT for outbound traffic (simple and EVPN zones). */
  snat: z.boolean(),
});
export type Vnet = z.infer<typeof VnetSchema>;

export const SdnSchema = z.object({
  zoneType: SdnZoneTypeSchema,
  zoneId: SdnIdSchema,
  vnets: z.array(VnetSchema).max(MAX_VNETS),
  /** The one the bridge itself stands for without SDN; missing = the one with its number. */
  mainVnet: SdnIdSchema.optional(),
  /** BGP AS number of the EVPN controller (private range by default). */
  evpnAsn: z.number().int().min(1).max(4_294_967_295),
  /** VNI of the EVPN zone's VRF (layer-3 routing between VNets). */
  evpnVrfVni: z.number().int().min(1).max(MAX_VNI),
  /**
   * EVPN: core routers the exit nodes peer with over BGP, so the core learns the VNet
   * subnets. Empty = no peering (the core needs static routes). Added in v1.13.
   */
  corePeers: z.array(z.ipv4()).max(4).default([]),
  /** AS number of the core routers; a different one than `evpnAsn` means eBGP. */
  coreAsn: z.number().int().min(1).max(4_294_967_295).default(65001),
});
export type SdnConfig = z.infer<typeof SdnSchema>;

export const DEFAULT_SDN: SdnConfig = {
  zoneType: 'vlan',
  zoneId: 'main',
  vnets: [
    { id: 'vnet100', alias: 'VMs', tag: 100, subnet: '10.10.100.0/24', gateway: '', snat: false },
  ],
  evpnAsn: 65000,
  evpnVrfVni: 10000,
  corePeers: [],
  coreAsn: 65001,
};

/** What a port is cabled with. Fibre takes a transceiver at each end; the others have theirs. */
export const CABLE_KINDS = ['copper', 'dac', 'aoc', 'multimode', 'singlemode'] as const;
export type CableKind = (typeof CABLE_KINDS)[number];
export const CableSchema = z.object({
  kind: z.enum(CABLE_KINDS).optional(),
  /** Metres; 0 = not decided. Missing = as suggested (engine/cables.ts). */
  lengthM: z.number().min(0).max(40_000).optional(),
  /** An RJ45 cable at a slot (SFP+) of a server: a module there turns the one into the other. */
  module: z.literal(true).optional(),
});
export type CableChoice = z.infer<typeof CableSchema>;

/** Traffic a manually assigned link can carry (see networkGenerator.ts `LinkPurpose`). */
export const PORT_ROLES = [
  ...(['frontend', 'management', 'storage', 'cephCluster', 'corosync'] as const),
  // One network each. Where one is not named, it goes with `storage`, or the plan places it.
  ...(['cephPublic', 'migration', 'corosync1', 'storage2'] as const),
] as const;
export const PortRoleSchema = z.enum(PORT_ROLES);
export type PortRole = z.infer<typeof PortRoleSchema>;

/** A physical port, as `group.position` in `nicGroups` (stable when names or order change). */
export const PortRefSchema = z.string().regex(/^\d+\.\d+$/);

const VlanIdSchema = z.number().int().min(1).max(4094);
export const MAX_PORT_VLANS = 128;
export const MAX_DEVICE_PORTS = 8;
/** The VLANs of a cable that is not one of the servers, or of a free port of a switch. */
export const PortVlansSchema = z.object({
  /** 'native' = without a number; null = everything is tagged. */
  untagged: z.union([VlanIdSchema, z.literal('native')]).nullable(),
  tagged: z.array(VlanIdSchema).max(MAX_PORT_VLANS),
});
export type PortVlansChoice = z.infer<typeof PortVlansSchema>;

/**
 * One manually defined link: a single port, or a bond when it has several ports.
 * `mesh` marks the ports as direct full-mesh ports instead (no bond, no roles).
 */
export const PortLinkSchema = z.object({
  ports: z.array(PortRefSchema).min(1).max(MAX_NICS_PER_GROUP),
  roles: z.array(PortRoleSchema).max(PORT_ROLES.length),
  bondMode: z.enum(['802.3ad', 'active-backup']).optional(),
  mesh: z.boolean().optional(),
  /** One of `network.bridges` on these ports. */
  bridge: BridgeNameSchema.optional(),
  /**
   * The VLAN that goes untagged, when somebody chose it; null = none does. Missing = a network that
   * is alone on its port goes untagged, several are tagged.
   */
  native: VlanIdSchema.nullable().optional(),
  /**
   * With `native: null`: only the networks of the servers go tagged. The VMs on the bridge here go
   * untagged as before, in a VLAN nobody gave a number.
   */
  plain: z.literal(true).optional(),
  /**
   * Its cable goes straight to the router of the internet line, not to a switch: a bridge for a
   * firewall that is a VM. Only of one port, and as long as there is a bridge on it.
   */
  to: z.literal('router').optional(),
  /** VLANs the switch lets through as well, beside those of the networks on these ports. */
  vlans: z.array(VlanIdSchema).max(MAX_PORT_VLANS).optional(),
  /** Of `network.serverNets`, by ID, those that are here and not on the main bridge. */
  nets: z
    .array(z.string().regex(/^net\d+$/))
    .max(16)
    .optional(),
});
export type PortLink = z.infer<typeof PortLinkSchema>;

export const MAX_SERVER_NETS = 16;
/** One more network of the servers: a Linux VLAN with an address on each (engine/serverNets.ts). */
export const ServerNetSchema = z.object({
  id: z.string().regex(/^net\d+$/),
  /** What it is for, e.g. “Replica”. */
  name: z.string().trim().max(64, { error: 'At most 64 characters' }).default(''),
  vlan: VlanIdSchema,
  subnet: z
    .union([
      z.cidrv4({ error: 'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.20.0/24' }),
      z.literal(''),
    ])
    .default(''),
});
export type ServerNet = z.infer<typeof ServerNetSchema>;

export const MAX_GUEST_VLANS = 64;
/** A further network for guests: a VLAN on the bridge that is there (engine/guestVlans.ts). */
export const GuestVlanSchema = z.object({
  vlan: z.number().int().min(1).max(4094),
  /** What it is for, e.g. “Helpdesk”. */
  name: z.string().trim().max(64, { error: 'At most 64 characters' }).default(''),
  subnet: z
    .union([
      z.cidrv4({ error: 'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.20.0/24' }),
      z.literal(''),
    ])
    .default(''),
});
export type GuestVlan = z.infer<typeof GuestVlanSchema>;

/** A bridge for guests beside the main one (engine/moreBridges.ts). */
export const MoreBridgeSchema = z.object({
  name: BridgeNameSchema,
  /** What it is for, e.g. “WAN”. */
  note: z.string().trim().max(64, { error: 'At most 64 characters' }).default(''),
  vlanAware: z.boolean().default(false),
  /** The servers have an address on it, counted as in the other networks; '' = none. */
  subnet: z
    .union([
      z.cidrv4({ error: 'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.20.0/24' }),
      z.literal(''),
    ])
    .default(''),
});
export type MoreBridge = z.infer<typeof MoreBridgeSchema>;
export const MAX_MORE_BRIDGES = 16;

/**
 * Words StrataProx itself once saved as a name, in the language of that day. An empty name is
 * shown in the language of now.
 */
const withoutOwnWord =
  (...words: string[]) =>
  (text: string) =>
    words.includes(text) ? '' : text;
const noNewLine = withoutOwnWord('New line', 'Neue Zeile');
const noTaken = withoutOwnWord('Occupied', 'Belegt');
const noPatchPanel = withoutOwnWord('Patch panel', 'Patchpanel');

/** Text of the order list: a model, an article, a reason. */
const orderText = (max: number) => z.string().trim().max(max, { error: `At most ${max} characters` }); // prettier-ignore
export const OrderModelSchema = orderText(160);
/** '' = nobody has said what (engine/billOfMaterials.ts, `ownPartText`). */
export const OrderItemSchema = orderText(200);
/** A line of the user's own on the order list, e.g. a warranty. */
export const OwnPartSchema = z.object({
  id: z.string().regex(/^own\.\d+$/),
  count: z.number().int().min(1).max(100_000),
  item: OrderItemSchema,
  reason: orderText(300),
});
export type OwnPart = z.infer<typeof OwnPartSchema>;
export const MAX_OWN_PARTS = 100;

/** Who gets the order, where and by when; on the document for the sales department. */
export const OrderDeliverySchema = z.object({
  /** The supplier it goes to; the customer is who orders. */
  to: orderText(200).optional(),
  contact: orderText(200).optional(),
  address: orderText(500).optional(),
  date: z.iso.date().optional(),
  note: orderText(1000).optional(),
});
export type OrderDelivery = z.infer<typeof OrderDeliverySchema>;

/** Currencies of the prices on the order list. */
export const CURRENCIES = ['EUR', 'CHF', 'USD', 'GBP'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const MAX_PRICE = 10_000_000;

/** What the order list knows beyond the design (engine/billOfMaterials.ts), by line. */
/** What was ordered, by line: how many, in the words of that day, and what it had to be. */
export const SentSchema = z.record(
  z.string().max(80),
  z.object({
    count: z.number().int().min(0).max(1_000_000),
    item: z.string().max(200),
    as: z.string().max(200).optional(),
    /** Under which name its price was kept that day: what is ordered costs what it cost. */
    paid: z.string().max(200).optional(),
    /** So many of it have arrived. */
    came: z.number().int().min(0).max(1_000_000).optional(),
    /** What one piece cost in the end, where that is not the agreed price. */
    cost: z.number().min(0).max(MAX_PRICE).optional(),
  }),
);
export type Sent = z.infer<typeof SentSchema>;
export const OrderSchema = z.object({
  /** The model the user wants, as text. */
  models: z.record(z.string().max(80), OrderModelSchema).optional(),
  /** What one piece costs, as the user was told; of a subscription, per year. */
  prices: z.record(z.string().max(80), z.number().min(0).max(MAX_PRICE)).optional(),
  /** Of these prices; missing = euros. */
  currency: z.enum(CURRENCIES).optional(),
  /** Whether these prices have the VAT in them; missing = nobody has said. */
  vat: z.enum(['without', 'with']).optional(),
  /** Already there, or not needed (true); to be ordered after all (false). */
  there: z.record(z.string().max(80), z.boolean()).optional(),
  /** Servers that are there already, by number: nothing in them is ordered. */
  serversThere: z.array(z.number().int().min(1).max(MAX_NODES)).max(MAX_NODES).optional(),
  /** What was in each of them when that was said, by line: more than that is ordered. */
  serversHold: z
    .record(
      z.string().regex(/^server-\d{1,3}$/),
      z.record(z.string().max(120), z.number().int().min(0).max(100_000)),
    )
    .optional(),
  /** How many of each line somebody has said to be ordered. */
  ordered: z.record(z.string().max(80), z.number().int().min(0).max(1_000_000)).optional(),
  /** The same since January 2027, with what each line was. */
  sent: SentSchema.optional(),
  own: z
    .array(OwnPartSchema.transform((p) => ({ ...p, item: noNewLine(p.item) })))
    .max(MAX_OWN_PARTS)
    .optional(),
  /** Lines where no equivalent will do. */
  exact: z.record(z.string().max(80), z.literal(true)).optional(),
  delivery: OrderDeliverySchema.optional(),
  /** Cables of the devices beside the servers, with the speed of their ports. */
  cables: z
    .record(z.string().max(80), CableSchema.extend({ speed: NicSpeedSchema.optional() }))
    .optional(),
});
export type OrderConfig = z.infer<typeof OrderSchema>;

/** Ports of one kind beside each other on the front of a switch. */
export const SwitchPortGroupSchema = z.object({
  count: z.int().min(1).max(128),
  speed: NicSpeedSchema,
  /** What stands before the number, `sfp-sfpplus`; '' = numbered on after the group before. */
  name: z.string().trim().max(20, { error: 'At most 20 characters' }).default(''),
});
export type SwitchPortGroup = z.infer<typeof SwitchPortGroupSchema>;
export const MAX_SWITCH_GROUPS = 8;

/**
 * Out-of-band management: the BMCs of the servers and hosts, the management ports of the
 * storage controllers and switches. `separate` = a switch of its own, `shared` = a VLAN on
 * the cluster switches, `none` = not planned. Added in v1.13.
 */
export const OobSchema = z.object({
  placement: z.enum(['separate', 'shared', 'none']),
  subnet: z.cidrv4({ error: 'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.99.0/24' }),
  /** VLAN on the cluster switches (`shared`); null = untagged there. */
  vlan: z.number().int().min(1).max(4094).nullable(),
  /** It has no network of its own but is in that of the management (model/maintenance.ts). */
  uses: z.literal('management').optional(),
  /**
   * With `separate`: the switch all of it is plugged into, when that carries other traffic too;
   * missing = the third one, which is there for this alone.
   */
  on: SwitchIdSchema.optional(),
  /** Addresses of the servers' controllers as they are, by server; missing = counted. */
  addresses: z.record(NodeKeySchema, z.ipv4()).optional(),
  /** Devices that are looked after over their other ports: they have none for this alone. */
  noPort: z.array(z.string().max(80)).max(64).optional(),
  /** Addresses somebody entered for the other ports, by their ID (`bmc-pbs`, `switch-1`). */
  given: z.record(z.string().max(80), z.ipv4()).optional(),
  /**
   * Host numbers of the other ports, by their ID (`bmc-pbs`, `switch-1`): where they would get
   * another one because something was added or went. Missing = counted.
   */
  hosts: z.record(z.string().max(80), z.int().min(1).max(65_534)).optional(),
});
export type OobConfig = z.infer<typeof OobSchema>;
export const DEFAULT_OOB: OobConfig = { placement: 'separate', subnet: '10.10.99.0/24', vlan: 99 };

/**
 * What connects the networks with each other and with the internet: the router of the internet
 * line, a firewall, or the switch. Its rules are not planned here. Missing = nobody has said.
 */
export const RouterSchema = z.object({
  kind: z.enum(['router', 'firewall', 'switch']),
  /** A firewall is a device of its own, or runs as a VM on this cluster. */
  place: z.enum(['device', 'vm']).default('device'),
  /** Two of them: when one fails, the other takes over. */
  pair: z.boolean().default(false),
  /** One firewall with a cable to each of the two switches. */
  bothSwitches: z.boolean().optional(),
  /** Its cables (`router`, `router-2`, `router/2`) on switches somebody picked; missing = by its room. */
  on: z.partialRecord(z.enum(['router', 'router-2', 'router/2']), SwitchIdSchema).optional(),
  /** The VMs it is, by their numbers. */
  guests: z.array(z.int().min(1).max(999_999_999)).max(2).default([]),
  /**
   * Networks that go another way (engine/router.ts): over the switch, or nowhere. Of a bridge beside
   * the main one nobody knows it, so `router` is said as well.
   */
  routes: z.record(z.string().max(64), z.enum(['router', 'switch', 'none'])).optional(),
});
export type RouterConfig = z.infer<typeof RouterSchema>;

/** `1`, `Gb2`, `OCP 1`: as it is printed on the case, or counted. */
export const SocketSchema = z
  .string()
  .trim()
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._/()-]{0,31}$/u, {
    error: 'Up to 32 letters and digits, such as 1, Gb2 or PCIe 3 / port B',
  });

/** A jack for copper, or a slot for a DAC or a module: SFP, SFP+, SFP28, QSFP. */
export const SwitchPlugSchema = z.enum(['rj45', 'sfp']);
export type SwitchPlug = z.infer<typeof SwitchPlugSchema>;

export const NetworkSchema = z.object({
  nicGroups: z.array(NicGroupSchema).min(1).max(MAX_NIC_GROUPS),
  /**
   * Where a port goes, when the user picked. `a`, `b` and `oob` count only while the port is not
   * in a bond, as in projects from before; the IDs count for the ports of a bond, too.
   */
  portSwitch: z.record(PortRefSchema, z.enum(['a', 'b', ...SWITCH_IDS])).optional(),
  /** Which sockets the ports with 10 GbE have, as somebody said (model/jacks.ts); missing = nobody. */
  jacks: z
    .object({
      servers: SwitchPlugSchema.optional(),
      switches: z.partialRecord(SwitchIdSchema, SwitchPlugSchema).optional(),
    })
    .optional(),
  switch: z.object({
    vlan8021q: z.boolean(),
    lacp8023ad: z.boolean(),
    /** Two switches for the servers, not one; with LACP they must act as one (derive.ts). */
    redundantSwitches: z.boolean(),
    /** Cables between two that act as one; missing = two, so that one can fail. */
    pairCables: z.literal(1).optional(),
    /** Free ports per switch for the servers; 0 = not specified (no check). */
    portsPerSwitch: z.number().int().min(0).max(1024).default(0),
    /** The third switch is one like the others, not only for remote maintenance. */
    third: z.literal(true).optional(),
    /** How many there are beside the first three. */
    more: z.number().int().min(1).max(MAX_MORE_SWITCHES).optional(),
    /**
     * How StrataProx drew the switches of a running cluster while nobody has said which ports they
     * have: what stands there does not get another one because a server comes or goes.
     */
    drawn: z
      .partialRecord(
        SwitchIdSchema,
        z.object({
          groups: z.array(SwitchPortGroupSchema).min(1).max(MAX_SWITCH_GROUPS),
          place: z.record(z.string().max(100), z.int().min(1).max(1024)),
        }),
      )
      .optional(),
    /** The other switch of what has a cable to two, where it stays although another one came. */
    partners: z.partialRecord(SwitchIdSchema, SwitchIdSchema).optional(),
    /** Letters of switches that keep theirs since one before them went; missing = counted. */
    letters: z.partialRecord(SwitchIdSchema, z.string().regex(/^[A-Z]$/)).optional(),
    /** What a switch can do, where it differs from the above. */
    own: z
      .partialRecord(
        SwitchIdSchema,
        z.object({
          vlan: z.boolean().optional(),
          lacp: z.boolean().optional(),
          /** It acts as one with this switch (MLAG or stacking). */
          with: SwitchIdSchema.optional(),
        }),
      )
      .optional(),
    /** From top to bottom, while no rack says it. */
    order: z.array(SwitchIdSchema).max(SWITCH_IDS.length).optional(),
  }),
  stack: z.enum(['linux', 'sdn']),
  /** The servers tell their switches who they are, and learn who those are (lldpd). */
  lldp: z.boolean().optional(),
  /** What the bridge of the guests is called; absent = vmbr0 (engine/mainBridge.ts). */
  bridge: BridgeNameSchema.optional(),
  /** Bridges for guests beside it; the ports they are on are in the port assignment. */
  bridges: z.array(MoreBridgeSchema).max(MAX_MORE_BRIDGES).optional(),
  /** Further networks of the servers, beside those with a job StrataProx knows. */
  serverNets: z.array(ServerNetSchema).max(MAX_SERVER_NETS).optional(),
  /** Further networks for guests on the main bridge, without SDN. */
  guestVlans: z.array(GuestVlanSchema).max(MAX_GUEST_VLANS).optional(),
  /**
   * Per-node interface names that differ from `nicGroups[].names`, keyed by node number:
   * `[group][position]`, '' = use the default name. Nodes beyond the node count are ignored.
   */
  nodeNicNames: z
    .record(
      NodeKeySchema,
      z.array(z.array(z.union([IfaceNameSchema, z.literal('')])).max(MAX_NICS_PER_GROUP)),
    )
    .optional(),
  /**
   * StrataProx gives the fastest ports to the storage, not to the guests. Missing in plans from
   * before: their ports stay as they were.
   */
  storageFirst: z.literal(true).optional(),
  /**
   * Manual port assignment (v1.2). Absent = the planner assigns ports automatically.
   * Ports not listed in any link stay unused.
   */
  portLayout: z
    .array(PortLinkSchema)
    .max(MAX_NIC_GROUPS * MAX_NICS_PER_GROUP)
    .optional(),
  /** Read from the servers: a NAS or SAN and Ceph use different ports, which the plan shows as one. */
  storageApart: z.literal(true).optional(),
  /**
   * Ports of single servers that go to another switch than those of the others, by node number
   * (engine/serverCabling.ts); `portSwitch` counts for all.
   */
  nodeSwitches: z.record(NodeKeySchema, z.record(PortRefSchema, z.enum(SWITCH_IDS))).optional(),
  /**
   * Where the RJ45 cable of a port for remote maintenance (`oob/bmc-pbs`) or of a UPS (`ups-1/1`)
   * goes, when the switch it would go to has no RJ45 port free; missing = the usual one.
   */
  jackOn: z.record(z.string().max(100), SwitchIdSchema).optional(),
  /**
   * VLANs somebody chose: by the cable (`nas-main/1`, `oob/bmc-1`), or of a free port of a switch
   * (`port/0/17`). Those of the servers are in `portLayout`.
   */
  portVlans: z.record(z.string().max(100), PortVlansSchema).optional(),
  /**
   * The ports of a backup server or a NAS (`pbs`, `nas-main`), where they are not as StrataProx
   * plans them; those in no bond work on their own (engine/devicePorts.ts).
   */
  devicePorts: z
    .record(
      z.string().max(80),
      z.object({
        count: z.int().min(1).max(MAX_DEVICE_PORTS),
        bonds: z
          .array(
            z.object({
              /** Counted from 1. */
              ports: z.array(z.int().min(1).max(MAX_DEVICE_PORTS)).min(2).max(MAX_DEVICE_PORTS),
              /** Both at once; missing = one works, the others are spare. */
              lacp: z.literal(true).optional(),
            }),
          )
          .max(MAX_DEVICE_PORTS / 2),
      }),
    )
    .optional(),
  /** What VLANs are for that only the switches know, by number: `Printers`. */
  vlanNames: z
    .record(
      z.string().regex(/^\d{1,4}$/),
      z.string().trim().max(64, { error: 'At most 64 characters' }),
    )
    .optional(),
  /** Those of them somebody has put there: StrataProx leaves them where they are. */
  jackKept: z.array(z.string().max(100)).max(200).optional(),
  /** What stands at the back of a server beside a port, by its name (model/sockets.ts). */
  sockets: z.record(NodeKeySchema, z.record(z.string().max(64), SocketSchema)).optional(),
  /** Ports that have no cable on purpose, by node number (model/noCable.ts). */
  noCable: z
    .record(NodeKeySchema, z.array(PortRefSchema).max(MAX_NIC_GROUPS * MAX_NICS_PER_GROUP))
    .optional(),
  /**
   * The cluster runs on one Corosync link only (v1.36), as an import found it: the plan then
   * shows no second one. Absent = two links, which every new plan gets.
   */
  oneCorosyncLink: z.boolean().optional(),
  /**
   * Servers with ports of their own, keyed by node number: they replace `nicGroups`,
   * `nodeNicNames` and `portLayout` there (see `configForNode`). Nodes beyond the node count
   * are ignored. From an import, or entered (engine/ownPorts.ts).
   */
  nodePorts: z
    .record(
      NodeKeySchema,
      z.object({
        nicGroups: z.array(NicGroupSchema).min(1).max(MAX_NIC_GROUPS),
        portLayout: z
          .array(PortLinkSchema)
          .max(MAX_NIC_GROUPS * MAX_NICS_PER_GROUP)
          .optional(),
        /** The cables of these ports, as `cables` for the shared ones. */
        cables: z.record(PortRefSchema, CableSchema).optional(),
        /** Its sockets with 10 GbE; missing = as `jacks.servers`. */
        jack: SwitchPlugSchema.optional(),
        /**
         * Somebody said that this server differs: it is never put together with one that happens to
         * look the same. The number of the first of those that were said to be alike.
         */
        apart: z.int().min(1).max(MAX_NODES).optional(),
      }),
    )
    .optional(),
  /**
   * Zones and VNets generated when `stack` is 'sdn'. Added in v1.1 (defaults on load). Projects
   * without it were planned when the zone was called “guests”: a zone cannot be renamed.
   */
  sdn: SdnSchema.default(() => ({ ...structuredClone(DEFAULT_SDN), zoneId: 'guests' })),
  oob: OobSchema.default(() => ({ ...DEFAULT_OOB })),
  jumboFramesStorage: z.boolean(),
  /** The cable of each port of a server, where it is not the suggested one. */
  cables: z.record(PortRefSchema, CableSchema).optional(),
  router: RouterSchema.optional(),
  /** The colours of VLANs in the drawings of the switches, by number, where not the usual ones. */
  vlanColors: z
    .record(z.string().regex(/^(?:native|\d{1,4})$/), z.string().regex(/^#[0-9a-f]{6}$/))
    .optional(),
  /** Devices with an address that nothing else in the design knows, or says the address of. */
  devices: z.array(OwnDeviceSchema).max(MAX_OWN_DEVICES).optional(),
  /** Added in v1.23 (defaults on load). */
  naming: NamingSchema.default(() => structuredClone(DEFAULT_NAMING)),
  addressing: z.object({
    gateway: z.ipv4({ error: 'Enter an IPv4 address' }),
    dnsServer: z.ipv4({ error: 'Enter an IPv4 address' }),
    /** Where the servers get the time; missing = from those of Debian, on the internet. */
    timeServers: z
      .array(TimeServerSchema)
      .max(MAX_TIME_SERVERS, { error: 'At most 4 time servers' })
      .optional(),
    domain: dnsDomain,
    nodeNamePrefix: hostnamePrefix,
    /** Host part of the first node's addresses; node n gets firstHostId + n - 1. */
    firstHostId: z
      .number()
      .int()
      .min(1)
      .max(254 - MAX_NODES),
    /**
     * Addresses that do not count up like that, by node number and traffic. One outside the
     * subnet of its traffic is ignored. Added in v1.35, for imported clusters.
     */
    own: z.record(NodeKeySchema, z.partialRecord(TrafficRoleSchema, z.ipv4())).optional(),
    /**
     * Host parts that do not count up from `firstHostId`, by node number: after a server in the
     * middle has left, the others keep theirs (model/serverOrder.ts).
     */
    hostIds: z.record(NodeKeySchema, z.number().int().min(1).max(254)).optional(),
    // The second path to a SAN came later: in a plan from before, its network waits here.
    vlans: z.preprocess(
      (v) =>
        v && typeof v === 'object' && !('storage2' in v)
          ? { ...v, storage2: { id: 33, subnet: '10.10.33.0/24' } }
          : v,
      z.record(TrafficRoleSchema, VlanSchema),
    ),
    /**
     * Traffic without a network of its own, and whose network it uses (engine/networks.ts). What
     * `vlans` says of it waits until it gets its own again.
     */
    uses: z.partialRecord(TrafficRoleSchema, TrafficRoleSchema).optional(),
  }),
});

export const CEPH_MEDIA = ['nvme', 'ssd', 'hdd'] as const;
export const CephMediaSchema = z.enum(CEPH_MEDIA);
export type CephMedia = z.infer<typeof CephMediaSchema>;

export const SsdClassSchema = z.enum(['consumer', 'enterprise']);
export type SsdClass = z.infer<typeof SsdClassSchema>;

export const MAX_OSDS_PER_NODE = 60;

/** OSD disks of one node. */
export const OsdLayoutSchema = z.object({
  osdsPerNode: z.number().int().min(1).max(MAX_OSDS_PER_NODE),
  /** Size of one OSD disk in decimal TB, as printed on the drive. */
  osdSizeTb: z
    .number()
    .min(0.1, { error: 'At least 0.1 TB' })
    .max(300, { error: 'At most 300 TB' }),
  media: CephMediaSchema,
});
export type OsdLayout = z.infer<typeof OsdLayoutSchema>;

/** The disks one server gives a storage; behind a RAID controller, its volume as one disk. */
export const DiskSetSchema = z.object({
  disks: z.number().int().min(1).max(MAX_OSDS_PER_NODE),
  /** Size of one disk in decimal TB. */
  sizeTb: z
    .number()
    .min(0.1, { error: 'At least 0.1 TB' })
    .max(10_000, { error: 'At most 10,000 TB' }),
  media: CephMediaSchema,
});
export type DiskSet = z.infer<typeof DiskSetSchema>;
/**
 * Servers whose disks differ, keyed by node number. Entries for servers beyond the server count
 * are kept but ignored.
 */
const DiskNodesSchema = z.record(NodeKeySchema, DiskSetSchema);

export const CephReleaseSchema = z.enum(['squid', 'tentacle']);
export type CephRelease = z.infer<typeof CephReleaseSchema>;

/** Ceph OSD layout and pool settings, used by the capacity calculator. */
export const CephSchema = z.object({
  ...OsdLayoutSchema.shape,
  /**
   * Nodes whose disks differ from the default layout above, keyed by node number.
   * Entries for nodes beyond the node count are kept but ignored.
   */
  nodes: z.record(NodeKeySchema, OsdLayoutSchema).optional(),
  /** Replicated pool size (copies); min_size is always 2. */
  replicas: z.literal([2, 3]),
  /** Data the cluster must hold, in TB (guest disks incl. growth); 0 = not specified. */
  plannedDataTb: z.number().min(0).max(100_000),
  /**
   * Servers (1-based) with a monitor, where a cluster that was read differs from the plan: the
   * first three (cephCapacity.ts `cephMonitors`).
   */
  mons: z.array(z.number().int().min(1).max(MAX_NODES)).max(MAX_NODES).optional(),
  /** What the pool is called on a cluster that was read; missing = like its storage. */
  pool: z
    .string()
    .regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/)
    .optional(),
  /** The release a running cluster has; missing = the one a new cluster gets (`cephRelease`). */
  release: CephReleaseSchema.optional(),
});
export type CephConfig = z.infer<typeof CephSchema>;

export const DEFAULT_CEPH: CephConfig = {
  osdsPerNode: 4,
  osdSizeTb: 1.92,
  media: 'ssd',
  replicas: 3,
  plannedDataTb: 0,
};

/**
 * The main storage as ZFS on each server: a pool on disks of its own, or the VMs on the boot
 * disks. Added in v1.18.
 */
export const ZfsSchema = z.object({
  place: z.enum(['own', 'system']),
  disksPerNode: z.number().int().min(2).max(MAX_OSDS_PER_NODE),
  /** Size of one disk in decimal TB, as printed on the drive. */
  diskSizeTb: OsdLayoutSchema.shape.osdSizeTb,
  media: CephMediaSchema,
  layout: z.enum(['mirror', 'raidz1', 'raidz2']),
  /** `system` (the boot disks): size of one boot disk, in TB; 0 = not specified. */
  systemDiskTb: z.number().min(0).max(100),
  /**
   * Whether the guests are copied to another server (`pvesr`); missing = as planned. Only a
   * cluster that was read can say otherwise (extraStorage.ts `zfsReplication`).
   */
  replicated: z.boolean().optional(),
  /** Servers with other disks than the ones above (v2.2). */
  nodes: DiskNodesSchema.optional(),
});
export type ZfsConfig = z.infer<typeof ZfsSchema>;

/** Local disks without copies as the main storage (v1.32). */
export const LocalStorageSchema = z.object({
  type: z.enum(['lvm-thin', 'dir']),
  /** `system`: what the installer made on the boot disk (`local-lvm` or `local`). */
  place: z.enum(['own', 'system']),
  /** Usable space on one server, in TB; 0 = not specified. */
  sizeTb: z.number().min(0).max(10_000),
  /** `own`: what kind of disk it is; missing = not known (v2.2). */
  media: CephMediaSchema.optional(),
  /** Servers with another disk (v2.2). */
  nodes: DiskNodesSchema.optional(),
});
export type LocalStorage = z.infer<typeof LocalStorageSchema>;
export const DEFAULT_LOCAL: LocalStorage = { type: 'lvm-thin', place: 'system', sizeTb: 0 };
export const DEFAULT_ZFS: ZfsConfig = {
  place: 'own',
  disksPerNode: 4,
  diskSizeTb: 1.92,
  media: 'ssd',
  layout: 'mirror',
  systemDiskTb: 0,
};

/**
 * SAN protocols: SCSI over iSCSI, Fibre Channel or SAS, and NVMe over Fabrics over TCP,
 * RoCE (RDMA) or Fibre Channel. iSCSI, NVMe/TCP and NVMe/RoCE run on the Ethernet storage
 * network; the others on HBAs of their own.
 */
export const SAN_PROTOCOLS = ['iscsi', 'fc', 'sas', 'nvme-tcp', 'nvme-roce', 'nvme-fc'] as const;
export type SanProtocol = (typeof SAN_PROTOCOLS)[number];
/** Protocols on HBAs of their own, with the port speeds they offer. */
export const SAN_PORT_SPEEDS = {
  fc: ['16G', '32G', '64G'],
  sas: ['12G', '24G'],
  'nvme-fc': ['16G', '32G', '64G'],
} as const;
export type HbaProtocol = keyof typeof SAN_PORT_SPEEDS;
export const SanPortSpeedSchema = z.enum(['12G', '16G', '24G', '32G', '64G']);
export type SanPortSpeed = z.infer<typeof SanPortSpeedSchema>;

/** Array features that mirror a LUN synchronously between two arrays (metro / active-active). */
export const METRO_VENDORS = [
  'huawei-hypermetro',
  'ibm-hyperswap',
  'dell-powerstore-metro',
  'netapp-smas',
  'pure-activecluster',
  'other',
] as const;
export type MetroVendor = (typeof METRO_VENDORS)[number];

/**
 * A SAN of one array, or of two arrays mirrored synchronously and shown to the hosts as one
 * LUN or namespace with paths to both (v1.12 item 4). `multipathPaths` then counts the paths
 * to each array.
 */
export const SanMirrorSchema = z.object({
  mode: z.enum(['single', 'metro']),
  vendor: z.enum(METRO_VENDORS),
  /** An arbitration witness (quorum server, mediator) at a third site. */
  witness: z.boolean(),
});
export type SanMirror = z.infer<typeof SanMirrorSchema>;
export const DEFAULT_SAN_MIRROR: SanMirror = { mode: 'single', vendor: 'other', witness: true };

/** What a Proxmox storage holds (its `content` option). */
export const STORAGE_CONTENTS = [
  'images',
  'rootdir',
  'iso',
  'vztmpl',
  'backup',
  'snippets',
] as const;
export type StorageContent = (typeof STORAGE_CONTENTS)[number];

/**
 * Kinds of extra storage (v1.13 item 3): a NAS, a SAN (a second array, or the first next to
 * Ceph or ZFS), Ceph (only when the main storage is not Ceph: one Ceph cluster per Proxmox
 * cluster), or local disks on each server as a ZFS pool, LVM-thin or a directory (v1.32).
 */
export const EXTRA_KINDS = [
  'shared-file',
  'shared-block',
  'ceph',
  'local-zfs',
  'local-lvm',
  'local-dir',
] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];

/** A Proxmox storage ID, as Proxmox VE itself allows it. */
export const StorageIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]([A-Za-z0-9._-]{0,30}[A-Za-z0-9])?$/, {
    error: 'A letter, then letters, digits, dots, dashes or underscores',
  });

/** Node numbers (1-based). Those beyond the node count are ignored (see `storageNodes`). */
const StorageNodesSchema = z.array(z.number().int().min(1).max(MAX_NODES)).min(1).max(MAX_NODES);

/** The switches a NAS or Ethernet SAN is connected to: two, or one; null = the usual ones. */
export const StorageUplinkSchema = z.object({
  dual: z.boolean(),
  pick: UplinkSwitchSchema.nullable(),
});
export type StorageUplink = z.infer<typeof StorageUplinkSchema>;

/** What is in a SAN or NAS, `12 × 8 TB, RAID 6`: noted for people, nothing is worked out from it. */
export const ArrayDisksSchema = z
  .string()
  .trim()
  .max(80, { error: 'At most 80 characters' })
  .regex(/^[^|\r\n]*$/, { error: 'Without |' });

export const ExtraStorageSchema = z.object({
  /** Storage ID in Proxmox (`pvesm`), e.g. `nas-iso`. */
  id: StorageIdSchema,
  kind: z.enum(EXTRA_KINDS),
  /** For a NAS. */
  fileProtocol: z.enum(['nfs', 'smb']),
  /** For a SAN: its own protocol, port speed and paths, as the main SAN has. */
  blockProtocol: z.enum(SAN_PROTOCOLS),
  sanPortSpeed: SanPortSpeedSchema,
  multipathPaths: z.number().int().min(1).max(8),
  content: z.array(z.enum(STORAGE_CONTENTS)).min(1),
  /** The room it stands in (v1.14); a local storage is in its servers. */
  room: ServerRoomSchema.default('a'),
  /** Addresses on the storage network. Added in v1.15. */
  addresses: StorageAddressesSchema,
  /** Servers a local storage exists on (v1.36); absent = all of them. */
  nodes: StorageNodesSchema.optional(),
  // What the main storage always had, for every storage (v2.2). Missing = not given.
  /** On the servers' disks: `system` = the pool or volume of the installer, on the boot disks. */
  place: z.enum(['own', 'system']).optional(),
  layout: ZfsSchema.shape.layout.optional(),
  disks: DiskSetSchema.optional(),
  /** Servers with other disks. */
  diskNodes: DiskNodesSchema.optional(),
  /** Usable size in TB of a SAN or NAS; on the boot disks, of one server. */
  sizeTb: z.number().min(0).max(100_000).optional(),
  /** The disks in a SAN or NAS, as somebody noted them. */
  arrayDisks: ArrayDisksSchema.optional(),
  /** Data it has to hold, in TB (Ceph: `ceph.plannedDataTb`). */
  dataTb: z.number().min(0).max(100_000).optional(),
  /** Missing = as `sharedDualUplink` and `sharedUplink` say. */
  uplink: StorageUplinkSchema.optional(),
  /** Missing = as `dataSsd` says. */
  ssd: SsdClassSchema.optional(),
  /** ZFS that was the storage of new VMs: whether its guests were copied to another server. */
  replicated: z.boolean().optional(),
});
export type ExtraStorage = z.infer<typeof ExtraStorageSchema>;
export const MAX_EXTRA_STORAGES = 6;

export const StorageSchema = z.object({
  primary: PrimaryStorageSchema,
  /**
   * What the main storage is called on a running cluster (v1.29). It counts only for the kind
   * it was read for, so another main storage gets the plan's own name.
   */
  mainName: z.object({ primary: PrimaryStorageSchema, id: StorageIdSchema }).optional(),
  /** Servers the main storage exists on when it is local or ZFS (v1.36); absent = all. */
  mainNodes: StorageNodesSchema.optional(),
  /** What the main storage holds (v2.2); missing = disks of VMs and containers. */
  mainContent: z.array(z.enum(STORAGE_CONTENTS)).min(1).optional(),
  sharedBlockProtocol: z.enum(SAN_PROTOCOLS),
  /**
   * Speed of one HBA port for Fibre Channel or SAS. Ignored for iSCSI; a speed the protocol
   * does not offer falls back to its default (see `sanPortSpeed`). Default for older projects.
   */
  sanPortSpeed: SanPortSpeedSchema.default('32G'),
  /** One array or a mirrored pair. Default for older projects: one array. */
  sanMirror: SanMirrorSchema.default(() => ({ ...DEFAULT_SAN_MIRROR })),
  /** Number of independent paths to the SAN (multipath). */
  multipathPaths: z.number().int().min(1).max(8),
  sharedFileProtocol: z.enum(['nfs', 'smb']),
  /** The NAS of the main storage has two controllers, one of which takes over; missing = one, or not said. */
  nasControllers: z.literal(2).optional(),
  /** `hw-raid`: a preconfigured hardware RAID 1 boot device (boot kit such as Dell BOSS). */
  bootDisk: z.enum(['single', 'zfs-mirror', 'hw-raid']),
  /**
   * Size of one boot disk in GB, as printed on it; 0 = not decided. With the VMs on ZFS on these
   * disks, `zfs.systemDiskTb` counts instead.
   */
  bootDiskGb: z.number().int().min(0).max(100_000).default(480),
  /**
   * Class of the SSDs for the guests and of the boot disks (v1.38). `enterprise` = with
   * power-loss protection. Missing = not known.
   */
  dataSsd: SsdClassSchema.optional(),
  bootSsd: SsdClassSchema.optional(),
  /** Each path to an Ethernet SAN over a network, a port and a switch of its own. */
  twoNetworks: z.literal(true).optional(),
  dedicatedStorageNetwork: z.boolean(),
  /**
   * Every NAS and Ethernet SAN (iSCSI, NVMe/TCP) has ports on both switches, so a switch
   * failure does not cut it off. Only with redundant switches, and the default there
   * (`storage.shared-single-uplink` warns without it). Added in v1.13.
   */
  sharedDualUplink: z.boolean().default(true),
  /** The one switch with a single uplink; null = the switch in its room. Added in v1.14. */
  sharedUplink: UplinkSwitchSchema.nullable().default(null),
  /** Addresses of the main NAS or SAN on the storage network. Added in v1.15. */
  sharedAddresses: StorageAddressesSchema,
  /** `full-mesh` = storage network cabled directly node-to-node, without a switch. */
  storageTopology: z.enum(['switched', 'full-mesh']),
  meshMode: MeshModeSchema,
  /** Added in v1.1; older projects get the defaults on load. */
  ceph: CephSchema.default(() => structuredClone(DEFAULT_CEPH)),
  /**
   * Added in v1.18. Older projects were planned on the installer's own pool (`local-zfs`), so
   * they load as that, without disks nobody entered.
   */
  zfs: ZfsSchema.default(() => ({ ...DEFAULT_ZFS, place: 'system' as const })),
  local: LocalStorageSchema.default(() => ({ ...DEFAULT_LOCAL })),
  /** Usable capacity of the main SAN or NAS, as its vendor states it, in TB; 0 = not given. */
  sharedCapacityTb: z.number().min(0).max(100_000).default(0),
  /** The disks in the main SAN or NAS, as somebody noted them. */
  arrayDisks: ArrayDisksSchema.optional(),
  /** Data the guests hold, in TB, on a main storage other than Ceph; 0 = not specified. */
  plannedDataTb: z.number().min(0).max(100_000).default(0),
  /** Storages next to the main one (v1.13 item 3). Older projects have none. */
  extra: z.array(ExtraStorageSchema).max(MAX_EXTRA_STORAGES).default([]),
});

/** How many backups PBS keeps (prune options); 0 = that level is not used. */
export const RetentionSchema = z.object({
  last: z.number().int().min(0).max(999),
  daily: z.number().int().min(0).max(999),
  weekly: z.number().int().min(0).max(999),
  monthly: z.number().int().min(0).max(999),
  yearly: z.number().int().min(0).max(999),
});
export type Retention = z.infer<typeof RetentionSchema>;
/** Two weeks of dailies, a month of weeklies, half a year of monthlies, one yearly. */
export const DEFAULT_RETENTION: Retention = {
  last: 0,
  daily: 14,
  weekly: 4,
  monthly: 6,
  yearly: 1,
};

/** A Proxmox calendar event such as `21:00`, `mon..fri 22:30` or `*-*-* 02:00`. */
export const CalendarEventSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9:*,./\- ]{1,64}$/, { error: 'A schedule like 21:00 or mon..fri 22:30' });

export const SubscriptionTierSchema = z.enum(['community', 'basic', 'standard', 'premium']);
export type SubscriptionTier = z.infer<typeof SubscriptionTierSchema>;

export const MAX_BACKUP_JOBS = 64;
/** One backup job of a running cluster. Added in v1.35. */
export const BackupJobSchema = z.object({
  /** Its ID in Proxmox VE, as read or as StrataProx makes it (v2.2); missing = not known. */
  id: z
    .string()
    .regex(/^[A-Za-z][\w-]{1,63}$/)
    .optional(),
  schedule: CalendarEventSchema,
  /** Storage ID; empty = the node's default. */
  storage: z.string().regex(/^[\w.-]{0,64}$/),
  /** Every guest (then `guests` are the exceptions), or only `guests` or those in `pool`. */
  all: z.boolean(),
  guests: z.array(z.number().int().min(100).max(999_999_999)).max(1000),
  pool: z.string().regex(/^[\w./-]{0,128}$/),
  /** Only guests on this server; empty = on every server. */
  node: z.string().regex(/^[A-Za-z0-9-]{0,63}$/),
  /** null = the job says nothing: the storage or the backup server decides. All 0 = keep all. */
  retention: RetentionSchema.nullable(),
});
export type BackupJob = z.infer<typeof BackupJobSchema>;

/** When the backup server does its own work (v2.2). */
export const BackupTimesSchema = z.object({
  /** Old backups go. */
  prune: CalendarEventSchema,
  /** The space they held gets free. */
  gc: CalendarEventSchema,
  verify: CalendarEventSchema,
  /** The offsite copy fetches what is new. */
  sync: CalendarEventSchema,
});
export type BackupTimes = z.infer<typeof BackupTimesSchema>;

export const BackupSchema = z.object({
  /** When StrataProx put a guest into a job, by its ID: its first backup comes with the next run. */
  joined: z.record(z.string().regex(/^\d{1,9}$/), isoDate).optional(),
  solution: BackupSolutionSchema,
  /** What the `other` solution is called, such as Bacula; StrataProx does not set it up. */
  product: z.string().trim().max(60, { error: 'At most 60 characters' }).optional(),
  /** Its server stands in another building; missing = here, or nobody has said. */
  productAway: z.literal(true).optional(),
  pbsPlacement: z.enum(['dedicated', 'vm', 'remote']),
  /** Address of the Proxmox Backup Server. Added in v1.15. */
  pbsAddress: DeviceAddressSchema.default(''),
  /**
   * Name of the datastore on the backup server. Not set = `store1`, as StrataProx makes it; the
   * one of an imported cluster can be called otherwise.
   */
  datastore: z
    .string()
    .regex(/^[A-Za-z0-9_][A-Za-z0-9._-]{2,31}$/)
    .optional(),
  /**
   * The part of the datastore for this cluster (v2.2), `a/b` below another; missing = the whole of
   * it. Two clusters with one datastore need one each, as backups are told apart by the VM ID.
   */
  pbsNamespace: PbsNamespaceSchema.optional(),
  /** Its name among the storages of a cluster that was read (v2.2); missing = `pbs1`. */
  pbsStorage: StorageIdSchema.optional(),
  offsiteCopy: z.boolean(),
  /** The copy's own address and usable space (v2.2); missing = not given. */
  offsiteAddress: DeviceAddressSchema.optional(),
  offsiteDiskTb: z.number().min(0).max(100_000).optional(),
  /**
   * The backup server (a PBS of its own, or Veeam) has a second NIC on the other switch, so a
   * switch failure does not cut it off. Only with redundant switches, and the default there
   * (`backup.single-uplink` warns without it). Added in v1.13.
   */
  dualUplink: z.boolean().default(true),
  /** The one switch without a second NIC; null = the switch in its room. Added in v1.14. */
  uplink: UplinkSwitchSchema.nullable().default(null),
  /** The address of a Veeam server; missing = not decided. */
  veeamAddress: DeviceAddressSchema.optional(),
  /** When the backup job runs (Proxmox calendar event). Added in v1.7 (defaults on load). */
  schedule: CalendarEventSchema.default('21:00'),
  retention: RetentionSchema.default(() => ({ ...DEFAULT_RETENTION })),
  /**
   * The backup jobs of an imported cluster; with any, they replace the one job at `schedule`
   * for all guests. Added in v1.35.
   */
  jobs: z.array(BackupJobSchema).max(MAX_BACKUP_JOBS).optional(),
  /** Missing = DEFAULT_TIMES of model/backupTargets.ts. */
  times: BackupTimesSchema.optional(),
  /** Client-side encryption of the PBS backups, with the key kept outside the cluster. */
  encrypt: z.boolean().default(true),
  /** Data to back up, in TB; 0 = take Ceph's planned data, or not specified. */
  dataTb: z.number().min(0).max(100_000).default(0),
  /** Share of the data that changes per day, in percent. */
  changeRatePct: z.number().min(0.1).max(50).default(2),
  /** Usable space of the PBS datastore, in TB; 0 = not specified. */
  pbsDiskTb: z.number().min(0).max(100_000).default(0),
  /** The Proxmox VE (and Ceph) package repository; `enterprise` needs a subscription. */
  repository: z.enum(['enterprise', 'no-subscription']),
  /** Level of the Proxmox VE subscription, with the enterprise repository. Added in v1.14. */
  subscription: SubscriptionTierSchema.default('community'),
  /** Subscription of the Proxmox Backup Server, its own product. Added in v1.14. */
  pbsSubscription: z.union([SubscriptionTierSchema, z.literal('none')]).default('none'),
  features: z.object({
    gpuPassthrough: z.boolean(),
    /** The servers (1-based) with a card for it; missing = all of them. */
    gpuServers: z.array(z.number().int().min(1).max(MAX_NODES)).min(1).max(MAX_NODES).optional(),
    nestedVirt: z.boolean(),
    vlanAwareBridges: z.boolean(),
  }),
});

/** Keyboard layouts the Proxmox VE installer accepts in an answer file. */
export const INSTALL_KEYBOARDS = [
  'de',
  'de-ch',
  'dk',
  'en-gb',
  'en-us',
  'es',
  'fi',
  'fr',
  'fr-be',
  'fr-ca',
  'fr-ch',
  'hu',
  'is',
  'it',
  'jp',
  'lt',
  'mk',
  'nl',
  'no',
  'pl',
  'pt',
  'pt-br',
  'se',
  'si',
  'tr',
] as const;

/** Base installation (v1.4 item 3): whether it is done, and the installer's answers. */
export const InstallSchema = z.object({
  /** Proxmox VE is already installed on every server (existing servers only). */
  done: z.boolean(),
  /**
   * By hand from the original ISO, or a prepared ISO with an answer file per server (v1.22).
   * New projects take the original ISO; one saved before this field had the prepared one.
   */
  method: z.enum(['auto', 'manual']).default('auto'),
  /** The method was chosen, not just the one a new project starts with. */
  chosen: z.boolean().optional(),
  keyboard: z.enum(INSTALL_KEYBOARDS),
  country: z.string().regex(/^[a-z]{2}$/, { error: 'Two letters, e.g. ch' }),
  timezone: z
    .string()
    .regex(/^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/, { error: 'A time zone like Europe/Zurich' }),
  /** Mail address for root; '' = root@<domain>. */
  mailto: z.union([z.email({ error: 'Enter an email address' }), z.literal('')]),
});
export type InstallConfig = z.infer<typeof InstallSchema>;
export const DEFAULT_INSTALL: InstallConfig = {
  done: false,
  method: 'manual',
  keyboard: 'en-us',
  country: 'us',
  timezone: 'UTC',
  mailto: '',
};

/** How often a routine of the Operation page comes round. */
export const INTERVALS = [
  'day',
  'week',
  'twoWeeks',
  'month',
  'quarter',
  'halfYear',
  'year',
] as const;
export type Interval = (typeof INTERVALS)[number];

const WhoSchema = z.string().max(80);
/** What the user changed about a task that follows from the design. */
export const TaskAdjustmentSchema = z.object({
  off: z.boolean().optional(),
  every: z.enum(INTERVALS).optional(),
  /** Who is responsible. */
  who: WhoSchema.optional(),
  note: z.string().max(4000).optional(),
  /** A read of the servers must not complete it, even where it could. */
  byHand: z.boolean().optional(),
});
export type TaskAdjustment = z.infer<typeof TaskAdjustmentSchema>;
export const OwnTaskSchema = z.object({
  id: z.string().regex(/^own\.\d{1,6}$/),
  title: z.string().trim().min(1, { error: 'Name the task' }).max(120),
  text: z.string().max(4000).default(''),
  /** Shown to copy; StrataProx never runs them. */
  commands: z.string().max(8000).default(''),
  /** Null = once. */
  every: z.enum(INTERVALS).nullable(),
  /** The day it is due, for one that comes round again the first time. */
  start: z.iso.date().nullable().default(null),
  who: WhoSchema.default(''),
});
export type OwnTask = z.infer<typeof OwnTaskSchema>;
export const MAX_OWN_TASKS = 200;

/** Running the cluster (v1.7, the Operation page). */
export const OperationsSchema = z.object({
  /** How often updates are installed, one server at a time. */
  updateEvery: z.enum(['week', 'month', 'quarter']),
  /** How often a restore is tested. */
  restoreTestEvery: z.enum(['month', 'quarter', 'year']),
  /** Changed tasks, by the ID of their step. */
  adjusted: z.record(z.string().regex(/^operate\.[a-z-]{1,60}$/), TaskAdjustmentSchema).optional(),
  own: z.array(OwnTaskSchema).max(MAX_OWN_TASKS).optional(),
});
export type OperationsConfig = z.infer<typeof OperationsSchema>;
export const DEFAULT_OPERATIONS: OperationsConfig = {
  updateEvery: 'month',
  restoreTestEvery: 'quarter',
};

/** Proxmox VE user name, without the realm. */
export const UserNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, {
  error: 'User names: letters, digits, dots, dashes or underscores, e.g. alice',
});

/** For Let's Encrypt; the access to the DNS itself is never kept. */
export const AcmeSchema = z.object({
  email: z.union([z.email({ error: 'Enter an email address' }), z.literal('')]).optional(),
  dns: z
    .string()
    .regex(/^$|^[a-z0-9_]{2,40}$/, { error: 'The short name of the plugin, such as cf' })
    .optional(),
});

/** Goes into a comment of the firewall file, on one line. */
export const SourceNameSchema = z
  .string()
  .trim()
  .max(40, { error: 'At most 40 characters' })
  .regex(/^[^#\r\n]*$/, { error: 'Without #' });

/** Not pam: those are the accounts of the servers themselves. */
export const RealmSchema = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9._-]{1,31}$/, { error: 'A realm name like pve or corp' })
  .refine((r) => r !== 'pam', { error: 'Use pve or your LDAP/AD realm, not pam' });

/** Hardening (v1.7): who manages the servers, and from where. */
export const SecuritySchema = z.object({
  /** One named admin account per person; empty = only root is planned. */
  admins: z.array(UserNameSchema).max(32).default([]),
  /** Realm of the admin accounts: `pve` (built in) or an LDAP/AD realm set up in Proxmox VE. */
  realm: RealmSchema.default('pve'),
  /** By name, where somebody has fewer rights or another realm (v2.2, model/people.ts). */
  about: z
    .record(
      UserNameSchema,
      z.object({ role: z.enum(['vms', 'look']).optional(), realm: RealmSchema.optional() }),
    )
    .optional(),
  /** Networks or hosts allowed to reach the GUI and SSH; empty = the management subnet. */
  adminSources: z
    .array(
      z.union([z.cidrv4(), z.ipv4()], {
        error: 'Enter IPv4 addresses or subnets, e.g. 10.10.10.0/24, 192.0.2.7',
      }),
    )
    .max(32),
  /** What these are, `VPN`, by the address as it stands there (v2.2). */
  sourceNames: z.record(z.string().max(18), SourceNameSchema).optional(),
  /** SSH takes keys only; root stays allowed with a key, which the cluster needs itself. */
  sshKeysOnly: z.boolean().default(false),
  /** IPv4 of a log server that gets a copy of every server's log; empty = none. */
  syslogServer: DeviceAddressSchema.default(''),
  /** Certificate of the GUI: Proxmox's own, Let's Encrypt over DNS, or the company's CA. */
  certificate: z.enum(['self-signed', 'acme', 'custom']).default('self-signed'),
  /** For Let's Encrypt: who is told when something is wrong, and whose API writes the DNS record. */
  acme: AcmeSchema.optional(),
  /** New Ceph OSDs are encrypted; the keys are kept by the Ceph monitors. */
  osdEncryption: z.boolean().default(false),
});
export type SecurityConfig = z.infer<typeof SecuritySchema>;
export const DEFAULT_SECURITY: SecurityConfig = {
  admins: [],
  realm: 'pve',
  adminSources: [],
  sshKeysOnly: false,
  syslogServer: '',
  certificate: 'self-signed',
  osdEncryption: false,
};

/** A mail server: a name or an IPv4 address. */
export const MailServerSchema = z
  .string()
  .max(253)
  .regex(/^$|^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/, {
    error: 'A name or address without port, e.g. mail.example.com',
  });
/** Without a slash at the end: Proxmox adds `/message`. No login or query, as it goes into commands. */
export const GotifyUrlSchema = z
  .string()
  .max(200)
  .regex(
    /^$|^https?:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:\d{1,5})?(\/[A-Za-z0-9._~-]+)*$/,
    { error: 'An address with https://, e.g. https://gotify.example.com' },
  );

/** Who is told about failures, and how (v1.7 item 6). */
/** Failures: failed backups, a fenced server, a dying disk. Updates: packages that wait. */
export const ToldSchema = z.enum(['both', 'failures', 'updates']);
export type Told = z.infer<typeof ToldSchema>;
export const MAX_MORE_MAILS = 3;
/** Recipients of one mail. */
export const MAX_MAILTO = 10;

export const NotificationsSchema = z.object({
  /** `none` leaves only the default mail to root, sent by the server itself. */
  channel: z.enum(['smtp', 'gotify', 'webhook', 'none']),
  /** Further ways beside it, each once (engine/notifications.ts `channelsOf`). */
  more: z
    .array(z.enum(['smtp', 'gotify', 'webhook']))
    .max(2)
    .optional(),
  /** Mail recipients for `smtp`; empty = a placeholder. */
  mailto: z.union([z.email({ error: 'Enter an email address' }), z.literal('')]),
  /** The mail server for `smtp`; empty = the script asks. */
  smtpServer: MailServerSchema.default(''),
  /** The server for `gotify`. The address of a webhook often is a secret, so it is not kept here. */
  gotifyUrl: GotifyUrlSchema.default(''),
  /** Also tell about pending package updates. */
  updates: z.boolean(),
  // Since v2.2 (engine/notifications.ts, `targetsOf`):
  /** Further addresses of the mail. */
  mailtoMore: z
    .array(z.email({ error: 'Enter an email address' }))
    .max(MAX_MAILTO - 1)
    .optional(),
  /** Ways that hear about one of the two only; missing = as `updates` says. */
  told: z.partialRecord(z.enum(['smtp', 'gotify', 'webhook']), ToldSchema).optional(),
  /** Further mails over the same server, to other people. */
  mails: z
    .array(
      z.object({
        to: z.array(z.email({ error: 'Enter an email address' })).max(MAX_MAILTO),
        told: ToldSchema,
      }),
    )
    .max(MAX_MORE_MAILS)
    .optional(),
  /** How the mail server is spoken to; missing = STARTTLS over port 587. */
  smtpMode: z.enum(['starttls', 'tls', 'insecure']).optional(),
});
export type NotificationsConfig = z.infer<typeof NotificationsSchema>;
export const DEFAULT_NOTIFICATIONS: NotificationsConfig = {
  channel: 'smtp',
  mailto: '',
  smtpServer: '',
  gotifyUrl: '',
  updates: true,
};

/** VMs that come from another platform (v1.20). Their data is the storage's planned data. */
export const MigrationSchema = z.object({
  source: z.enum(['none', 'vmware', 'hyperv']).default('none'),
  /** How many VMs; 0 = not known yet. */
  vms: z.int().min(0).max(5000).default(0),
  /** Speed of the line between the old hosts and the new servers. */
  link: z.enum(['1G', '10G', '25G']).default('10G'),
  /** The VMs' disks are on vSAN, which the importer cannot read. */
  vsan: z.boolean().default(false),
  /** Windows among them: needs the VirtIO drivers. */
  windows: z.boolean().default(true),
  /** What the old platform costs a year, in the currency of the order list; 0 = not said. */
  oldPerYear: z.int().min(0).max(100_000_000).optional(),
  /** Size of the VMs on the list (`moves`), in GB; missing = no list yet. */
  gb: z.int().min(0).optional(),
  /** Hours of one evening on which VMs may stand still. */
  hours: z.int().min(1).max(72).optional(),
  /** Day of each evening, the first one first; '' = none yet. */
  days: z
    .array(z.union([z.literal(''), z.iso.date()]))
    .max(999)
    .optional(),
  /** The old host, the user of the share and the folder of the exports, for the commands. */
  host: DeviceAddressSchema.optional(),
  user: z
    .string()
    .regex(/^(?:[\w.-]{1,64}[\\@])?[\w.-]{1,64}(?:@[\w.-]{1,64})?$/)
    .or(z.literal(''))
    .optional(),
  folder: z
    .string()
    .max(200)
    .regex(/^[A-Za-z]:(?:\\[\w .-]+)+\\?$/)
    .or(z.literal(''))
    .optional(),
});
export type MigrationConfig = z.infer<typeof MigrationSchema>;

/** A VM that moves here from another platform (engine/moves.ts). */
/** The way of one VM, in its order. */
export const MOVE_STEPS = ['prepare', 'off', 'make', 'look', 'finish', 'virtio'] as const;
export type MoveStep = (typeof MOVE_STEPS)[number];

export const MoveSchema = z.object({
  id: z.string().regex(/^m\d{1,6}$/),
  name: z.string().trim().min(1).max(120),
  /** As the old platform says it, e.g. `Microsoft Windows Server 2019 (64-bit)`. */
  os: z.string().max(160).default(''),
  /** `uefi` is generation 2 of Hyper-V; '' = not known. */
  firmware: z.enum(['', 'bios', 'uefi']).default(''),
  cores: z.int().min(0).max(1024).default(0),
  memoryGb: z.number().min(0).max(65_536).default(0),
  /** In GB, one per disk. */
  disks: z.array(z.number().min(0).max(1_000_000)).max(64).default([]),
  /** ID of a network of the plan; '' = the first one. */
  network: z.string().max(64).default(''),
  /** What the network was called on the old platform. */
  oldNetwork: z.string().max(200).default(''),
  /** Its VLAN there; missing = not known, 0 = none. */
  oldVlan: z.int().min(0).max(4094).optional(),
  address: z.string().max(200).default(''),
  mac: z.string().max(17).default(''),
  /** Something is bound to the MAC address, such as a licence. */
  keepMac: z.boolean().default(false),
  ...{ tpm: z.boolean().default(false), usb: z.boolean().default(false) },
  /** A domain controller. */
  dc: z.boolean().default(false),
  snapshots: z.boolean().default(false),
  /** Evening it is planned for, from 1; 0 = none yet. */
  evening: z.int().min(0).max(999).default(0),
  dependsOn: z.string().max(200).default(''),
  /** Its number in Proxmox VE. */
  vmid: z.int().min(100).max(999_999_999).optional(),
  state: z.enum(['planned', 'moved', 'confirmed', 'back']).default('planned'),
  /** Day of the last change of the state, and who said that it works. */
  day: z.iso.date().optional(),
  who: z.string().trim().max(80).default(''),
  note: z.string().max(1000).default(''),
  /** Steps that were ticked; the state can say more. */
  done: z.array(z.enum(MOVE_STEPS)).max(MOVE_STEPS.length).optional(),
});
export type Move = z.infer<typeof MoveSchema>;
export const MAX_MOVES = 1000;

/**
 * What people call by one name, often several VMs: the ERP, mail (engine/services.ts). Its guests
 * stand in the order in which they start.
 */
export const MAX_SERVICES = 200;
const ServiceId = z.string().regex(/^s[0-9a-z]{1,20}$/);
const once = <T>(list: T[]): T[] => [...new Set(list)];
export const ServiceSchema = z.object({
  id: ServiceId,
  name: z.string().trim().min(1).max(80),
  guests: z.array(z.int().min(100).max(999_999_999)).max(500).transform(once),
  /** Services that have to run before this one can, such as the domain controllers. */
  needs: z
    .array(ServiceId)
    .max(MAX_SERVICES)
    .default(() => [])
    .transform(once),
  /** Who has to know when it stands still, and how to reach them. */
  contact: z.string().max(300).default(''),
  note: z.string().max(1000).default(''),
  /** Nobody misses it when it is off, such as a test system. */
  mayBeOff: z.literal(true).optional(),
  /** Hints about it that somebody did not want (engine/services.ts), by their key. */
  declined: z
    .array(z.string().regex(/^(?:needs:s[0-9a-z]{1,20}|add:\d{1,9}|order)$/))
    .max(500)
    .optional(),
});
export type Service = z.infer<typeof ServiceSchema>;
export const DEFAULT_MIGRATION: MigrationConfig = {
  source: 'none',
  vms: 0,
  link: '10G',
  vsan: false,
  windows: true,
};

/** Licences and activation of the Windows Server VMs (v1.21, model/windowsLicensing.ts). */
export const WindowsSchema = z.object({
  /** Windows Server VMs; 0 = none. */
  vms: z.int().min(0).max(5000).default(0),
  /** `oem`: bought with the server, also as ROK; `subscription`: also with Software Assurance. */
  channel: z.enum(['oem', 'volume', 'subscription']).default('volume'),
  edition: z.enum(['standard', 'datacenter']).default('standard'),
  /** What is counted; by VM only with `subscription`. */
  basis: z.enum(['cores', 'vms']).default('cores'),
  /** Most Windows VMs on one server at a time; 0 = all of them. */
  maxPerServer: z.int().min(0).max(5000).default(0),
  vcpusPerVm: z.int().min(1).max(256).default(4),
  /** How the VMs are activated; OEM licences use the key on their sticker. */
  activation: z.enum(['ad', 'kms', 'mak']).default('ad'),
  calType: z.enum(['user', 'device']).default('user'),
  cals: z.int().min(0).max(100_000).default(0),
  rdsCals: z.int().min(0).max(100_000).default(0),
});
export type WindowsConfig = z.infer<typeof WindowsSchema>;
export const DEFAULT_WINDOWS: WindowsConfig = {
  vms: 0,
  channel: 'volume',
  edition: 'standard',
  basis: 'cores',
  maxPerServer: 0,
  vcpusPerVm: 4,
  activation: 'ad',
  calType: 'user',
  cals: 0,
  rdsCals: 0,
};

/** Where a device stands: the rack of its room (from 0), and its lowest unit (from 1). */
export const RackPlaceSchema = z.object({
  rack: z.int().min(0).max(7),
  at: z.int().min(1).max(60),
});
export type RackPlace = z.infer<typeof RackPlaceSchema>;
export const MAX_ITEM_NAME = 40;
export const RackNameSchema = z
  .string()
  .trim()
  .max(MAX_ITEM_NAME, { error: 'At most 40 characters' });
export const MAX_RACKS = 8;
export const MAX_RACK_ITEMS = 60;
const RackListSchema = z
  .array(z.object({ units: z.int().min(4).max(60), name: RackNameSchema.default('') }))
  .min(1)
  .max(MAX_RACKS);
/** Something in a rack that the design does not know, e.g. a patch panel. */
export const RackItemSchema = z.object({
  id: z.string().regex(/^rack\.\d+$/),
  /** '' = none was given (engine/rackPlan.ts, `rackItemName`). */
  name: RackNameSchema,
  room: ServerRoomSchema,
  units: z.int().min(1).max(60),
  feeds: z.int().min(0).max(2),
  /** Room that is taken by something of others: nothing but its height counts. */
  placeholder: z.literal(true).optional(),
});
export type RackItem = z.infer<typeof RackItemSchema>;
/** The racks (engine/rackPlan.ts); a missing `racks` = not asked yet. */
export const RacksSchema = z.object({
  /** No rack, one that is there, or one to buy. */
  use: z.enum(['none', 'existing', 'new']),
  rooms: z.object({ a: RackListSchema.optional(), b: RackListSchema.optional() }).optional(),
  /** Height and power supplies by device, where they are not as suggested. */
  units: z.record(z.string().max(80), z.int().min(1).max(20)).optional(),
  feeds: z.record(z.string().max(80), z.int().min(0).max(2)).optional(),
  /** Missing = StrataProx arranges the devices. */
  place: z.record(z.string().max(80), RackPlaceSchema).optional(),
  /**
   * Where StrataProx had put them, once something came that would push them elsewhere: whoever has
   * mounted a server must not find it in another place on the next printout.
   */
  kept: z.record(z.string().max(80), RackPlaceSchema).optional(),
  own: z
    .array(
      RackItemSchema.transform((o) => ({
        ...o,
        name: (o.placeholder ? noTaken : noPatchPanel)(o.name),
      })),
    )
    .max(MAX_RACK_ITEMS)
    .optional(),
});
export type RacksConfig = z.infer<typeof RacksSchema>;

export const MAX_SWITCH_ITEMS = 200;
/** Something in a port that the design does not know, e.g. an access point. */
export const SwitchItemSchema = z.object({
  id: z.string().regex(/^port\.\d+$/),
  on: SwitchIdSchema,
  /** '' = none was given. */
  name: RackNameSchema,
  /** The device of the project it is, by its key (engine/switchItems.ts); then that says the name. */
  device: z.string().max(80).optional(),
  /** `device` is another switch: the entry at the other end of the cable. */
  far: z
    .string()
    .regex(/^port\.\d+$/)
    .optional(),
  note: z.string().trim().max(120, { error: 'At most 120 characters' }).default(''),
  /** A cable between two switches that followed from an answer: StrataProx finds its ports anew. */
  planned: z.literal(true).optional(),
});
export type SwitchItem = z.infer<typeof SwitchItemSchema>;
/** What is plugged in where (engine/switchFaces.ts); missing = no switch is drawn. */
export const SwitchFacesSchema = z.object({
  faces: z.partialRecord(
    SwitchIdSchema,
    z.object({
      groups: z.array(SwitchPortGroupSchema).min(1).max(MAX_SWITCH_GROUPS),
      /** Ports with another speed than their group, by their number over all groups. */
      speeds: z.record(z.string().regex(/^\d{1,4}$/), NicSpeedSchema).optional(),
      /** Ports with another connector than is usual for their speed (engine/plugs.ts), by number. */
      plugs: z.record(z.string().regex(/^\d{1,4}$/), SwitchPlugSchema).optional(),
      /** All ports beside each other; missing = in pairs, one above the other. */
      oneRow: z.literal(true).optional(),
      /** Of two rows, the first port is at the bottom left; missing = at the top left. */
      fromBelow: z.literal(true).optional(),
      /** The port of each cable, counted from 1 over all groups; missing = StrataProx arranges them. */
      place: z.record(z.string().max(100), z.int().min(1).max(1024)).optional(),
      /**
       * Of these, the cables somebody put there; the others only kept the port they were drawn in, and
       * find a better one when the servers are cabled another way. Missing = all of them.
       */
      moved: z.array(z.string().max(100)).max(1024).optional(),
    }),
  ),
  own: z.array(SwitchItemSchema).max(MAX_SWITCH_ITEMS).optional(),
});
export type SwitchFacesConfig = z.infer<typeof SwitchFacesSchema>;

/** Power supply and UPS (v1.20). */
/** One UPS, as far as somebody said something about it. */
export const UpsUnitSchema = z.object({
  /** Size in VA; missing = StrataProx reckons it. */
  va: z.int().min(1).max(1_000_000).optional(),
  /** Minutes at full load; missing = `power.runtimeMin`. */
  runtimeMin: z.int().min(1).max(480).optional(),
  /** Of its network card. */
  address: DeviceAddressSchema.optional(),
  /** Its power outlets on battery; missing = not known. */
  outlets: z.int().min(1).max(200).optional(),
});
export type UpsUnit = z.infer<typeof UpsUnitSchema>;

/** What is different about the UPSs of one room (v2.2). Missing = as for every room. */
export const RoomUpsSchema = z
  .object({
    ups: z.enum(['none', 'one', 'two']).optional(),
    units: z.array(UpsUnitSchema).max(2).optional(),
    // For a short time both of a room had one size and one runtime.
    va: UpsUnitSchema.shape.va,
    runtimeMin: UpsUnitSchema.shape.runtimeMin,
    addresses: z.array(DeviceAddressSchema).max(2).optional(),
  })
  .transform(({ ups, units, va, runtimeMin, addresses }) => {
    const old = va !== undefined || runtimeMin !== undefined || addresses !== undefined;
    const both = Array.from({ length: ups === 'one' ? 1 : 2 }, (_, i): UpsUnit => ({
      ...(va === undefined ? {} : { va }),
      ...(runtimeMin === undefined ? {} : { runtimeMin }),
      ...(addresses?.[i] ? { address: addresses[i] } : {}),
    }));
    const all = units ?? (old ? both : undefined);
    return { ...(ups ? { ups } : {}), ...(all ? { units: all } : {}) };
  });
export type RoomUps = z.infer<typeof RoomUpsSchema>;

export const PowerSchema = z.object({
  /** UPSs per room: one behind one of the two power supplies, or one behind each. */
  ups: z.enum(['none', 'one', 'two']).default('none'),
  /** How the servers hear from the UPS: its network card, or USB to one server. */
  connection: z.enum(['network', 'usb']).default('network'),
  /** Watts one server draws under load; 0 = not known. */
  serverWatts: z.int().min(0).max(20_000).default(0),
  /** Watts of switches, storage and the rest, per room. */
  otherWatts: z.int().min(0).max(100_000).default(0),
  /** Minutes the battery lasts at full load. */
  runtimeMin: z.int().min(1).max(480).default(15),
  /** By room, where it is different (model/ups.ts). */
  rooms: z.object({ a: RoomUpsSchema.optional(), b: RoomUpsSchema.optional() }).optional(),
  /** Watts of single devices by their key, as in the racks; the rest is in the two above. */
  watts: z.record(z.string().max(80), z.int().min(1).max(100_000)).optional(),
});
export type PowerConfig = z.infer<typeof PowerSchema>;
export const DEFAULT_POWER: PowerConfig = {
  ups: 'none',
  connection: 'network',
  serverWatts: 0,
  otherWatts: 0,
  runtimeMin: 15,
};

/** It goes into a command between quotes. */
export const InfluxNameSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/, { error: 'Letters, digits, spaces, dots, dashes' });

/** A system that records and watches the servers' figures (v1.20). */
export const MonitoringSchema = z.object({
  /** `influxdb`/`graphite`: Proxmox VE sends its figures; `agent`: the system asks the API. */
  system: z.enum(['none', 'influxdb', 'graphite', 'agent']).default('none'),
  server: DeviceAddressSchema.default(''),
  /** Missing = 8086 for InfluxDB, 2003 for Graphite (v2.2). */
  port: z.int().min(1).max(65_535).optional(),
  /** For InfluxDB; missing = `proxmox`. */
  organization: InfluxNameSchema.optional(),
  bucket: InfluxNameSchema.optional(),
});
export type MonitoringConfig = z.infer<typeof MonitoringSchema>;
export const DEFAULT_MONITORING: MonitoringConfig = { system: 'none', server: '' };

/**
 * The Proxmox Datacenter Manager: one view of several clusters. A machine of its own here, a VM of
 * this cluster, or one that stands somewhere else, such as with another cluster of the customer.
 */
export const ManagerSchema = z.object({
  place: z.enum(['own', 'vm', 'elsewhere']),
  address: DeviceAddressSchema.default(''),
  /** Of a machine of its own; missing = A. */
  room: ServerRoomSchema.optional(),
});
export type ManagerConfig = z.infer<typeof ManagerSchema>;

/** How much a document of the Documentation page tells, from customer to administrator. */
/** `emergency` is no level of detail, but a sheet of its own to print. */
export const REPORT_LEVELS = ['page', 'overview', 'design', 'full', 'emergency'] as const;
export type ReportLevel = (typeof REPORT_LEVELS)[number];

/**
 * Chapters of the documents, in document order: from the hardware up, like the design; `files`
 * adds file contents to the steps.
 */
export const REPORT_CHAPTERS = [
  'summary',
  'diagram',
  'failures',
  'facts',
  'inventory',
  'racks',
  'capacity',
  'switchPorts',
  'network',
  'addresses',
  'guests',
  'services',
  'migration',
  'windows',
  'backup',
  'security',
  'review',
  'risks',
  'parts',
  'costs',
  'qdevice',
  'setup',
  'operate',
  'history',
  'taskLog',
  'handover',
  'files',
  'emFirst',
  'emContacts',
  'emServices',
  'emAddresses',
  'emCases',
  'emOff',
  'emOn',
  'pageWhat',
  'pageBrings',
  'pageMove',
  'pageCost',
  'pageNext',
] as const;
export type ReportChapter = (typeof REPORT_CHAPTERS)[number];

/** Standards and laws the security concept can point to (securityConcept.ts). */
export const SECURITY_FRAMEWORKS = ['iso27001', 'grundschutz', 'nis2', 'dsv'] as const;
export type SecurityFramework = (typeof SECURITY_FRAMEWORKS)[number];

/** What the Documentation page was set to; only the documents use it, never the plan. */
/** Who is asked for on the emergency sheet; others are entered with what they do. */
export const HELPERS = ['responsible', 'deputy', 'partner', 'maker'] as const;
export type Helper = (typeof HELPERS)[number];
export const HELP_PLACES = ['passwords', 'backupKey', 'spare', 'strataprox'] as const;
export type HelpPlace = (typeof HELP_PLACES)[number];
export const MAX_OTHER_HELP = 6;
const helpText = (max: number) =>
  z
    .string()
    .max(max)
    .overwrite((s) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' '));
const HelperSchema = z.object({ name: helpText(120).default(''), phone: helpText(60).default('') });
/** Whom to call and where things are, for the emergency sheet; missing = to write on the paper. */
export const HelpSchema = z.object({
  people: z.partialRecord(z.enum(HELPERS), HelperSchema).default({}),
  others: z.array(HelperSchema.extend({ role: helpText(80).default('') })).max(MAX_OTHER_HELP).default([]), // prettier-ignore
  /** Where they are kept, never what they are. */
  places: z.partialRecord(z.enum(HELP_PLACES), helpText(200)).default({}),
});
export type Help = z.infer<typeof HelpSchema>;

export const ReportSchema = z.object({
  level: z.enum(REPORT_LEVELS).default('overview'),
  /** Language of the documents; null = the app's. */
  language: z.enum(['en', 'de']).nullable().default(null),
  customer: z.string().max(120, { error: 'At most 120 characters' }).default(''),
  company: z.string().max(120, { error: 'At most 120 characters' }).default(''),
  intro: z.string().max(4000).default(''),
  /** Reference column of the chapter `security`; null = none. */
  framework: z.enum(SECURITY_FRAMEWORKS).nullable().default(null),
  /** Chapters switched on or off by hand, per level; missing = that level's default. */
  chapters: z
    .partialRecord(z.enum(REPORT_LEVELS), z.partialRecord(z.enum(REPORT_CHAPTERS), z.boolean()))
    .default({}),
  help: HelpSchema.optional(),
});
export type ReportConfig = z.infer<typeof ReportSchema>;
export const DEFAULT_REPORT: ReportConfig = {
  level: 'overview',
  language: null,
  customer: '',
  company: '',
  intro: '',
  framework: null,
  chapters: {},
};

export const ProjectConfigSchema = z
  .object({
    meta: MetaSchema,
    cluster: ClusterSchema,
    network: NetworkSchema,
    storage: StorageSchema,
    backup: BackupSchema,
    /** Added in v1.4 (defaults on load). */
    install: InstallSchema.default(() => ({ ...DEFAULT_INSTALL })),
    /** Added in v1.7 (defaults on load). */
    operations: OperationsSchema.default(() => ({ ...DEFAULT_OPERATIONS })),
    /** Added in v1.7 (defaults on load). */
    security: SecuritySchema.default(() => ({ ...DEFAULT_SECURITY })),
    /** Added in v1.7 (defaults on load). */
    notifications: NotificationsSchema.default(() => ({ ...DEFAULT_NOTIFICATIONS })),
    /** Added in v1.14 (defaults on load; `upgradeSites` carries over the v1.12 sites). */
    rooms: RoomsSchema.default(() => structuredClone(DEFAULT_ROOMS)),
    /** Added in v1.16 (defaults on load). */
    report: ReportSchema.default(() => structuredClone(DEFAULT_REPORT)),
    /** Added in v1.20 (defaults on load). */
    migration: MigrationSchema.default(() => ({ ...DEFAULT_MIGRATION })),
    /** Added in v1.21 (defaults on load). */
    windows: WindowsSchema.default(() => ({ ...DEFAULT_WINDOWS })),
    /** Added in v1.20 (defaults on load). */
    power: PowerSchema.default(() => ({ ...DEFAULT_POWER })),
    /** Added in v1.20 (defaults on load). */
    monitoring: MonitoringSchema.default(() => ({ ...DEFAULT_MONITORING })),
    /** The Proxmox Datacenter Manager; missing = none. */
    manager: ManagerSchema.optional(),
    /** Models, own lines and what is already there; missing = nothing said. */
    order: OrderSchema.optional(),
    racks: RacksSchema.optional(),
    switchFaces: SwitchFacesSchema.optional(),
  })
  .superRefine((c, ctx) => {
    // These have an operating system: their name goes into commands.
    for (const key of ['pbs', 'veeam', 'qdevice', 'pdm']) {
      const name = c.network.naming.devices?.[key];
      if (name !== undefined && !HostLabelSchema.safeParse(name).success)
        ctx.addIssue({
          code: 'custom',
          path: ['network', 'naming', 'devices', key],
          message: 'Lowercase letters, digits and dashes; no dash at the start or end',
        });
    }
    // Structural consistency only. Risky-but-possible designs are the rule engine's job
    // (and may be accepted by the user), so they are never rejected here.
    if (c.cluster.deployment === 'standalone' && c.cluster.nodeCount !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['cluster', 'nodeCount'],
        message: 'A standalone deployment has exactly one node',
      });
    }
    if (c.cluster.deployment === 'cluster' && c.cluster.nodeCount < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['cluster', 'nodeCount'],
        message: 'A cluster needs at least two nodes',
      });
    }
  });
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

// ---------------------------------------------------------------------------
// Data stored alongside the config
// ---------------------------------------------------------------------------

export const RiskAcceptanceSchema = z.object({
  reason: z.string().trim().min(3, { error: 'Give a short justification' }).max(1000),
  acceptedAt: isoDate,
  /** Who decided it, and the day to look at it again; without one it stays until taken back. */
  by: z.string().trim().max(80).optional(),
  review: z.iso.date().optional(),
  /** Fingerprint of the inputs that triggered the finding; a mismatch voids the acceptance. */
  fingerprint: z.string().min(1),
});
export type RiskAcceptance = z.infer<typeof RiskAcceptanceSchema>;

/**
 * A change to a running cluster (PLAN.md v1.8 item 4). While it is open the project is the
 * target, edited in the wizard; `before` is the project as it was when the change started,
 * i.e. the cluster as it runs. Ticks of the change plan live in `checklistState` under keys
 * starting with `change.`.
 */
/** What failed and is replaced (v1.8 item 8): one OSD, a boot disk, a disk of a pool or a server. */
export const RepairSchema = z.object({
  kind: z.enum(['osd', 'boot-disk', 'pool-disk', 'server']),
  node: z.int().min(1).max(64),
  /** The ZFS pool beside the system whose disk it is. */
  pool: z.string().max(64).optional(),
});
export type Repair = z.infer<typeof RepairSchema>;

/**
 * What was known of a server when it died (engine/deadServer.ts). Later reads know less and less of
 * it: its guests count as off, then its folder is gone, then a new server has its name.
 */
export const KnownDeadSchema = z.object({
  /** When that was read; '' = never. */
  readAt: z.string().max(40),
  /** Its last read by itself: its disks and pools. */
  own: ServerFactsSchema.optional(),
  /** Its guests, running or not as long as it lived; null = no read lists them. */
  guests: z.array(LiveGuestSchema).max(10_000).nullable(),
  /** No read is from before the failure: whether one that is off now ran, nobody knows. */
  unsure: z.literal(true).optional(),
  templates: z.array(TemplateSchema).max(1000),
  /** Its Ceph disks by ID; null = not read. */
  osds: z.array(z.int().min(0)).max(4096).nullable(),
  /** Whether a monitor of Ceph ran on it; null = not known. */
  mon: z.boolean().nullable(),
  /** Those of them without any backup, by ID. */
  unsaved: z.array(z.int().min(0)).max(10_000),
  /** Those with an older backup whose last run failed; missing = taken down before that was kept. */
  missed: z.array(z.int().min(0)).max(10_000).optional(),
});
export type KnownDead = z.infer<typeof KnownDeadSchema>;

const PlainChangeSchema = z.object({
  name: z.string().trim().min(1, { error: 'Name the change' }).max(80),
  /** Nobody has typed the name: it is made from the edits, and follows them (lib/editFacts.ts). */
  named: z.literal('edits').optional(),
  startedAt: isoDate,
  /** Who began it; missing = without a login. */
  by: z.string().max(80).optional(),
  before: ProjectConfigSchema,
  /** The guests as they were then; missing in changes begun before v2.1. */
  guests: GuestsSchema.optional(),
  /** The server that leaves next: this change brings the one that takes its place. */
  then: z.object({ remove: z.int().min(1).max(MAX_NODES) }).optional(),
  repair: RepairSchema.optional(),
  known: KnownDeadSchema.optional(),
  /**
   * Serial numbers of the disks in that server when the repair of one began: only a new one among
   * them proves that it was replaced. Missing = not read, or begun before this was kept.
   */
  had: z.array(z.string().max(128)).max(512).optional(),
  /** What each of them carried (engine/diskRoles.ts): a wrong one that was pulled is noticed. */
  disksWere: z
    .array(
      z.object({
        name: z.string().max(64),
        serial: z.string().max(128),
        label: z.string().max(400),
        what: z.enum(['system', 'ceph', 'pool', 'data', 'unclear', 'free']),
        of: z.string().max(255),
        ill: z.literal(true).optional(),
      }),
    )
    .max(512)
    .optional(),
  /** The numbers of the Ceph disks of that server then: a disk of another Ceph is none of them. */
  osdsWere: z.array(z.int().min(0)).max(10_000).optional(),
  /** Its steps that a read has shown as done; the others count because somebody ticked them. */
  seen: z.array(z.string().max(200)).max(500).optional(),
  /**
   * The number a leaving server had: it was moved to the end of the servers, here and in the
   * target. Cancelling puts it back in its place.
   */
  moved: z.int().min(1).max(MAX_NODES).optional(),
  /** Day of the last step or edit, for the reminder; missing = none since it was started. */
  touched: z.iso.date().optional(),
  /** It waits for something, such as a delivery: no reminder until that day. */
  waitUntil: z.iso.date().optional(),
  waitFor: z.string().trim().max(200).optional(),
  /** What was ordered for it (lib/ordered.ts). */
  sent: SentSchema.optional(),
  /** Between which two reads the server failed that it replaces. */
  failed: z.object({ from: isoDate, until: isoDate }).optional(),
  /** It was ordered for another change, which was cancelled: the order went over to this one. */
  sentFor: z.string().max(80).optional(),
  /** Minutes until the network safety net puts the old file back (v1.9; default 5). */
  safetyMinutes: z.int().min(1).max(60).optional(),
  /** It was prepared before: cancelled, it is prepared again. */
  prepared: z
    .object({ id: z.string().regex(/^[\w-]{1,64}$/), at: isoDate, by: z.string().max(120) })
    .optional(),
});
const waiting = <T extends z.ZodType>(change: T) =>
  z.object({
    change,
    config: ProjectConfigSchema,
    guests: GuestsSchema,
    ticks: z.record(z.string(), z.boolean()),
  });
export const ChangeSchema = PlainChangeSchema.extend({
  /**
   * Something failed while a change was open: that one waits, with its target, its guests and its
   * ticks, until the repair is finished or cancelled (lib/pausedChange.ts). A repair can wait like
   * that as well, with the change behind it, when something else fails meanwhile.
   */
  paused: waiting(
    PlainChangeSchema.extend({ paused: waiting(PlainChangeSchema).optional() }),
  ).optional(),
});
export type Change = z.infer<typeof ChangeSchema>;
export type PausedChange = NonNullable<Change['paused']>;

/** A change that is thought through while another one runs (lib/prepared.ts). */
export const PreparedSchema = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  name: ChangeSchema.shape.name,
  at: isoDate,
  /** Who prepared it; '' = not known. */
  by: z.string().max(120).default(''),
  /** The design it began with, and the one it wants. */
  base: ProjectConfigSchema,
  config: ProjectConfigSchema,
});
export type Prepared = z.infer<typeof PreparedSchema>;
export const MAX_PREPARED = 20;

/** A task that was done: when, by whom and what came of it. */
export const TaskLogSchema = z.object({
  task: z.string().max(80),
  /** Kept, as the task may be renamed or deleted later. */
  title: z.string().max(200),
  day: z.iso.date(),
  who: WhoSchema.default(''),
  result: z.enum(['ok', 'problem']),
  note: z.string().max(4000).default(''),
  /** A read of the servers showed it: `title`, `who` and `note` are empty then. */
  by: z.literal('read').optional(),
});
export type TaskLog = z.infer<typeof TaskLogSchema>;
export const MAX_TASK_LOG = 5000;

export const CHANGE_AREAS = [
  'hardware',
  'disks',
  'network',
  'storage',
  'qdevice',
  'rooms',
  'settings',
] as const;
/** A finished change: what it was, kept for the history and the documents. */
export const ChangeLogSchema = z.object({
  name: z.string().max(80),
  startedAt: isoDate,
  finishedAt: isoDate,
  added: z.array(z.string().max(64)).max(MAX_NODES),
  removed: z.array(z.string().max(64)).max(MAX_NODES),
  replaced: z.object({ kind: RepairSchema.shape.kind, host: z.string().max(64) }).optional(),
  /** Between which two reads the server that was replaced had failed. */
  failed: z.object({ from: isoDate, until: isoDate }).optional(),
  /** Of a disk that was replaced: which went out and which came in, as their labels say. */
  disks: z.object({ out: z.array(z.string().max(400)).max(64), in: z.array(z.string().max(400)).max(64) }).optional(), // prettier-ignore
  version: z.object({ from: z.number(), to: z.number() }).optional(),
  areas: z.array(z.enum(CHANGE_AREAS)).max(CHANGE_AREAS.length),
  /** What was different afterwards, `VLANs: 30 → 30, 230`, in the language of that day. */
  facts: z.array(z.string().max(300)).max(40).optional(),
  /** The server that leaves next, by its number. */
  then: z.object({ remove: z.int().min(1).max(MAX_NODES) }).optional(),
  /** Steps that were not ticked when it was finished. */
  open: z.int().min(0),
  /** It was cancelled after so many steps: the servers are not as before it. */
  left: z.int().min(0).optional(),
  /** Ordered for a change that was cancelled, or that waits: it is on its way all the same. */
  sent: SentSchema.optional(),
  /** The change it was ordered for, where that was an earlier one. */
  sentFor: z.string().max(80).optional(),
  /** What takes back what was done on the servers, where StrataProx knows it. */
  undo: z.array(z.string().max(300)).max(20).optional(),
  /** The settings its done steps changed, as the ids of their steps: a read can tell some of them. */
  about: z.array(z.string().max(120)).max(50).optional(),
  /** The Ceph disks its server had when it began: once all are back, nothing of it is left. */
  osdsWere: z.array(z.int().min(0)).max(10_000).optional(),
  /** Who cancelled it; missing = without a login. */
  by: z.string().max(80).optional(),
  /** The titles of those steps, in the language of that day. */
  steps: z.array(z.string().max(200)).max(200).optional(),
  /** Steps somebody ticked and no read has shown as done, by title (round 31). */
  unseen: z.array(z.string().max(200)).max(200).optional(),
  /** The documents were filed before it, and nobody has filed new ones since. */
  unfiled: z.literal(true).optional(),
  /** What the user writes about it. */
  note: z.string().max(2000).default(''),
});
export type ChangeLog = z.infer<typeof ChangeLogSchema>;
/** The last one that was finished: one that was left has not made the servers what they are. */
export const lastFinished = (history: readonly ChangeLog[] | undefined): ChangeLog | undefined =>
  history?.findLast((h) => h.left === undefined);
export const MAX_HISTORY = 500;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * A config from before rooms (v1.12–v1.13 `cluster.sites`): the first `inA` servers at site A,
 * the rest at B, the switches one in each. Becomes `rooms`; untyped, before validation.
 */
export function upgradeSites(config: unknown): unknown {
  if (!isObject(config) || !isObject(config.cluster) || isObject(config.rooms)) return config;
  const { sites, ...cluster } = config.cluster;
  if (!isObject(sites)) return config;
  const names = Array.isArray(sites.names) ? sites.names : [];
  const two = sites.mode === 'two';
  const count = typeof cluster.nodeCount === 'number' ? cluster.nodeCount : 0;
  const inA = typeof sites.inA === 'number' ? sites.inA : 1;
  return {
    ...config,
    cluster,
    rooms: {
      names: [names[0] ?? '', names[1] ?? '', '', ''],
      servers: two ? Array.from({ length: count }, (_, i) => (i < inA ? 'a' : 'b')) : [],
      switches: two ? ['a', 'b'] : ['a', 'a'],
    },
  };
}

/**
 * Before v1.14 the enterprise repository was set for Proxmox VE and the PBS together: keep
 * the PBS on it, with the smallest subscription.
 */
function upgradePbsSubscription(config: unknown): unknown {
  if (!isObject(config) || !isObject(config.backup)) return config;
  const { backup } = config;
  if ('pbsSubscription' in backup || backup.repository !== 'enterprise') return config;
  return { ...config, backup: { ...backup, pbsSubscription: 'community' } };
}

/** Before v1.14 the cores were given per server, without the number of CPUs (one then). */
function upgradeCores(config: unknown): unknown {
  if (!isObject(config) || !isObject(config.cluster) || !isObject(config.cluster.compute))
    return config;
  const { coresPerNode, ...compute } = config.cluster.compute;
  if ('coresPerSocket' in compute || typeof coresPerNode !== 'number') return config;
  const sockets = typeof compute.socketsPerNode === 'number' ? compute.socketsPerNode : 1;
  const coresPerSocket = Math.ceil(coresPerNode / Math.max(1, sockets));
  return {
    ...config,
    cluster: { ...config.cluster, compute: { ...compute, coresPerSocket } },
  };
}

/** Nobody asked for the size of the boot disks yet: of a cluster that runs, it is not known. */
const upgradeBootDisk = (config: unknown): unknown => {
  if (!isObject(config) || !isObject(config.meta) || !isObject(config.storage)) return config;
  if (config.meta.running !== true || 'bootDiskGb' in config.storage) return config;
  return { ...config, storage: { ...config.storage, bootDiskGb: 0 } };
};

const upgradeConfig = (config: unknown) =>
  upgradeBootDisk(upgradeCores(upgradePbsSubscription(upgradeSites(config))));

/** A change, and what waits behind it. */
const upgradeChange = (change: Record<string, unknown>): Record<string, unknown> => ({
  ...change,
  before: upgradeConfig(change.before),
  ...(isObject(change.paused) && {
    paused: {
      ...change.paused,
      config: upgradeConfig(change.paused.config),
      ...(isObject(change.paused.change) && { change: upgradeChange(change.paused.change) }),
    },
  }),
});

const upgradeProject = (data: unknown): unknown => {
  if (!isObject(data)) return data;
  return {
    ...data,
    config: upgradeConfig(data.config),
    ...(isObject(data.change) && { change: upgradeChange(data.change) }),
    ...(isObject(data.asRuns) && { asRuns: upgradeBootDisk(data.asRuns) }),
    ...(isObject(data.approval) && {
      approval: { ...data.approval, config: upgradeConfig(data.approval.config) },
    }),
  };
};

/** What came out of a test of the Verify stage. */
export const TestResultSchema = z.object({
  /** `skipped`: nobody could do it, and the note says why. */
  result: z.enum(['passed', 'failed', 'skipped']),
  at: isoDate,
  note: z.string().max(1000),
  /** Who did it; missing = before January 2027, or nobody said. */
  who: z.string().max(80).optional(),
});
export type TestResult = z.infer<typeof TestResultSchema>;

/** An open round of updates, server by server (engine/updateRound.ts). */
export const UpdateRoundSchema = z.object({
  startedAt: isoDate,
  /** One server is taken out to work on it; missing = updates are installed. */
  for: z.literal('maintenance').optional(),
  /** Server numbers in the order they are updated. */
  order: z.array(z.number().int().min(1).max(MAX_NODES)).max(MAX_NODES),
  done: z.record(NodeKeySchema, isoDate),
  skipped: z.array(z.number().int()).max(MAX_NODES),
  /** Where the server is whose turn it is, and since when. */
  part: z.enum(['empty', 'update', 'check', 'back']),
  since: isoDate,
  /** Guests that still ran on the server when somebody went on all the same. */
  still: z.array(z.string().max(300)).max(1000).optional(),
  /** Since when a read of this server counts, for the way back to its check. */
  checkSince: isoDate.optional(),
  /** When the server was seen off while somebody works on it: a read after that is of the time after. */
  away: isoDate.optional(),
  /** The running guests as they were at the start: where they live, and how they make room. */
  guests: z
    .array(
      z.object({
        id: z.number().int().min(0),
        name: z.string().max(256),
        type: z.enum(['vm', 'container']),
        node: z.string().max(253),
        memoryGb: z.number().min(0),
        how: z.enum(['ha', 'move', 'stop']),
        to: z.string().max(253),
      }),
    )
    .max(10_000),
});
export type UpdateRound = z.infer<typeof UpdateRoundSchema>;

/** An open round that gives the network cards new names (engine/nicRename.ts). */
export const NicRoundSchema = UpdateRoundSchema.extend({
  /** What changes on each server, by its number. */
  names: z.record(
    NodeKeySchema,
    z
      .array(z.object({ from: IfaceNameSchema, to: IfaceNameSchema, mac: z.string().max(64) }))
      .max(MAX_NICS_PER_GROUP * MAX_NIC_GROUPS),
  ),
  /** The bridge or bond each card was in, by server and new name. */
  uses: z.record(NodeKeySchema, z.record(z.string().max(64), z.string().max(64))).optional(),
  /** Cards that had a link, by server and with their new names. */
  linked: z.record(NodeKeySchema, z.array(z.string().max(64)).max(256)).optional(),
});
export type NicRound = z.infer<typeof NicRoundSchema>;

/** A restore test at work, and those that are done (engine/restoreTest.ts). */
export const RestoreTestSchema = z.object({
  guest: z.number().int().min(1),
  name: z.string().max(256),
  type: z.enum(['vm', 'container']),
  /** The number of the copy. */
  id: z.number().int().min(100).max(999_999_999),
  volume: z
    .string()
    .max(500)
    .regex(/^[\w.-]+:backup\/[\w.:/+-]+$/),
  storage: z
    .string()
    .max(100)
    .regex(/^[\w.-]+$/),
  /** The server it is restored on. */
  on: z.string().max(253),
  startedAt: isoDate,
  part: z.enum(['restore', 'look', 'remove']),
  result: z.enum(['ok', 'problem']).default('ok'),
  note: z.string().max(1000).default(''),
  /** StrataProx has restored the copy. */
  there: z.boolean().optional(),
  /** How long the restore took. */
  minutes: z.number().int().min(0).max(100_000).nullable().default(null),
});
export type RestoreTest = z.infer<typeof RestoreTestSchema>;
export const RestoreTestsSchema = z.object({
  open: RestoreTestSchema.optional(),
  /** The oldest first. */
  done: z
    .array(
      z.object({
        guest: z.number().int().min(1),
        name: z.string().max(256),
        day: z.iso.date(),
        result: z.enum(['ok', 'problem']),
        minutes: z.number().int().min(0).nullable(),
        /** What somebody noted about it. */
        note: z.string().max(1000).optional(),
        who: z.string().max(80).optional(),
      }),
    )
    .max(200),
});
export type RestoreTests = z.infer<typeof RestoreTestsSchema>;

export const MAX_DEVICES = 100;
/** Something beside the servers: read by StrataProx itself, or looked after by somebody. */
export const HandDeviceSchema = z.object({
  name: z.string().trim().min(1).max(63),
  /** As in engine/deviceMakers.ts; '' = another one, which `makerName` tells. */
  maker: z.string().max(40),
  makerName: z.string().max(60),
  model: z.string().max(80),
  version: z.string().max(120),
  /** Days until somebody should look again. */
  every: z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365)]),
  looked: z.iso.date(),
  /** Attacks of the days before that somebody saw then (engine/handDevices.ts). */
  known: z.array(z.string().max(30)).max(100).optional(),
  /** Its key in what the servers tell (engine/handDevices.ts): then the version comes from there. */
  seen: z.string().max(300).optional(),
});
export type HandDevice = z.infer<typeof HandDeviceSchema>;
export const DeviceSchema = z
  .object({
    /** Its connection in the self-hosted StrataProx; missing = somebody looks after it (`hand`). */
    connection: z
      .string()
      .regex(/^[0-9a-f]{16}$/)
      .optional(),
    hand: HandDeviceSchema.optional(),
    /** The device of the design it is, by its key (model/naming.ts). */
    of: z.string().max(80).optional(),
  })
  .refine((d) => (d.connection === undefined) !== (d.hand === undefined));
export type Device = z.infer<typeof DeviceSchema>;

/** Who has checked the plan and stands for it, with the design as it was (engine/approval.ts). */
export const ApprovalSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(120).default(''),
  at: isoDate,
  config: ProjectConfigSchema,
  guests: GuestsSchema.default(() => []),
});
export type Approval = z.infer<typeof ApprovalSchema>;

/** Who sees to an open point of the handover, and until when. */
export const OpenPointSchema = z.object({
  who: WhoSchema.default(''),
  until: z.iso.date().nullable().default(null),
  /** Somebody says that it is dealt with, where no read can show it. */
  settled: z.union([z.literal(true), isoDate]).optional(),
});
export type OpenPointNote = z.infer<typeof OpenPointSchema>;
export const MAX_RECORD = 1_000_000;
export const HandoverSchema = z.object({
  /** The record as it was downloaded last, and from the signature on as it was signed. */
  kept: z
    .object({
      /** The document (report/model.ts) as JSON. */
      text: z.string().max(MAX_RECORD),
      madeAt: isoDate,
      signedAt: isoDate.optional(),
    })
    .optional(),
  /** By the key of the point (engine/openPoints.ts). */
  points: z.record(z.string().max(200), OpenPointSchema).optional(),
});
export type Handover = z.infer<typeof HandoverSchema>;

export const ProjectDataSchema = z.preprocess(
  upgradeProject,
  z.object({
    config: ProjectConfigSchema,
    riskAcceptances: z.record(z.string(), RiskAcceptanceSchema),
    checklistState: z.record(z.string(), z.boolean()),
    /** Results of the tests in the Verify stage, by step; one that passed is ticked too. */
    testResults: z.record(z.string(), TestResultSchema).optional(),
    /** The day each routine of the Operation page was last done, by step. */
    routinesDone: z.record(z.string(), z.iso.date()).optional(),
    /** The day the handover record was signed. */
    recordSigned: z.iso.date().optional(),
    /** The record itself, and who sees to what is open in it. */
    handover: HandoverSchema.optional().catch(undefined),
    /** Without one that cannot be read, the documents say again that there is no warranty. */
    approval: ApprovalSchema.optional().catch(undefined),
    /** What was done on the Operation page, in the order it was recorded. */
    taskLog: z.array(TaskLogSchema).max(MAX_TASK_LOG).optional(),
    /** Collector facts per server, keyed by node number (v1.4; defaults on load). */
    servers: z.record(NodeKeySchema, ServerFactsSchema).default(() => ({})),
    /** Virtual machines and containers (v1.27; defaults on load). */
    guests: GuestsSchema.default(() => []),
    /** An open change to the running cluster (v1.8; absent = none). */
    change: ChangeSchema.optional(),
    /** The next changes, in no order: whoever starts one chooses. */
    prepared: z.array(PreparedSchema).max(MAX_PREPARED).optional(),
    /**
     * A running cluster whose design was edited without a change: the design before the first
     * edit. Absent = not edited, or the edits are how it runs already.
     */
    asRuns: ProjectConfigSchema.optional(),
    /** Finished changes, the oldest first. */
    history: z.array(ChangeLogSchema).max(MAX_HISTORY).optional(),
    /**
     * The server of the self-hosted service whose reads this project follows (v2.0 item 4):
     * every night its facts are updated from there. Absent = none.
     */
    follows: z
      .string()
      .regex(/^[0-9a-f]{16}$/)
      .optional(),
    /** The backup server's own connection there, if it has one. */
    followsBackup: z
      .string()
      .regex(/^[0-9a-f]{16}$/)
      .optional(),
    /** Linux machines beside the cluster, or VMs read from the inside, by their connection there. */
    devices: z.array(DeviceSchema).max(MAX_DEVICES).optional(),
    /** What the backup server said about itself when it was last read. */
    backupServer: BackupServerFactsSchema.optional(),
    updateRound: UpdateRoundSchema.optional(),
    /** A round that was given up with guests still on other servers (lib/strays.ts). */
    leftRound: UpdateRoundSchema.optional(),
    nicRound: NicRoundSchema.optional(),
    restoreTests: RestoreTestsSchema.optional(),
    /** VMs that move here from another platform. */
    moves: z.array(MoveSchema).max(MAX_MOVES).optional(),
    /** VMs and containers that are one thing for those who work with them. */
    services: z.array(ServiceSchema).max(MAX_SERVICES).optional(),
    /** What only a person can say about being ready for a loss, and when (engine/readiness.ts). */
    ready: z
      .object({
        /** Every guest is in a job of the other backup product, as somebody saw there. */
        guests: z.iso.date().optional(),
        /** The key of the backups is printed and kept outside the cluster. */
        key: z.iso.date().optional(),
        /** The rescue file was downloaded: a time, as the design can change on the same day. */
        file: isoDate.optional(),
        notes: z.iso.date().optional(),
        rehearsal: z.iso.date().optional(),
        /** The emergency sheet hangs next to the servers. */
        sheet: z.iso.date().optional(),
      })
      .optional(),
    /**
     * Made to set a lost cluster up again (engine/rebuild.ts): the project it comes from, and the
     * read it follows. `server` and `day` find that read again in the self-hosted service.
     */
    /** The deployment from the app ended: when, and whether every script ran to its end. */
    deployed: z.object({ at: isoDate, complete: z.boolean() }).optional(),
    /**
     * By hand, until the deployment has ended: what the design gave each script when its steps
     * were ticked, as a fingerprint (lib/handDrift.ts).
     */
    ranWith: z
      .record(z.string().regex(/^(setup@\d{1,3}|cluster|backup)$/), z.string().max(16))
      .optional(),
    rebuild: z
      .object({
        of: z.string().max(80),
        at: z.string().max(64),
        server: z
          .string()
          .regex(/^[0-9a-f]{16}$/)
          .optional(),
        day: z.iso.date().optional(),
        /** The server each guest was on that night, by its ID. */
        nodes: z.record(z.string().regex(/^\d{1,9}$/), z.string().max(253)).optional(),
        /** Firewall rules and permissions of that night (engine/accessState.ts). */
        kept: KeptAccessSchema.optional(),
      })
      .optional(),
  }),
);
export type ProjectData = z.infer<typeof ProjectDataSchema>;

/** Envelope of an exported `.strataprox.json` file. */
export const ProjectFileSchema = z.object({
  app: z.literal('strataprox'),
  schemaVersion: z.literal(SCHEMA_VERSION),
  exportedAt: isoDate,
  project: ProjectDataSchema,
});
export type ProjectFile = z.infer<typeof ProjectFileSchema>;
