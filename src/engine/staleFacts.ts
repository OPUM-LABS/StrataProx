// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProcessorHoles, Stale } from '../model/securityFacts.ts';
import { arr, num, obj, str, type Json } from './collector.ts';
import type { PackageList } from './installedPackages.ts';

/** What the raw read tells beyond the versions: what still runs, and the processor. Pure. */

export interface StaleFacts {
  server: Stale[];
  containers: Map<number, Stale[]>;
  vms: number[];
}

/** Names of services and files, as far as they may stand in a command. */
const plain = (x: Json) => str(x).replace(/[^\w.@:+-]/g, '').slice(0, 128); // prettier-ignore

/** null = the collector was too old for it. */
export function staleFacts(root: Record<string, Json>): StaleFacts | null {
  if (!Array.isArray(root.stale)) return null;
  const out: StaleFacts = { server: [], containers: new Map(), vms: [] };
  for (const x of arr(root.stale).map(obj)) {
    const id = num(x.id);
    const unit = plain(x.unit);
    const one = {
      // Signs that were taken out are missing in a command.
      unit: unit === str(x.unit) ? unit : `${unit}…`,
      files: arr(x.files).map(plain).filter(Boolean).slice(0, 8),
    };
    if (str(x.type) === 'vm' && id) out.vms.push(id);
    else if (id) out.containers.set(id, [...(out.containers.get(id) ?? []), one]);
    else if (one.unit) out.server.push(one);
  }
  return out;
}

/** Services a restart of their own would not help, or would do harm to. */
const NOT_ALONE =
  /^(?:systemd|init|dbus|user@|session-|getty|console-getty|container-getty|polkit)/;
export const canRestart = (s: Stale): boolean => !NOT_ALONE.test(s.unit) && !s.unit.endsWith('…');

export function processorHoles(
  root: Record<string, Json>,
  packages: PackageList | undefined,
): ProcessorHoles | undefined {
  const holes = obj(root.cpuHoles);
  if (!root.cpuHoles || !holes.list) return undefined;
  const open = Object.entries(obj(holes.list)).flatMap(([id, v]) => {
    const text = str(v).trim();
    return /^(?:KVM: )?Vulnerable/.test(text) && /^\w{1,64}$/.test(id)
      ? [{ id, text: text.slice(0, 200) }]
      : [];
  });
  const fields = JSON.stringify(obj(obj(root.system).cpu));
  const maker = /GenuineIntel/.test(fields) ? 'intel' : /AuthenticAMD/.test(fields) ? 'amd64' : '';
  // In a VM the server below looks after it.
  const virtual = /"Hypervisor vendor:?"/.test(fields);
  return {
    open,
    off: str(holes.mitigations).split(',').includes('off'),
    noMicrocode:
      !!maker &&
      !virtual &&
      !!packages &&
      packages.packages.length > 0 &&
      !packages.packages.some((p) => p.name === `${maker}-microcode`),
  };
}
