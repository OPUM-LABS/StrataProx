// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type {
  GuestLiveCheck,
  Mapping,
  PciDevice,
  ServerFacts,
  Template,
  UsbDevice,
} from '../model/serverFacts.ts';
import { flag, natural, num, obj, arr, str, type Json } from './collector.ts';
import { options, splitFiles } from './pveConfig.ts';

/** Reads the cards, USB devices, resource mappings and VM templates of a collector's file. */

const hex = (v: Json): string => {
  const h = str(v).replace(/^0x/, '').toLowerCase();
  return /^[0-9a-f]{4}$/.test(h) ? h : '';
};
const pair = (a: Json, b: Json) => (hex(a) && hex(b) ? `${hex(a)}:${hex(b)}` : '');

/** ASPEED and Matrox on server boards, and the screens of virtual machines. */
const CONSOLES = new Set(['1a03', '102b', '1234', '1b36', '1af4', '15ad', '1414', '1013']);

function kindOf(cls: string, vendor: string): PciDevice['kind'] {
  const c = cls.replace(/^0x/, '');
  if (c.startsWith('03')) return CONSOLES.has(vendor) ? 'console' : 'gpu';
  if (c.startsWith('12') || c.startsWith('0b')) return 'accelerator';
  if (c.startsWith('04')) return 'media';
  if (c.startsWith('02')) return 'network';
  if (c.startsWith('01')) return 'storage';
  return c.startsWith('0c03') ? 'usb' : 'other';
}

/** `NVIDIA Corporation` + `GA102 [GeForce RTX 3090]` → `NVIDIA GeForce RTX 3090`. */
function nameOf(vendor: string, device: string): string {
  const inner = (s: string) => /\[([^\]]+)\]\s*$/.exec(s)?.[1];
  const maker = (inner(vendor)?.split('/')[0] ?? vendor)
    .replace(/,? (Corporation|Corp\.?|Inc\.?|Ltd\.?|Co\.,? ?Ltd\.?|Limited|GmbH)$/i, '')
    .trim();
  return `${maker} ${inner(device) ?? device}`.trim();
}

/** `lspci -Dmm`: the names by address. */
function pciNames(text: string): Map<string, string> {
  return new Map(
    text.split('\n').flatMap((line) => {
      const m = /^(\S+) "[^"]*" "([^"]*)" "([^"]*)"/.exec(line);
      return m ? [[m[1]!, nameOf(m[2]!, m[3]!)] as const] : [];
    }),
  );
}

export function readDevices(system: Record<string, Json>): ServerFacts['devices'] {
  if (!system.devices) return undefined;
  const { pci, usb } = obj(system.devices);
  const names = pciNames(str(system.pciNames));
  return {
    pci: arr(pci)
      .map(obj)
      .map((d) => {
        const address = str(d.address);
        const id = pair(d.vendor, d.device);
        return {
          address,
          id,
          subsystem: pair(d.subsystem_vendor, d.subsystem_device),
          kind: kindOf(str(d.class), hex(d.vendor)),
          name: (names.get(address) || id).slice(0, 200),
          driver: str(d.driver).slice(0, 64),
          group: num(d.group),
          render: /^renderD\d+$/.test(str(d.render)) ? str(d.render) : '',
        };
      })
      .filter((d) => /^[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]$/.test(d.address) && d.id)
      .slice(0, 512),
    usb: arr(usb)
      .map(obj)
      .map((d): UsbDevice => {
        const id = pair(d.idVendor, d.idProduct);
        const [maker, product] = [str(d.manufacturer), str(d.product)];
        // Some products repeat the name of their maker.
        const name = product.startsWith(maker) ? product : `${maker} ${product}`;
        return {
          id,
          name: (name.trim() || id).slice(0, 200),
          path: str(d.path).slice(0, 32),
          tty: /^tty(USB|ACM)\d+$/.test(str(d.tty)) ? str(d.tty) : '',
        };
      })
      .filter((d) => d.id && /^\d+-[\d.]+$/.test(d.path))
      .sort((a, b) => natural(a.path, b.path))
      .slice(0, 256),
  };
}

const TYPE: Record<string, Mapping['type']> = { pci: 'pci', usb: 'usb', directory: 'dir' };
/** As Proxmox VE names a mapping; it goes into commands again. */
export const MAPPING_ID = /^[A-Za-z][A-Za-z0-9_-]{1,127}$/;

