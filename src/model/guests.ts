// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { z } from 'zod';

/**
 * The virtual machines and containers of a project (PLAN.md v1.27). They are kept next to the
 * config, not in it: a change to the cluster that is cancelled must not take them away. Their
 * names and paths end up in shell commands, so everything here is checked strictly.
 */

/** Marks every guest created with the app's commands. */
export const GUEST_TAG = 'strataprox';
export const MAX_GUESTS = 5000;
/** Proxmox VE has `virtiofs0` to `virtiofs9`. */
export const MAX_FOLDERS = 10;
/** Next to the first one: as many as fit on one SCSI controller, and what anyone needs. */
export const MAX_MORE_DISKS = 14;
export const MAX_MORE_NETS = 7;

export const GUEST_KINDS = ['linux', 'cloud', 'windows', 'container'] as const;
export type GuestKind = (typeof GUEST_KINDS)[number];
/**
 * `intel`, `amd` and `nvidia` share the card with the host; `pci` gives a whole card to one VM.
 * `igpu` = Intel or AMD, and nobody knows which: of a guest that was read, or an older project.
 */
export const GUEST_DEVICES = ['none', 'intel', 'amd', 'igpu', 'nvidia', 'pci', 'usb'] as const;
export type GuestDevice = (typeof GUEST_DEVICES)[number];
/** Whose card is shared through the files in /dev/dri. */
export const isGraphics = (d: GuestDevice): d is 'intel' | 'amd' | 'igpu' =>
  d === 'intel' || d === 'amd' || d === 'igpu';
/** By the ID of the card, 8086:56a5. */
export const graphicsOf = (id: string): 'intel' | 'amd' | undefined =>
  id.startsWith('8086:') ? 'intel' : id.startsWith('1002:') ? 'amd' : undefined;

// English messages: ValidatedInput translates them (i18n/de/common.ts).
/** A DNS name, as Proxmox VE asks for; dots separate its parts. */
export const GuestNameSchema = z
  .string()
  .max(63, { error: 'At most 63 characters' })
  .regex(
    /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/,
    {
      error: 'Use letters, digits and hyphens only',
    },
  );
export const GuestAddressSchema = z.union([
  z.cidrv4({ error: 'Enter an IPv4 address with prefix, e.g. 10.10.100.20/24' }),
  z.literal(''),
]);
export const GuestGatewaySchema = z.union([
  z.ipv4({ error: 'Enter an IPv4 address' }),
  z.literal(''),
]);
export const GuestPoolSchema = z.union([
  z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, {
    error: 'Use letters, digits, dots, dashes or underscores, e.g. production',
  }),
  z.literal(''),
]);
export const GuestPurposeSchema = z.string().max(120, { error: 'At most 120 characters' });

// One word per path part: the commands and the container's configuration split at spaces.
const PATH = /^(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)+$/;
const SYSTEM = /^\/(?:bin|boot|dev|etc|lib|lib64|proc|root|run|sbin|sys|usr|var)(?:\/|$)/;
export const GuestPathSchema = z.string().max(255).regex(PATH, {
  error: 'Enter a path without spaces, e.g. /mnt/media',
});
export const HostPathSchema = GuestPathSchema.refine((p) => !SYSTEM.test(p), {
  error: 'Never share a system folder; use one of its own, e.g. /mnt/bindmounts/media',
});

/** A folder of the host in a VM (virtiofs) or a container (bind mount). */
export const SharedFolderSchema = z.object({
  /** On the host and in the guest. */
  host: HostPathSchema,
  guest: GuestPathSchema,
  /** Further file systems are mounted below it, e.g. the datasets of a TrueNAS share. */
  nested: z.boolean(),
});
export type SharedFolder = z.infer<typeof SharedFolderSchema>;

const PlanId = z.string().max(64);
/** `local:iso/debian-13.iso`; it goes into commands, and a comma would end the name there. */
export const ISO_VOLUME = /^[A-Za-z][A-Za-z0-9._-]{0,63}:iso\/[A-Za-z0-9_.+-]{1,200}\.iso$/i;
/** `local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst`: a container template on a storage. */
export const TEMPLATE_VOLUME =
  /^[A-Za-z][A-Za-z0-9._-]{0,63}:vztmpl\/[A-Za-z0-9_.+-]{1,200}\.tar\.(?:gz|xz|zst|bz2)$/;
/** Systems Proxmox VE offers container templates of (engine/containerSystems.ts). */
export const CONTAINER_SYSTEMS = [
  'debian-13',
  'debian-12',
  'ubuntu-26.04',
  'ubuntu-24.04',
  'alpine',
  'almalinux-10',
  'rockylinux-10',
  'fedora',
  'opensuse',
  'archlinux',
] as const;
export type ContainerSystem = (typeof CONTAINER_SYSTEMS)[number];
/** Of an SSH key only what is needed: the comment behind it often is a name or address. */
export const GuestKeySchema = z.union([
  z
    .string()
    .regex(
      /^(?:ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) AAAA[A-Za-z0-9+/]{40,2000}={0,3}$/,
      { error: 'Enter a public SSH key, e.g. ssh-ed25519 AAAA…' },
    ),
  z.literal(''),
]);

/** A disk next to the first one (v1.33). */
export const GuestDiskSchema = z.object({
  /** '' = the plan's first storage. */
  storage: PlanId,
  sizeGb: z.number().min(0.001).max(1_000_000),
  /** Where a container mounts it; a VM sets that inside. */
  path: z.union([GuestPathSchema, z.literal('')]),
  backup: z.boolean(),
});
export type GuestDisk = z.infer<typeof GuestDiskSchema>;

