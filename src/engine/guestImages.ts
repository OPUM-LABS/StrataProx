// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { currentReads, type ServerFacts, type Template } from '../model/serverFacts.ts';
import { templatesOf } from './deviceChoice.ts';

/** What a “Linux VM from a template” is made of. The images are the makers' own cloud images. */

interface CloudImage {
  label: string;
  /** ID and name of the template made of it. */
  template: number;
  name: string;
  url: string;
  file: string;
  /** Its list of checksums, next to the file, and the program that checks them. */
  sums: string;
  check: string;
}
const ubuntu = (version: string, code: string, template: number): CloudImage => ({
  label: `Ubuntu ${version} LTS`,
  template,
  name: `ubuntu-${version.replace('.', '')}-template`,
  url: `https://cloud-images.ubuntu.com/${code}/current`,
  file: `${code}-server-cloudimg-amd64.img`,
  sums: 'SHA256SUMS',
  check: 'sha256sum',
});
export const CLOUD_IMAGES: Record<string, CloudImage> = {
  'debian-13': {
    label: 'Debian 13',
    template: 9000,
    name: 'debian-13-template',
    url: 'https://cloud.debian.org/images/cloud/trixie/latest',
    file: 'debian-13-generic-amd64.qcow2',
    sums: 'SHA512SUMS',
    check: 'sha512sum',
  },
  'ubuntu-26.04': ubuntu('26.04', 'resolute', 9001),
  'ubuntu-24.04': ubuntu('24.04', 'noble', 9002),
};
export const DEFAULT_IMAGE = 'debian-13';
/** Kept free for the templates. */
export const TEMPLATE_IDS = Object.values(CLOUD_IMAGES).map((i) => i.template);

export interface IsoChoice {
  /** `local:iso/debian-13.iso`, as Proxmox VE names it. */
  value: string;
  /** Servers that reach it. */
  nodes: string[];
}
/** The ISO files on the servers; null = no server was asked for them. */
export function isoChoices(servers: Record<string, ServerFacts>): IsoChoice[] | null {
  const reads = Object.values(currentReads(servers)).filter((f) => f.isos);
  if (reads.length === 0) return null;
  const found = new Map<string, string[]>();
  for (const f of reads)
    for (const iso of f.isos!) found.set(iso, [...(found.get(iso) ?? []), f.host]);
  return [...found]
    .map(([value, nodes]) => ({ value, nodes }))
    .sort((a, b) => a.value.localeCompare(b.value, 'en', { numeric: true }));
}
/** The drivers for Windows, by the name their maker gives the file. */
export const isDrivers = (iso: string): boolean => /:iso\/virtio-win[^/]*$/i.test(iso);

/** The CD with the drivers: the chosen one, else the newest there is. */
export const driversOf = (
  guest: Pick<Guest, 'driverIso'>,
  servers: Record<string, ServerFacts>,
): string | undefined =>
  guest.driverIso ?? isoChoices(servers)?.findLast((i) => isDrivers(i.value))?.value;

const OWN = /^template:(\d+)$/;

export interface ChosenImage {
  /** null = a template of the user's own. */
  image: CloudImage | null;
  /** The template, when a read found it. */
  found: Template | null;
  /** ID to clone. */
  template: number;
}

/** The image of a guest, and whether its template is there already. */
export function chosenImage(
  guest: Pick<Guest, 'image'>,
  servers: Record<string, ServerFacts>,
): ChosenImage {
  const templates = templatesOf(servers) ?? [];
  const own = OWN.exec(guest.image ?? '')?.[1];
  if (own) {
    const id = Number(own);
    return { image: null, found: templates.find((t) => t.id === id) ?? null, template: id };
  }
  const image = CLOUD_IMAGES[guest.image ?? DEFAULT_IMAGE] ?? CLOUD_IMAGES[DEFAULT_IMAGE]!;
  const found = templates.find((t) => t.name === image.name) ?? null;
  if (found) return { image, found, template: found.id };
  // Another template or guest can have the ID.
  const taken = new Set([
    ...templates.map((t) => t.id),
    ...Object.values(servers).flatMap((f) => f.guests.list?.map((g) => g.id) ?? []),
    ...TEMPLATE_IDS.filter((id) => id !== image.template),
  ]);
  let template = image.template;
  while (taken.has(template)) template++;
  return { image, found: null, template };
}
