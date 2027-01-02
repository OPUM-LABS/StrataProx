// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { HoleState } from '../model/securityFacts.ts';
import type { PackageList } from './installedPackages.ts';
import type { MakerFix } from './makers.ts';
import { compareApk, compareDeb, compareRpm } from './packageVersion.ts';

/** The kernel of a VM: what runs counts, not what is installed. Pure. */

type Answer = { state: HoleState; fixed?: string } | null;

/** What a kernel is called that nobody has a list for. */
export const kernelName = (list: PackageList): string =>
  `linux ${/^Linux version (\d[\w.+~-]*)/.exec(list.kernel ?? '')?.[1] ?? list.uname ?? ''}`.trim();

const highest = (versions: string[]) => [...versions].sort(compareDeb).at(-1);

/**
 * Debian: the version stands at the end of /proc/version, “… #1 SMP Debian 6.12.43-1 (2025-08-27)”.
 * The compiler before it has one too: “(gcc-14 (Debian 14.2.0-19) 14.2.0 …”.
 */
export function debianKernel(
  list: PackageList,
): { version: string; ask: (fixed: string | undefined) => Answer } | null {
  // Its signed packages have a source of their own, but the list only knows `linux`.
  const installed = highest(
    list.packages
      .filter((p) => /^linux-image-\d/.test(p.name) && /^linux(?:-signed-\w+)?$/.test(p.source))
      .map((p) => p.version),
  );
  const running = /\) #\d*\s.*\bDebian (\d[\w.+:~-]*) \(/.exec(list.kernel ?? '')?.[1];
  // Another kernel than one of Debian says so itself.
  const version = running ?? (list.kernel?.trim() ? undefined : installed);
  // Backports and the kernels of the Raspberry Pi have other versions than the list.
  if (!version || /~bpo|[+~]rp[it]/.test(version)) return null;
  return {
    version,
    ask: (fixed) =>
      !fixed
        ? { state: 'waiting' }
        : compareDeb(version, fixed) >= 0
          ? null
          : installed && compareDeb(installed, fixed) >= 0
            ? { state: 'restart', fixed }
            : { state: 'update', fixed },
  };
}

const abiOf = (kernel: string) => /^\d+\.\d+\.\d+-\d+/.exec(kernel)?.[0];
/** From the list of Ubuntu; only plain ones, as it runs here. */
const PATTERN = /^(?:[\w.\\()|-]|\+){1,300}$/;

/** `6.8.0-35-generic`, the oldest first. */
export const ubuntuKernels = (list: PackageList): string[] =>
  list.packages
    .flatMap((p) => /^linux-image-(?:unsigned-)?(\d.*)$/.exec(p.name)?.[1] ?? [])
    .sort((a, b) => compareDeb(abiOf(a) ?? '0', abiOf(b) ?? '0'));

/** Name and version of the package of the kernel that runs, from `uname -r`; null = none of theirs. */
function packageOf(list: PackageList): { name: string; version: string } | null {
  const uname = list.uname ?? '';
  // `6.12.43-0-lts` is linux-lts 6.12.43-r0.
  if (list.os === 'alpine') {
    const m = /^(\d+(?:\.\d+)+)-(\d+)-([a-z][\w-]*)$/.exec(uname);
    return m && { name: `linux-${m[3]}`, version: `${m[1]}-r${m[2]}` };
  }
  // `6.4.0-150700.53.22-default` is kernel-default 6.4.0-150700.53.22.1: the last number is missing.
  if (/suse|^sle[sd]/.test(list.os)) {
    const m = /^(\d[\w.]*-\d[\d.]*)-([a-z]\w*)$/.exec(uname);
    const name = m && `kernel-${m[2]}`;
    const mine = list.packages.find((p) => p.name === name && p.version.startsWith(`0:${m![1]}.`));
    return mine ? { name: mine.name, version: mine.version } : null;
  }
  // `5.14.0-570.12.1.el9_6.x86_64`, with `+rt` or `+64k` for the special ones.
  const m = /^(\d[\w.~-]*\.(?:el|fc)\d+\w*(?:\.[\w.]+)?)\.(?:x86_64|aarch64|s390x|ppc64le)(?:\+([\w-]+))?$/.exec(uname); // prettier-ignore
  return m && { name: `kernel-${m[2] ? `${m[2]}-` : ''}core`, version: `0:${m[1]}` };
}

/**
 * Alpine and those with rpm: the version of the package stands in `uname -r`. null = it is none of
 * theirs, or it was not told.
 */
export function packagedKernel(
  list: PackageList,
): { name: string; version: string; ask: (fixed: string) => Answer } | null {
  const alpine = list.os === 'alpine';
  const compare = alpine ? compareApk : compareRpm;
  const { name, version } = packageOf(list) ?? {};
  const installed = list.packages.filter((p) => p.name === name);
  if (!name || !version || installed.length === 0) return null;
  // `dnf` and `zypper` never take the running one away, so another one is not of the maker.
  if (!alpine && !installed.some((p) => compareRpm(p.version, version) === 0)) return null;
  return {
    name,
    version,
    ask: (fixed) =>
      compare(version, fixed) >= 0
        ? null
        : { state: installed.some((p) => compare(p.version, fixed) >= 0) ? 'restart' : 'update', fixed }, // prettier-ignore
  };
}

/** Ubuntu: a notice names the kernels it is about by a pattern for `uname -r`. */
export function ubuntuKernel(list: PackageList, fix: MakerFix): Answer {
  const kernels = ubuntuKernels(list);
  // Not told which one runs: then the newest that is installed.
  const name = list.uname || kernels.at(-1);
  const running = abiOf(name ?? '');
  if (!name || !running || !fix.kernel || !PATTERN.test(fix.kernel)) return null;
  const about = new RegExp(fix.kernel);
  if (!about.test(name)) return null;
  const has = (abi: string) => compareDeb(`0:${abi}`, fix.fixed) >= 0;
  if (has(running)) return null;
  const ready = kernels.some((k) => about.test(k) && has(abiOf(k) ?? '0'));
  const state = ready ? 'restart' : fix.pro ? 'pro' : 'update';
  return { state, fixed: fix.fixed.replace(/^0:/, '') };
}
