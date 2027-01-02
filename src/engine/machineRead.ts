// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Json } from './collector.ts';

/**
 * What the script for Linux machines printed (engine/machineScript.ts), in the form the collector
 * gives for a server, so that everything after it can be the same. Pure.
 *
 * A heading begins with \x01, every line of a file with a blank. Nothing a container holds can
 * therefore pass for a heading.
 */

type Root = Record<string, Json>;
interface Part {
  name: string;
  arg: string;
  lines: string[];
}
const MAX_PACKAGES = 20_000;

function partsOf(text: string): Part[] {
  const parts: Part[] = [];
  for (const line of text.split('\n')) {
    const m = /^\x01(\S+) ?(.*)$/.exec(line); // eslint-disable-line no-control-regex
    if (m) parts.push({ name: m[1]!, arg: m[2]!, lines: [] });
    else if (line.startsWith(' ')) parts.at(-1)?.lines.push(line.slice(1));
  }
  return parts;
}

/** `name version source sourceVersion`, as the collector writes it. */
function debPackages(lines: readonly string[], single: boolean): string[] {
  const out: string[] = [];
  let p: Record<string, string> = {};
  const done = () => {
    if (p.Package && p.Version && (single || / installed$/.test(p.Status ?? ''))) {
      const [, name, version] = /^(\S+)(?: \((\S+)\))?/.exec(p.Source ?? '') ?? [];
      // Built anew for one kind of processor: the source is the same.
      out.push([p.Package, p.Version, name ?? p.Package, version ?? p.Version.replace(/\+b\d+$/, '')].join(' ')); // prettier-ignore
    }
    p = {};
  };
  for (const l of lines) {
    const [, key, value] = /^(Package|Status|Version|Source): (.*)$/.exec(l) ?? [];
    if (key === 'Package') done();
    if (key) p[key] = value!;
  }
  done();
  return out;
}

function apkPackages(lines: readonly string[]): string[] {
  const out: string[] = [];
  let p: Record<string, string> = {};
  const done = () => {
    if (p.P && p.V) out.push([p.P, p.V, p.o ?? p.P, p.V].join(' '));
    p = {};
  };
  for (const l of lines) {
    const [, key, value] = /^([PVo]):(.*)$/.exec(l) ?? [];
    if (key === 'P') done();
    if (key) p[key] = value!;
  }
  done();
  return out;
}

const rpmPackages = (lines: readonly string[]): string[] =>
  lines.flatMap((l) => {
    const [name, version, source, module, vendor] = l.split('\t');
    // The keys of the makers are in the same list.
    if (!name || !version || !source?.endsWith('.rpm')) return [];
    const none = (x: string | undefined) => (!x || x === '(none)' ? '-' : x);
    const stream = none(module).split(':').slice(0, 2).join(':');
    const maker = none(vendor).replace(/ /g, '_').replace(/[^\w.,()+-]/g, '').slice(0, 64) || '-'; // prettier-ignore
    return [[name, version, source.split('-').slice(0, -2).join('-'), version, stream, maker].join(' ')]; // prettier-ignore
  });

