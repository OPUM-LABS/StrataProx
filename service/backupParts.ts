// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { BackupPart } from '../src/lib/backupTypes.ts';
import { OWN_CUSTOMER } from '../src/lib/rights.ts';
import type { Entry } from './backupFile.ts';
import { connectionsIn } from './projects.ts';

/**
 * What of the data folder belongs to which part of a backup. Left out on purpose: the ISOs and the
 * lists of known holes, which can be fetched again; the certificate StrataProx makes itself; the
 * setup code; the sign-ins, which the log has too; and what is only of a moment, as what servers without
 * Proxmox VE told (reading/): once taken over, it is in the project.
 */

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SERVER = /^[0-9a-f]{16}$/;
/** Half written, or set aside because it cannot be read. */
const LEFTOVER = /\.new$|\.damaged-/;

const jsonIn = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};
const namesIn = (dir: string) =>
  existsSync(dir) && statSync(dir).isDirectory() ? readdirSync(dir).sort() : [];

/** Every file under a folder of the data folder, except those in `skip`. */
function under(
  dataDir: string,
  at: string,
  skip: (path: string) => boolean = () => false,
): string[] {
  return namesIn(join(dataDir, at)).flatMap((n) => {
    const path = `${at}/${n}`;
    if (LEFTOVER.test(n) || skip(path)) return [];
    const s = statSync(join(dataDir, path), { throwIfNoEntry: false });
    // Neither a socket nor a pipe.
    return s?.isDirectory() ? under(dataDir, path, skip) : s?.isFile() ? [path] : [];
  });
}

interface CustomerFile {
  customers: { id: string }[];
  projects: Record<string, string>;
  servers: Record<string, string>;
}

/**
 * `path` in the data folder, or made here because only a part of a file goes in; `from` = it lies
 * somewhere else.
 */
export type Wanted = { path: string; data?: Buffer; from?: string };

/** The files of a backup. `only` = some projects, with their customers and connections. */
export function wantedFiles(
  dataDir: string,
  parts: readonly BackupPart[],
  only: ReadonlySet<string> | null = null,
): Wanted[] {
  const out: Wanted[] = [];
  const add = (...paths: string[]) =>
    out.push(...paths.filter((p) => existsSync(join(dataDir, p))).map((path) => ({ path })));
  const made = (path: string, value: unknown) =>
    out.push({ path, data: Buffer.from(`${JSON.stringify(value)}\n`) });

  const used = new Set(
    [...(only ?? [])].flatMap((id) => {
      const saved = jsonIn(join(dataDir, 'projects', `${id}.json`)) as { text?: unknown } | null;
      return typeof saved?.text === 'string' ? connectionsIn(saved.text) : [];
    }),
  );

  if (parts.includes('projects')) {
    if (!only) {
      add('customers.json', 'snippets.json');
      add(...under(dataDir, 'customer-logos'), ...under(dataDir, 'projects'));
    } else {
      const all = jsonIn(join(dataDir, 'customers.json')) as CustomerFile | null;
      const pick = (list: Record<string, string> = {}, ids: ReadonlySet<string>) =>
        Object.fromEntries(Object.entries(list).filter(([id]) => ids.has(id)));
      const projects = pick(all?.projects, only);
      const whose = new Set([OWN_CUSTOMER, ...Object.values(projects)]);
      if (all)
        made('customers.json', {
          version: 1,
          customers: all.customers.filter((c) => whose.has(c.id)),
          projects,
          servers: pick(all.servers, used),
        });
      add(...[...whose].map((c) => `customer-logos/${c}`));
      for (const id of only)
        if (ID.test(id)) add(`projects/${id}.json`, ...under(dataDir, `projects/history/${id}`));
    }
  }
  if (parts.includes('connections')) {
    if (!only) {
      add('servers.json', 'read_key', 'read_key.pub', ...under(dataDir, 'reads'));
      add(...namesIn(dataDir).filter((n) => /^security-accepted-[0-9a-f]{16}\.json$/.test(n)));
    } else {
      // Without the key: it opens every server that is connected, not only these.
      const list = jsonIn(join(dataDir, 'servers.json')) as { id: string }[] | null;
      made(
        'servers.json',
        (list ?? []).filter((s) => used.has(s.id)),
      );
      for (const id of used)
        if (SERVER.test(id))
          add(`reads/${id}.json`, ...under(dataDir, `reads/${id}`), `security-accepted-${id}.json`);
    }
  }
  if (parts.includes('people')) add('login.json', 'users.json');
  if (parts.includes('settings'))
    add(
      ...['settings.json', 'reads.json', 'mail.json', 'channels.json', 'branding.json'],
      ...['security.json', 'tls.crt', 'tls.key', 'backup.json'],
    );
  if (parts.includes('log')) add(...under(dataDir, 'journal'));
  if (parts.includes('deployments'))
    add(
      ...under(
        dataDir,
        'deploy',
        (p) => /^deploy\/[^/]+\/(iso|agent|askpass)$/.test(p) || /\/known-/.test(p),
      ),
    );
  return out;
}

/** Their contents, one after the other; one that is gone meanwhile is left out. */
export function* contents(dataDir: string, files: readonly Wanted[]): Generator<Entry> {
  for (const { path, data, from } of files) {
    if (data) {
      yield { path, data };
      continue;
    }
    try {
      yield { path, data: readFileSync(from ?? join(dataDir, path)) };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
}
