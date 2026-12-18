import { z } from 'zod';

/**
 * What StrataProx keeps of a server's collector output (PLAN.md v1.4 item 1): the facts the
 * plan uses, plus identity (vendor, model, serials) for the documentation. The raw JSON is
 * not stored.
 */

export const ServerNicSchema = z.object({
  name: z.string().max(64),
  /** Current link speed in Mb/s; null when the link is down. */
  speedMbps: z.number().int().min(0).nullable(),
  /** Highest speed the port supports in Mb/s; null when unknown. */
  maxMbps: z.number().int().min(0).nullable(),
  state: z.string().max(32),
  mac: z.string().max(64),
  driver: z.string().max(64),
  firmware: z.string().max(128),
});
export type ServerNic = z.infer<typeof ServerNicSchema>;

export const ServerDiskSchema = z.object({
  name: z.string().max(64),
  sizeBytes: z.number().min(0),
  rotational: z.boolean(),
  transport: z.string().max(32),
  model: z.string().max(128),
  serial: z.string().max(128),
  /** Has partitions, a file system, LVM, ZFS or a mount: not free for Ceph. */
  used: z.boolean(),
});
export type ServerDisk = z.infer<typeof ServerDiskSchema>;

const text = (max = 256) => z.string().max(max);

export const ServerFactsSchema = z.object({
  collectedAt: text(64),
  host: text(253),
  fqdn: text(253),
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
  bootDisk: z.enum(['single', 'zfs-mirror', 'hw-raid']).nullable(),
  cluster: z.object({ name: text(64), nodes: z.array(text(64)).max(64) }).nullable(),
  ceph: z.boolean(),
  storages: z.array(z.object({ id: text(64), type: text(32) })).max(128),
  guests: z.object({
    count: z.number().int().min(0),
    vcpu: z.number().int().min(0),
    ramGb: z.number().min(0),
  }),
  repository: z.enum(['enterprise', 'no-subscription']).nullable(),
});
export type ServerFacts = z.infer<typeof ServerFactsSchema>;
