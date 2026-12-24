import type { HoleState } from '../model/securityFacts.ts';
import type { PackageList } from './installedPackages.ts';
import type { MakerFix } from './makers.ts';
import { compareDeb } from './packageVersion.ts';

/** The kernel of a VM: what runs counts, not what is installed. Pure. */

type Answer = { state: HoleState; fixed?: string } | null;

const highest = (versions: string[]) => [...versions].sort(compareDeb).at(-1);

/** Debian: the version stands in /proc/version, “… Debian 6.12.43-1 (2025-08-27)”. */
export function debianKernel(
  list: PackageList,
): { version: string; ask: (fixed: string | undefined) => Answer } | null {
  // Its signed packages have a source of their own, but the list only knows `linux`.
  const installed = highest(
    list.packages
      .filter((p) => /^linux-image-\d/.test(p.name) && /^linux(?:-signed-\w+)?$/.test(p.source))
      .map((p) => p.version),
  );
  const running = /\bDebian (\d[\w.+~-]*)/.exec(list.kernel ?? '')?.[1];
  const version = running ?? installed;
  // Backports have other versions than the list.
  if (!version || version.includes('~bpo')) return null;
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
