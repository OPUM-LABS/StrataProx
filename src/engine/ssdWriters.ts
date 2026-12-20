import type { Messages } from '../i18n/messages.ts';
import type { DiskWear, ServerDisk, ServerFacts, SsdWriter } from '../model/serverFacts.ts';

/**
 * What wrote to an SSD since the server's last restart (PLAN.md v1.46): the kernel counts the
 * writes of every service, VM and container (cgroup v2, `io.stat`). Pure.
 */

/** Less than this share of all writes goes into "everything else". */
const MIN_SHARE = 0.01;
const MOST = 8;

function writer(group: string, written: number): SsdWriter | null {
  const [slice = '', ...rest] = group.split('/');
  const unit = rest.join('/');
  const id = Number(/^(\d+)(\.scope)?$/.exec(unit)?.[1]);
  if (slice === 'qemu.slice' && id) return { kind: 'vm', name: String(id), written };
  if (slice === 'lxc' && id) return { kind: 'container', name: String(id), written };
  if (slice !== 'system.slice' || !unit) return null;
  if (unit === 'pvescheduler.service') return { kind: 'backup', name: '', written };
  if (unit === 'systemd-journald.service') return { kind: 'log', name: '', written };
  // systemd writes a dash as \x2d.
  const name = unit.replace(/\.(service|scope|slice)$/, '').replace(/\\x2d/g, '-');
  return { kind: 'service', name: name.replace(/^(docker)-[0-9a-f]{12,}$/, '$1'), written };
}

/**
 * The largest writers of one SSD, the rest of the counted ones together as `other`;
 * undefined = not read. `groups` maps a cgroup to its bytes; a slice includes its children,
 * also those that are gone by now.
 */
export function readWriters(groups: unknown, recent: DiskWear['recent']): SsdWriter[] | undefined {
  if (!groups || typeof groups !== 'object' || Array.isArray(groups) || !recent?.written)
    return undefined;
  const entries = Object.entries(groups as Record<string, unknown>).filter(
    (e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0,
  );
  const total = entries.filter(([g]) => !g.includes('/')).reduce((sum, [, n]) => sum + n, 0);
  const named = entries
    .flatMap(([g, n]) => {
      // Whoever logged in: not by user, but all together.
      if (g === 'user.slice') return [{ kind: 'user' as const, name: '', written: n }];
      const w = writer(g, n);
      return w ? [w] : [];
    })
    .filter((w) => w.written >= recent.written * MIN_SHARE)
    .sort((a, b) => b.written - a.written)
    .slice(0, MOST)
    .map((w) => ({ ...w, name: w.name.slice(0, 128) }));
  const other = total - named.reduce((sum, w) => sum + w.written, 0);
  return other > 0 ? [...named, { kind: 'other', name: '', written: other }] : named;
}

export interface WriterShare {
  kind: SsdWriter['kind'] | 'rest';
  label: string;
  /** Of all that was written to the SSD, in percent. */
  percent: number;
  bytesPerDay: number;
}

type Texts = Messages['storage']['step']['ssdWear']['writers'];

/**
 * The writers with their names, and what the kernel assigns to nobody; empty = not known or
 * less than a day since the restart.
 */
export function writerShares(
  disk: ServerDisk,
  host: string,
  servers: readonly ServerFacts[],
  t: Texts,
): WriterShare[] {
  const recent = disk.wear?.recent;
  if (!disk.writers || !recent?.written || recent.hours < 24) return [];
  const guests = servers.flatMap((s) => s.guests.list ?? []);
  const guest = (id: string) => {
    const same = guests.filter((g) => String(g.id) === id);
    return (same.find((g) => g.node === host) ?? same[0])?.name;
  };
  const share = (kind: WriterShare['kind'], label: string, written: number): WriterShare => ({
    kind,
    label,
    percent: (written / recent.written) * 100,
    bytesPerDay: (written / recent.hours) * 24,
  });
  const list = disk.writers.map(({ kind, name, written }) =>
    share(
      kind,
      kind === 'vm' || kind === 'container'
        ? t[kind](guest(name) ? `${guest(name)} (${name})` : name)
        : kind === 'service'
          ? t.service(name)
          : t[kind],
      written,
    ),
  );
  const rest = recent.written - disk.writers.reduce((sum, w) => sum + w.written, 0);
  return rest >= recent.written * MIN_SHARE ? [...list, share('rest', t.rest, rest)] : list;
}

/** Those worth a look, for a sentence. */
export const mainWriters = (shares: readonly WriterShare[]) =>
  shares.filter((w) => w.percent >= 10 && w.kind !== 'rest' && w.kind !== 'other').slice(0, 3);
