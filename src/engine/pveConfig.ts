// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Readers for the configuration files of Proxmox VE and Corosync. Pure text in, data out. */

/** A section of a Proxmox VE configuration file: `type: id` and its indented options. */
export interface Section {
  type: string;
  id: string;
  props: Record<string, string>;
}

export function parseSections(text: string): Section[] {
  const out: Section[] = [];
  for (const line of text.split('\n')) {
    const head = /^([A-Za-z][\w-]*):\s*(\S+)\s*$/.exec(line);
    const prop = /^\s+([\w-]+)(?:\s+(.*?))?\s*$/.exec(line);
    if (head) out.push({ type: head[1]!, id: head[2]!, props: {} });
    else if (prop && out.length > 0) out.at(-1)!.props[prop[1]!] = prop[2] ?? '1';
  }
  return out;
}

export interface Block {
  name: string;
  props: Record<string, string>;
  blocks: Block[];
}

/** corosync.conf: `name { key: value … }`, nested. */
export function parseCorosync(text: string): Block {
  const root: Block = { name: '', props: {}, blocks: [] };
  const stack = [root];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const open = /^(\w+)\s*\{$/.exec(line);
    const prop = /^([\w.]+)\s*:\s*(.*)$/.exec(line);
    if (open) {
      const block = { name: open[1]!, props: {}, blocks: [] };
      stack.at(-1)!.blocks.push(block);
      stack.push(block);
    } else if (line === '}' && stack.length > 1) stack.pop();
    else if (prop && !line.startsWith('#')) stack.at(-1)!.props[prop[1]!] = prop[2]!.trim();
  }
  return root;
}
export const child = (b: Block | undefined, name: string) => b?.blocks.find((x) => x.name === name);

/** `files()` of the collector: each file after a `# path` line. */
export function splitFiles(text: string): { path: string; body: string }[] {
  return text
    .split(/^# (?=\/etc\/pve\/)/m)
    .slice(1)
    .map((part) => {
      const end = part.indexOf('\n');
      return { path: part.slice(0, end), body: part.slice(end + 1) };
    });
}

export interface MountedFolder {
  host: string;
  guest: string;
  /** An `lxc.mount.entry`, which can hold further file systems. */
  nested: boolean;
  /** Without the folder on the server the container starts all the same. */
  optional: boolean;
}

/** Folders of the server in a container's configuration, without its volumes and devices. */
export function mountedFolders(body: string): MountedFolder[] {
  const own = (host: string) => host.startsWith('/') && !/^\/(dev|sys|proc)\//.test(host);
  return [
    ...[...body.matchAll(/^mp\d+:\s*(.*)$/gm)].map((m) => ({
      host: m[1]!.split(',')[0]!,
      guest: options(m[1]!).mp ?? '',
      nested: false,
      optional: false,
    })),
    // `lxc.mount.entry: /pool/media srv/media none rbind,create=dir`, the path in the container
    // without its first slash.
    ...[...body.matchAll(/^lxc\.mount\.entry:\s*(\S+)\s+(\S+)(?:\s+\S+\s+(\S+))?/gm)].map((m) => ({
      host: m[1]!,
      guest: `/${m[2]!.replace(/^\//, '')}`,
      nested: true,
      optional: (m[3] ?? '').split(',').includes('optional'),
    })),
  ].filter((f) => own(f.host));
}

export const options = (v: string): Record<string, string> =>
  Object.fromEntries(
    v.split(',').flatMap((p) => {
      const i = p.indexOf('=');
      return i > 0 ? [[p.slice(0, i).trim(), p.slice(i + 1).trim()]] : [];
    }),
  );