const osOf = (lines: readonly string[]) =>
  Object.fromEntries(
    lines.flatMap((l) => {
      const m = /^(ID|VERSION_ID|VERSION_CODENAME)=["']?(.*?)["']?\s*$/.exec(l);
      return m ? [[m[1]!, m[2]!]] : [];
    }),
  );

/** The parts of one machine or container. */
function machineOf(parts: readonly Part[]) {
  const lines = (name: string) => parts.find((p) => p.name === name)?.lines ?? [];
  const has = (name: string) => parts.some((p) => p.name === name);
  const kind = (['dpkg', 'single', 'apk', 'rpm'] as const).find(has);
  const all =
    kind === undefined
      ? []
      : kind === 'apk'
        ? apkPackages(lines('apk'))
        : kind === 'rpm'
          ? rpmPackages(lines('rpm'))
          : debPackages(lines(kind), kind === 'single');
  const cut = all.length > MAX_PACKAGES || has('cut');
  return {
    about: {
      ...osOf(lines('os')),
      ...(kind ? { kind: kind === 'single' ? 'dpkg' : kind } : {}),
      ...(cut ? { cut: true } : {}),
      ...(has('late') ? { failed: 'late' } : {}),
    },
    list: all.slice(0, MAX_PACKAGES).sort().join('\n'),
    first: (name: string) => (lines(name).find((l) => l.trim()) ?? '').trim(),
    lines,
    has,
  };
}

/** Services that still run from replaced files; what runs in a container has its own update. */
function staleOf(old: readonly string[], units: readonly string[]) {
  const files = new Map<string, Set<string>>();
  for (const l of old) {
    const m = /^(\d+) (.+)$/.exec(l);
    if (m) files.set(m[1]!, (files.get(m[1]!) ?? new Set()).add(m[2]!));
  }
  const by = new Map<string, Set<string>>();
  for (const l of units) {
    const m = /^(\d+) ([^\t]*)\t(.*)$/.exec(l);
    const mine = m && files.get(m[1]!);
    if (!mine || /\/docker[-/]|libpod|kubepods|\/lxc[./]|\/machine\.slice/.test(m[2]!)) continue;
    const unit = [...m[2]!.matchAll(/([^/]+)\.(?:service|scope|socket)(?=\/|$)/g)].at(-1)?.[1] ?? m[3]!; // prettier-ignore
    if (!unit) continue;
    const all = by.get(unit) ?? new Set();
    for (const f of mine) if (all.size < 8) all.add(f);
    by.set(unit, all);
  }
  return [...by].map(([unit, all]) => ({ unit, files: [...all].sort() })).slice(0, 2000);
}

/** null = it is not what the script prints, or its end is missing. */
export function machineRead(text: string, at: string): Root | null {
  const parts = partsOf(text);
  if (parts[0]?.name !== 'host' || parts.at(-1)?.name !== 'end') return null;
  const firstApp = parts.findIndex((p) => p.name === 'app');
  const own = machineOf(firstApp < 0 ? parts : parts.slice(0, firstApp));
  const count = (name: string) => Number(parts.find((p) => p.name === name)?.arg) || 0;

  const apps: Part[][] = [];
  for (const p of firstApp < 0 ? [] : parts.slice(firstApp))
    if (p.name === 'app') apps.push([p]);
    else if (!['silent', 'left', 'others', 'end'].includes(p.name)) apps.at(-1)!.push(p);

  const uname = own.first('uname');
  const inside = own.has('inside');
  const virtual = own.lines('processor').includes('hypervisor');
  const { kind, ...about } = own.about as Root;
  const packages: Root[] = [
    {
      ...about,
      ...(kind === 'rpm' ? {} : { kind, list: own.list }),
      // It has a kernel of its own, like a VM.
      ...(inside ? {} : { vm: true, kernel: own.first('kernel').slice(0, 400), uname }),
      // One of the two is there, but does not answer.
      ...(own.has('silent') || parts.some((p) => p.name === 'silent') ? { docker: true } : {}),
      ...(count('left') > 0 ? { appsLeft: count('left') } : {}),
    },
    ...apps.map((mine) => {
      const m = machineOf(mine);
      const [name = '', image = ''] = (mine[0]!.lines[0] ?? '').split(' ');
      return {
        ...m.about,
        ...{ app: mine[0]!.arg.slice(0, 12), name: name.replace(/^\//, ''), image, list: m.list },
      };
    }),
  ];
  const holes = Object.fromEntries(
    own.lines('cpu').flatMap((l) => {
      const m = /^(\w+) (.+)$/.exec(l);
      return m ? [[m[1]!, m[2]!]] : [];
    }),
  );
  return {
    strataprox: 'machine',
    version: 1,
    collectedAt: at,
    system: {
      hostname: own.first('host').slice(0, 253),
      kernel: uname,
      cpu: { vendor: own.first('processor').replace(/^vendor_id\s*:\s*/, '') },
    },
    macs: own.lines('macs').filter((m) => /^[0-9a-f]{2}(?::[0-9a-f]{2}){5}$/i.test(m)),
    packages,
    ...(kind === 'rpm' ? { rpm: [{ list: own.list }] } : {}),
    stale: staleOf(own.lines('old'), own.lines('units')),
    // In a VM or a container the machine below looks after the processor.
    ...(own.has('cpu') && !virtual && !inside
      ? { cpuHoles: { list: holes, mitigations: own.first('mitigations') } }
      : {}),
    ...(count('others') > 0 ? { appsOther: count('others') } : {}),
  };
}