/** `/etc/pve/mapping/*.cfg`: a line with the name, then one `map` line for each server. */
export function readMappings(cluster: Record<string, Json>): Mapping[] | undefined {
  if (cluster.mappings === undefined) return undefined;
  return splitFiles(str(cluster.mappings)).flatMap(({ path, body }) => {
    const type = TYPE[/\/(\w+)\.cfg$/.exec(path)?.[1] ?? ''];
    if (!type) return [];
    const out: Mapping[] = [];
    for (const line of body.split('\n')) {
      const id = /^(\S+)\s*$/.exec(line)?.[1];
      if (id) out.push({ type, id: id.slice(0, 128), maps: [] });
      const map = /^\s+map\s+(.+)$/.exec(line)?.[1];
      if (!map) continue;
      const o = options(map);
      out.at(-1)?.maps.push({
        node: (o.node ?? '').slice(0, 64),
        path: (o.path ?? '').slice(0, 4096),
        device: (o.id ?? '').toLowerCase().slice(0, 9),
      });
    }
    return out.filter((m) => MAPPING_ID.test(m.id));
  });
}

/** VM templates: the list of guests leaves them out. */
export function readTemplates(root: Record<string, Json>): Template[] | undefined {
  // Files from before have no line that names the boot disk; the templates are known all the same.
  if (!Array.isArray(root.guests)) return undefined;
  const configs = new Map(
    splitFiles(str(root.guestConfigs)).flatMap(({ path, body }) => {
      const id = /\/qemu-server\/(\d+)\.conf$/.exec(path)?.[1];
      return id ? [[Number(id), body] as const] : [];
    }),
  );
  return root.guests
    .map(obj)
    .filter((g) => str(g.type) === 'qemu' && flag(g.template))
    .map((g) => {
      const id = num(g.vmid) ?? 0;
      const body = configs.get(id) ?? '';
      const disks = [
        ...body.matchAll(/^((?:scsi|virtio|sata|ide)\d+): (?!.*(?:media=cdrom|cloudinit))/gm),
      ].map((m) => m[1]!);
      const boot = /^boot:.*order=([^,\s]+)/m.exec(body)?.[1]?.split(';') ?? [];
      return {
        id,
        name: str(g.name).slice(0, 256),
        node: str(g.node).slice(0, 64),
        cloudInit: /^(?:scsi|virtio|sata|ide)\d+:.*cloudinit/m.test(body),
        disk: boot.find((b) => disks.includes(b)) ?? disks.sort(natural)[0] ?? '',
        sizeGb: Math.round(((num(g.maxdisk) ?? 0) / 2 ** 30) * 100) / 100,
      };
    })
    .sort((a, b) => a.id - b.id);
}

/** ISO files or templates, by storage; names that would not fit into a command are left out. */
export function readVolumes(lists: Json, allowed: RegExp): string[] | undefined {
  if (!Array.isArray(lists)) return undefined;
  return [
    ...new Set(
      lists
        .flatMap(arr)
        .map((x) => str(obj(x).volid))
        .filter((v) => allowed.test(v)),
    ),
  ]
    .sort(natural)
    .slice(0, 5000);
}

/** The devices and folders of the server in a guest's configuration. */
export function devicesOf(lines: ReadonlyMap<string, string>) {
  const out: NonNullable<GuestLiveCheck['devices']> = [];
  for (const [key, value] of [...lines].sort(([a], [b]) => natural(a, b))) {
    const o = options(value);
    const first = value.split(',')[0]!;
    const plain = first.includes('=') ? '' : first;
    const mapped = o.mapping ? `mapping:${o.mapping}` : '';
    if (/^hostpci\d+$/.test(key))
      // Several functions of a card are separated by `;`, the domain may be missing.
      out.push({ type: 'pci', slot: key, ref: mapped || pciAddress((o.host ?? plain).split(';')[0]!) }); // prettier-ignore
    if (/^usb\d+$/.test(key))
      out.push({ type: 'usb', slot: key, ref: mapped || (o.host ?? plain) });
    if (/^dev\d+$/.test(key)) {
      const [uid, gid] = [num(o.uid ?? null), num(o.gid ?? null)];
      out.push({
        ...{ type: 'file', slot: key, ref: o.path ?? plain },
        ...(/^[0-7]{3,4}$/.test(o.mode ?? '') ? { mode: o.mode!.padStart(4, '0') } : {}),
        ...(uid === null ? {} : { uid }),
        ...(gid === null ? {} : { gid }),
        ...(o['deny-write'] === '1' ? { readOnly: true as const } : {}),
      });
    }
    if (/^virtiofs\d+$/.test(key)) out.push({ type: 'dir', slot: key, ref: o.dirid ?? plain });
  }
  // `spice` is no device of the server.
  return out.filter((d) => d.ref && d.ref !== 'spice' && d.ref.length <= 128).slice(0, 64);
}

const pciAddress = (a: string) => (/^[0-9a-f]{2}:/i.test(a) ? `0000:${a}` : a).toLowerCase();
