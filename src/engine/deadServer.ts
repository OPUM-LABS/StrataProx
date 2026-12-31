import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { LiveGuest } from '../model/serverFacts.ts';

/**
 * What only a dead server has: storages on disks of its own, with guests on them. The installation
 * erases the disks it is given and the cluster forgets the folder with the configuration of its
 * guests, so both are kept first and brought back at the end. Pure.
 */

export interface OwnStorage {
  id: string;
  /** Its ZFS pool; null = LVM or a directory. */
  pool: string | null;
  /** On the boot disks, which the installation erases. */
  system: boolean;
  /** The guests with a disk on it; null = the servers were not read. */
  guests: readonly LiveGuest[] | null;
}

/** Where the configuration of its guests waits, on a server that stays. */
export const keptConfig = (host: string): string => `/root/${host}-guests`;
/** The pool of the old boot disks beside the new one, which has the same name. */
const OLD_SYSTEM = 'rpool-old';

const calledOf = (g: LiveGuest) => (g.name ? `${g.name} (${g.id})` : String(g.id));
const dirOf = (g: LiveGuest) => (g.type === 'vm' ? 'qemu-server' : 'lxc');
const toolOf = (g: LiveGuest) => (g.type === 'vm' ? 'qm' : 'pct');
const names = (s: OwnStorage) => s.guests?.map(calledOf).join(', ') ?? '';

/** A copy of the configuration, looked at before the folder goes. */
export function keepConfigCommands(host: string, own: readonly OwnStorage[], locale: Locale) {
  const x = MESSAGES[locale].engine.change.repair;
  const kept = keptConfig(host);
  const from = `/etc/pve/nodes/${host}`;
  const files = guestsOf(own).map((g) => `${g.id}.conf`);
  return {
    copy: [
      `mkdir -p ${kept} && cp -r ${from}/qemu-server ${from}/lxc ${kept}/   ${x.keepConfig}`,
      `ls ${kept}/qemu-server ${kept}/lxc   ${files.length > 0 ? x.keepLook(files.join(', ')) : x.keepLookAny}`,
    ],
    remove: `test -d ${kept}/qemu-server && rm -r ${from}   ${x.leftovers}`,
  };
}

/** All of them, each once. */
const guestsOf = (own: readonly OwnStorage[]): LiveGuest[] => [
  ...new Map(own.flatMap((s) => s.guests ?? []).map((g) => [g.id, g])).values(),
];

export function keepDisks(host: string, own: readonly OwnStorage[], locale: Locale) {
  const x = MESSAGES[locale].engine.change.repair;
  const ids = (list: readonly OwnStorage[]) => list.map((s) => s.id).join(', ');
  const [system, data] = [own.filter((s) => s.system), own.filter((s) => !s.system)];
  return {
    title: x.disksTitle(host),
    detail: [
      x.disksDetail,
      data.length > 0 && x.disksData(ids(data)),
      system.length > 0 && x.disksSystem(ids(system)),
    ]
      .filter(Boolean)
      .join(' '),
    commands: own.map((s) => `# ${s.id}: ${names(s) || x.disksGuests(host)}`),
  };
}

/** The pools again, and with them the guests that were nowhere else. */
export function bringBack(host: string, stays: string, own: readonly OwnStorage[], locale: Locale) {
  const x = MESSAGES[locale].engine.change.repair;
  const kept = keptConfig(host);
  const guests = guestsOf(own);
  const read = own.every((s) => s.guests !== null);
  const [system, data] = [own.filter((s) => s.system), own.filter((s) => !s.system)];
  const oldSystem = system.filter((s) => s.pool !== null);
  const copies = oldSystem.flatMap((s) =>
    s.guests === null ? ['<VMID>'] : s.guests.map((g) => String(g.id)),
  );
  const move = (id: string) =>
    `for d in $(zfs list -H -o name -r ${OLD_SYSTEM}/data | grep -E -- '-${id}-'); do zfs send $d | zfs recv rpool/data/\${d##*/}; done`;
  return {
    title: x.backTitle(host),
    detail: x.backDetail,
    commands: [
      x.onHost(host),
      ...(own.some((s) => s.pool !== null) ? [`zpool import   ${x.importList}`] : []),
      ...data.flatMap((s) =>
        s.pool === null
          ? [`lsblk -f   ${x.importOther(s.id)}`]
          : [`zpool import -f ${s.pool}   ${x.importPool}`, `zpool status ${s.pool}`],
      ),
      ...system.filter((s) => s.pool === null).map((s) => `lsblk -f   ${x.importOther(s.id)}`),
      ...(oldSystem.length > 0
        ? [
            `zpool import -f -N <POOL-ID> ${OLD_SYSTEM}   ${x.importSystem}`,
            ...copies.map(move),
            `zpool export ${OLD_SYSTEM}   ${x.exportSystem}`,
          ]
        : []),
      ...own.map((s) => `pvesm status --storage ${s.id}   ${x.storageActive}`),
      MESSAGES[locale].engine.change.shared.onHost(stays),
      ...(read
        ? guests.map(
            (g) =>
              `cp ${kept}/${dirOf(g)}/${g.id}.conf /etc/pve/nodes/${host}/${dirOf(g)}/${g.name ? `   # ${g.name}` : ''}`,
          )
        : [
            `cp ${kept}/qemu-server/<VMID>.conf /etc/pve/nodes/${host}/qemu-server/   ${x.guestsMove}`,
            `cp ${kept}/lxc/<CTID>.conf /etc/pve/nodes/${host}/lxc/`,
          ]),
      MESSAGES[locale].engine.change.shared.onHost(host),
      ...(read
        ? guests.map((g) =>
            g.running ? `${toolOf(g)} start ${g.id}` : `# ${x.wasOff(calledOf(g))}`,
          )
        : [`qm start <VMID>; pct start <CTID>`]),
    ],
  };
}

/** Those that were started elsewhere, on their server again; HA moves its own. */
export function goHome(
  host: string,
  from: string,
  guests: readonly LiveGuest[] | null,
  templates: readonly { id: number; name: string }[],
  replicated: boolean,
  locale: Locale,
) {
  const x = MESSAGES[locale].engine.change.repair;
  const disks = replicated ? ' --with-local-disks' : '';
  return {
    title: x.homeTitle(host),
    detail: x.homeDetail(host),
    commands: [
      MESSAGES[locale].engine.change.shared.onHost(from),
      ...(guests === null
        ? [
            `qm migrate <VMID> ${host} --online${disks}   ${x.guestsMove}`,
            `pct migrate <CTID> ${host} --restart`,
          ]
        : guests.map((g) => {
            const how = g.type === 'vm' ? ` --online${disks}` : ' --restart';
            return `${toolOf(g)} migrate ${g.id} ${host}${g.running ? how : ''}${g.name ? `   # ${g.name}` : ''}`;
          })),
      ...templates.map((x) => `qm migrate ${x.id} ${host}   # ${MESSAGES[locale].engine.change.names.template(x.name)}`), // prettier-ignore
    ],
  };
}
