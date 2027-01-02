// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { DiskUse, RaidFacts, ServerFacts } from '../model/serverFacts.ts';
import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { bootDisksOf } from './bareDisks.ts';
import { arr, obj, str, type Json } from './json.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * RAID controllers that do not hand over the disks one by one (PLAN.md, “Read the servers”). ZFS and
 * Ceph need each disk itself: on disks a controller has bundled they neither see a disk that fails
 * nor repair what it got wrong. Read from what the collector always reads: how a disk calls itself,
 * and at MegaRAID also where it hangs, as its driver keeps channels 0 and 1 for real disks. Pure.
 */

/** Drivers of controllers that bundle disks. Mainboards that do it in software are none. */
const DRIVERS = ['megaraid_sas', 'megaraid_mbox', 'hpsa', 'cciss', 'smartpqi', 'aacraid', 'arcmsr', 'mpi3mr', '3w-sas', '3w-9xxx']; // prettier-ignore
/** SAS cards of LSI: most of them only pass disks through, so one without disks is nothing special. */
const PASSING = 'mpt3sas';
/** What a bundle calls itself: Dell, Broadcom and those who sell its cards, HPE, Lenovo, Adaptec. */
const BUNDLE = /^(DELL +)?PERC\b|\bMR\d{4}|^(HPE? +)?LOGICAL VOLUME|^RAID +\d|ServeRAID|^LogicalDrv|^SAS\d+ +MegaR/i; // prettier-ignore
/** Another bus: behind none of these controllers. */
const OTHER_BUS = new Set(['sata', 'nvme', 'usb', 'mmc', 'virtio', 'iscsi', 'fc']);

interface Disk {
  name: string;
  text: string;
  bus: string;
  /** `H:C:T:L`: controller, channel, target, unit. */
  channel: number | null;
}

/** null = it cannot be told, as nothing about cards was read. */
export function readRaid(lsblk: Json, devices: ServerFacts['devices']): RaidFacts | null {
  if (!devices) return null;
  const cards = devices.pci.filter((d) => d.kind === 'storage');
  const raid = cards.filter((d) => DRIVERS.includes(d.driver));
  const suspects = cards.filter((d) => raid.includes(d) || d.driver === PASSING);
  if (suspects.length === 0) return null;
  const disks: Disk[] = arr(obj(lsblk).blockdevices)
    .map(obj)
    .filter((d) => str(d.type) === 'disk' && !/^nvme/.test(str(d.name)))
    .map((d) => ({
      name: str(d.name),
      text: str(d.model).trim(),
      bus: str(d.tran),
      channel: Number(/^\d+:(\d+):\d+:\d+$/.exec(str(d.hctl))?.[1] ?? Number.NaN),
    }))
    .map((d) => ({ ...d, channel: Number.isNaN(d.channel) ? null : d.channel }));
  const behind = disks.filter((d) => d.channel !== null && !OTHER_BUS.has(d.bus));
  const mega = raid.some((d) => d.driver.startsWith('megaraid'));
  const bundled = behind.filter((d) => BUNDLE.test(d.text) || (mega && d.channel! >= 2));
  const nameOf = (list: typeof cards) => [...new Set(list.map((d) => d.name))].join(', ');
  if (bundled.length > 0)
    return [
      {
        name: nameOf(raid.length > 0 ? raid : suspects),
        state: 'bundled',
        disks: bundled.map((d) => d.name),
      },
    ];
  return raid.length > 0 && behind.length === 0
    ? [{ name: nameOf(raid), state: 'empty', disks: [] }]
    : null;
}

/** A server whose RAID controller stands in the way of the design, or of what runs there. */
export interface RaidTrouble {
  host: string;
  controller: string;
  disks: string[];
}

/** Those of the servers that were read; before Proxmox VE is on one, the design says what is to come. */
export function raidTroubles(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): RaidTrouble[] {
  const data = planStorages(config).some((p) => p.kind === 'ceph' || p.kind.includes('zfs'));
  const { bootDisk } = config.storage;
  return allNodes(config).flatMap(({ index, hostname }) => {
    const facts = servers[String(index)];
    const bundled = (facts?.raid ?? []).flatMap((r) => r.disks);
    if (!facts || bundled.length === 0) return [];
    const boot = new Set(bootDisksOf(facts.disks, bootDisk).map((d) => d.name));
    // A bundle to start from is what `hw-raid` means.
    const wanted = (d: string) => (boot.has(d) ? bootDisk === 'zfs-mirror' : data);
    const disks = facts.bare || facts.outdated ? bundled.filter(wanted) : bundledInUse(facts);
    const controller = (facts.raid ?? []).map((r) => r.name).join(', ');
    return disks.length > 0 ? [{ host: hostname, controller, disks }] : [];
  });
}

const NEEDS_DISKS: readonly DiskUse['kind'][] = ['zfs', 'ceph'];

/** The bundled disks that ZFS or Ceph uses on a server that runs. */
export function bundledInUse(facts: ServerFacts): string[] {
  const bundled = new Set((facts.raid ?? []).flatMap((r) => r.disks));
  const used = (facts.diskUse ?? []).filter((u) => NEEDS_DISKS.includes(u.kind));
  return [...new Set(used.flatMap((u) => u.disks))].filter((d) => bundled.has(d));
}
