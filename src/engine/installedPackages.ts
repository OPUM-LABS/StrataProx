// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { arr, num, obj, str, type Json } from './collector.ts';

/** The packages the collector read, by machine (the raw read, as they stay out of the projects). Pure. */

export interface InstalledPackage {
  name: string;
  version: string;
  /** What the makers' lists are about. */
  source: string;
  sourceVersion: string;
  /** `nodejs:18` of AlmaLinux and Rocky Linux. */
  module?: string;
  /** Who built it; only rpm tells. */
  vendor?: string;
}
export interface PackageList {
  /** Of a container; missing = the server itself. */
  id?: number;
  /** `debian`, `13`, `trixie`, as in /etc/os-release. */
  os: string;
  version: string;
  codename: string;
  kind: 'dpkg' | 'apk' | 'rpm' | null;
  docker: boolean;
  /** A container of Docker or Podman; `id` is the guest it runs in. */
  app?: { name: string; image: string };
  /** A VM; it has a kernel of its own: /proc/version and `uname -r`. */
  vm?: true;
  kernel?: string;
  uname?: string;
  /** Why a VM told nothing. */
  failed?: 'agent' | 'refused' | 'files' | 'late';
  /** Not all of its packages could be read. */
  cut?: true;
  /** Of the server: containers of Docker that were too many to read. */
  appsLeft?: number;
  packages: InstalledPackage[];
}

/** Names and versions go into the page and are compared, so only what they may consist of. */
const LINE =
  /^([A-Za-z0-9@_][\w.+@-]*) ([\w.+:~^-]+) ([A-Za-z0-9@_][\w.+@-]*) ([\w.+:~^-]+)(?: ([\w.+:~-]+) ([\w.,()+-]{1,64}))?$/;

const nameOf = (x: Json | undefined) =>
  str(x)
    .replace(/[^\w./:@+-]/g, '')
    .slice(0, 300);
const DEBIAN = new Map([
  ['12', 'bookworm'],
  ['13', 'trixie'],
  ['14', 'forky'],
]);
const FAILED = ['agent', 'refused', 'late'] as const;
const MAX_PACKAGES = 20_000;
/** Nobody has one package in more versions; each is compared with up to thousands of holes. */
const MAX_VERSIONS = 50;

/** What does not fit is not guessed at, but the list then counts as cut. */
function readPackages(text: string): { packages: InstalledPackage[]; cut: boolean } {
  const packages: InstalledPackage[] = [];
  const versions = new Map<string, number>();
  let cut = false;
  for (const l of text ? text.split('\n') : []) {
    const p = LINE.exec(l);
    // A name in rpm and one source can both have many.
    const keys = p ? [`n ${p[1]}`, `s ${p[3]} ${p[4]}`, `s ${p[3]}`] : [];
    const isNew = p && !versions.has(keys[1]!);
    if (
      !p ||
      packages.length >= MAX_PACKAGES ||
      (versions.get(keys[0]!) ?? 0) >= MAX_VERSIONS ||
      (isNew && (versions.get(keys[2]!) ?? 0) >= MAX_VERSIONS)
    ) {
      // Names a package manager gives to its own helpers, like `.build-deps`, are none.
      if (!/^\./.test(l)) cut = true;
      continue;
    }
    versions.set(keys[0]!, (versions.get(keys[0]!) ?? 0) + 1);
    if (isNew) {
      versions.set(keys[1]!, 1);
      versions.set(keys[2]!, (versions.get(keys[2]!) ?? 0) + 1);
    }
    packages.push({
      ...{ name: p[1]!, version: p[2]!, source: p[3]!, sourceVersion: p[4]! },
      ...(p[5] && p[5] !== '-' ? { module: p[5] } : {}),
      ...(p[6] ? { vendor: p[6] } : {}),
    });
  }
  return { packages, cut };
}

/** null = the collector was too old for it, or could not read them. */
export function packageLists(root: Record<string, Json>): PackageList[] | null {
  if (!Array.isArray(root.packages)) return null;
  // A database of rpm needs another program, so it comes apart.
  const keyOf = (m: Record<string, Json>) => `${num(m.id) ?? ''}/${str(m.app)}`;
  const rpm = new Map(
    arr(root.rpm)
      .map(obj)
      .map((m) => [keyOf(m), m] as const),
  );
  return arr(root.packages)
    .map(obj)
    .map((m) => {
      const more = m.kind ? undefined : rpm.get(keyOf(m));
      const kind = more ? 'rpm' : str(m.kind);
      const { packages, cut } = readPackages(str((more ?? m).list));
      return {
        ...(num(m.id) ? { id: num(m.id)! } : {}),
        os: str(m.ID).toLowerCase().slice(0, 64),
        version: str(m.VERSION_ID).slice(0, 64),
        // Images without a shell only tell the number.
        codename: (
          str(m.VERSION_CODENAME) ||
          (str(m.ID) === 'debian' ? (DEBIAN.get(str(m.VERSION_ID)) ?? '') : '')
        )
          .toLowerCase()
          .slice(0, 64),
        kind: kind === 'dpkg' || kind === 'apk' || kind === 'rpm' ? kind : null,
        docker: m.docker === true,
        ...(m.app
          ? { app: { name: nameOf(m.name) || str(m.app).slice(0, 12), image: nameOf(m.image) } }
          : {}),
        ...(m.vm === true
          ? {
              vm: true as const,
              kernel: str(m.kernel).slice(0, 400),
              uname: /^[\w.+~-]{1,100}$/.exec(str(m.uname))?.[0] ?? '',
            }
          : {}),
        ...(m.failed ? { failed: FAILED.find((f) => f === m.failed) ?? ('files' as const) } : {}),
        ...(num(m.appsLeft) ? { appsLeft: num(m.appsLeft)! } : {}),
        ...(cut || m.cut || more?.cut ? { cut: true as const } : {}),
        packages,
      };
    });
}