/** A network card next to the first one, which has the gateway (v1.33). */
export const GuestNetSchema = z.object({
  network: PlanId,
  address: GuestAddressSchema,
});
export type GuestNet = z.infer<typeof GuestNetSchema>;

/** The way of a guest into another cluster, in its order (engine/clusterMove.ts). */
export const LEAVE_STEPS = ['ready', 'open', 'copy', 'look', 'finish'] as const;
export type LeaveStep = (typeof LEAVE_STEPS)[number];
/** Where it goes and what it gets there. */
export const LeavingSchema = z.object({
  /** The project of the other cluster, by its ID, and its name when it was chosen. */
  project: z.string().regex(/^[0-9a-f-]{36}$/),
  name: z.string().max(200),
  /** From server to server, or by a backup. */
  way: z.enum(['direct', 'backup']),
  /** It goes on running while it is copied. */
  online: z.literal(true).optional(),
  id: z.int().min(100).max(999_999_999),
  storage: PlanId,
  /** Its networks there, the first one first; '' = nobody has said. */
  nets: z.array(PlanId).max(MAX_MORE_NETS + 1),
  /** Its first address there, when it cannot keep the old one. */
  address: GuestAddressSchema.default(''),
  done: z.array(z.enum(LEAVE_STEPS)).max(LEAVE_STEPS.length).default([]),
});
export type Leaving = z.infer<typeof LeavingSchema>;

export const GuestSchema = z.object({
  kind: z.enum(GUEST_KINDS),
  id: z.int().min(100).max(999_999_999),
  name: GuestNameSchema,
  /** What it is for, in the user's words; only the documents use it. */
  purpose: GuestPurposeSchema.default(''),
  cores: z.int().min(1).max(1024),
  /** A container read from a server can have less than 1 GB. */
  memoryGb: z.number().min(0.01).max(65_536),
  diskGb: z.number().min(0).max(1_000_000),
  /** How much of the server's swap a container may use, in MB; not set = nobody said it here. */
  swapMb: z.number().min(0).max(1_048_576).optional(),
  /** Storage ID and network ID of the plan; '' = the first one. */
  storage: PlanId,
  /** Where its disk was when somebody chose another storage for it: no read tells where it is now. */
  storageWas: PlanId.optional(),
  network: PlanId,
  /** Address with prefix; '' = DHCP. Only cloud images and containers are told it. */
  address: GuestAddressSchema,
  gateway: GuestGatewaySchema,
  /** Resource pool in Proxmox VE; '' = none. */
  pool: GuestPoolSchema.default(''),
  onboot: z.boolean(),
  ha: z.boolean(),
  device: z.enum(GUEST_DEVICES),
  /**
   * Which one: a resource mapping (`mapping:gpu`), or the vendor and device ID of a card or USB
   * device that a server has (engine/deviceChoice.ts); not set = put in by hand.
   */
  deviceId: z
    .string()
    .regex(/^(?:mapping:[A-Za-z][A-Za-z0-9_-]{1,127}|[0-9a-f]{4}:[0-9a-f]{4})$/)
    .optional(),
  /** Of a shared graphics card: its `card` file too, not only the one for computing. */
  deviceCard: z.literal(true).optional(),
  /** Everybody in the container may use it; not set = only its group. */
  deviceAccess: z.literal('all').optional(),
  /** What a VM from a template is made of: a cloud image, or a template on the servers. */
  image: z
    .string()
    .regex(/^(?:debian-13|ubuntu-26\.04|ubuntu-24\.04|template:[1-9]\d{2,8})$/)
    .optional(),
  /** What a container is made of: a system, or a template on the servers; not set = Debian 13. */
  system: z.union([z.enum(CONTAINER_SYSTEMS), z.string().regex(TEMPLATE_VOLUME)]).optional(),
  /** The installation ISO, and the CD with the drivers for Windows, as the servers name them. */
  iso: z.string().regex(ISO_VOLUME).optional(),
  driverIso: z.string().regex(ISO_VOLUME).optional(),
  folders: z.array(SharedFolderSchema).max(MAX_FOLDERS),
  disks: z.array(GuestDiskSchema).max(MAX_MORE_DISKS).default([]),
  nets: z.array(GuestNetSchema).max(MAX_MORE_NETS).default([]),
  /**
   * Taken over from a server: only its type, ID, name, size and pool are known, until
   * someone completes it. `linux` then stands for any VM.
   */
  adopted: z.boolean().default(false),
  /**
   * It was on the servers at a read, so when it is missing later it was deleted there. false =
   * wanted all the same; not set = no read since v2.0 told, then `adopted` does.
   */
  seen: z.boolean().optional(),
  /** Tells two apart that two people planned in the same moment, both still as they come. */
  made: z.string().max(40).optional(),
  /** It came from another cluster then: a read of before cannot have found it. */
  cameAt: z.iso.datetime({ offset: true }).optional(),
  /** It moves to another cluster of the same customer. */
  leaving: LeavingSchema.optional(),
  /** Only an idea or planned for later: not in the totals or the documents. */
  draft: z.boolean().default(false),
});
export type Guest = z.infer<typeof GuestSchema>;

/** The ID is what identifies a guest, so each one can be there only once. */
export const GuestsSchema = z
  .array(
    // Intel and AMD were one choice before.
    GuestSchema.transform((g) =>
      g.device === 'igpu' ? { ...g, device: graphicsOf(g.deviceId ?? '') ?? g.device } : g,
    ),
  )
  .max(MAX_GUESTS)
  .refine((g) => new Set(g.map((x) => x.id)).size === g.length, {
    error: 'Two guests have the same ID',
  });
