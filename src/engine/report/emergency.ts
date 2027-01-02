// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { indexOfKey } from '../../model/switches.ts';
import { movedUnread } from '../moves.ts';
import { firewallPlan } from '../firewall.ts';
import { hasTwoControllers } from '../../model/nasControllers.ts';
import { answerOf } from '../confirm.ts';
import { formatTb } from '../cephCapacity.ts';
import { notThere } from '../notThere.ts';
import { powerProof } from '../asRead.ts';
import { plannedOnly } from './state.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { liveGuests } from '../guestCompare.ts';
import { guestCover } from '../guestCover.ts';
import { livedOn, wereOn } from '../deadServer.ts';
import { offNow } from '../serverState.ts';
import { withoutRoom, serverLoss } from '../serverLoss.ts';
import { dataPools } from '../poolRepair.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { afterLoss, hasCeph, holdsDisks, planStorages } from '../../model/extraStorage.ts';
import { isRouterDevice, routerOf } from '../../model/router.ts';
import { HELPERS, type HelpPlace, type ProjectConfig } from '../../model/schema.ts';
import { hasBackup } from '../../model/backupTargets.ts';
import { deviceName, nameableDevices } from '../../model/naming.ts';
import { deviceLabel } from '../deviceList.ts';
import { planDevices } from '../addressPlan.ts';
import { allNodes, roleIp } from '../networkRenderer.ts';
import { realPorts } from '../oobPlan.ts';
import {
  noRemote,
  heading,
  list,
  note,
  someHa,
  steps,
  table,
  text,
  type Context,
} from './context.ts';
import type { Block, Rich } from './model.ts';
import { backupTimes, weakPoints } from '../slowness.ts';
import { guestOrder, startOrder } from '../services.ts';
import { serviceTable } from './services.ts';

/**
 * The emergency sheet: one or two pages to print and hang up next to the servers. It is read by
 * someone in a hurry, so it holds only what helps then: where to sign in, what to look at, what
 * to do for each failure, and the order for switching everything off and on. The order follows
 * the Proxmox VE documentation (“Shutdown Proxmox VE + Ceph HCI Cluster”, “Cluster Cold Start”).
 */

const BLANK = '\u00a0';
const NAMES = 12;
/** So many weak points in a case of the sheet. */
const WEAK = 5;
const some = (names: readonly string[]) =>
  names.length > NAMES
    ? `${names.slice(0, NAMES).join(', ')} … (+${names.length - NAMES})`
    : names.join(', ');

/** A table to write in: every column gets the same room. */
const fillIn = (b: Block): Block => (b.kind === 'table' ? { ...b, even: true } : b);

const texts = ({ locale }: Context) => MESSAGES[locale].engine.report.emergency;
const isCluster = ({ plan }: Context) => plan.derived.isCluster;
const withHa = (c: Context) => isCluster(c) && c.config.cluster.haRequired;

/** Ceph monitors: the plan puts them on the first three servers; of a running cluster nobody read them. */
function withoutMonitor({ config, imported }: Context): string[] | null {
  const nodes = allNodes(config);
  if (nodes.length <= 3) return [];
  return imported ? null : nodes.slice(3).map((n) => n.hostname);
}

const hasZfs = (config: ProjectConfig) =>
  config.storage.bootDisk === 'zfs-mirror' ||
  planStorages(config).some((p) => p.kind === 'zfs-replication' || p.kind === 'local-zfs');

export function first(c: Context): Block[] {
  const t = texts(c).first;
  const { config, plan } = c;
  const ceph = hasCeph(config);
  const zfs = hasZfs(config);
  // One that has lost a disk already says so every time.
  const sick = dataPools(Object.values(currentReads(c.project.servers ?? {}))).filter((p) => p.well === false).map((p) => `${p.name} (${p.host})`); // prettier-ignore
  // Nobody said which networks: then Proxmox VE lets in the one the servers are in.
  const from = answerOf(config, 'firewall') === 'yes' ? firewallPlan(config, plan, c.locale).adminSources : []; // prettier-ignore
  const good: [string, string][] = [
    ...(isCluster(c) ? [['pvecm status', t.quorate] as [string, string]] : []),
    ...(withHa(c) ? [['ha-manager status', t.ha] as [string, string]] : []),
    ...(ceph ? [['ceph -s', t.ceph] as [string, string]] : []),
    ...(zfs
      ? [
          ['zpool status -x', sick.length > 0 ? t.zfsSick(sick.join(', ')) : t.zfs] as [
            string,
            string,
          ],
        ]
      : []),
    ['pvesm status', t.storages],
  ];
  return [
    text(isCluster(c) ? t.intro : t.introSingle),
    // Whoever tries from the wrong place looks for a failure that is none.
    ...(from.length > 0 ? [text(t.from(from.join(', ')))] : []),
    table(
      t.head,
      good.map(([cmd, ok]) => [[{ text: cmd, code: true }], ok]),
    ),
    heading(2, t.dontTitle),
    list([
      ...(isCluster(c) ? [t.servers(plan.derived.survives)] : []),
      ceph ? t.disksCeph : t.disks,
      ...(plan.derived.hasBackup ? [noBackupServer(c) ? t.noBackups : t.restore] : []),
    ]),
  ];
}

/** The backup server of the design is not there yet, so there is no backup of anybody (round 31). */
const noBackupServer = ({ config, plan, project, running }: Context): boolean =>
  running && notThere(config, plan, project.servers ?? {}).backupServer;

/** What was entered, and room to write for the rest. */
export function contacts(c: Context): Block[] {
  const t = texts(c).contacts;
  const { config, plan } = c;
  const { people = {}, others = [], places = {} } = config.report.help ?? {};
  const said = (text = '') => text.trim() || BLANK;
  const place = (id: HelpPlace) => [t.places[id], said(places[id])];
  return [
    fillIn(
      table(t.head, [
        ...HELPERS.map((h) => [t.people[h], said(people[h]?.name), said(people[h]?.phone)]),
        ...others
          .filter((o) => o.name.trim() || o.phone.trim())
          .map((o) => [said(o.role), said(o.name), said(o.phone)]),
      ]),
    ),
    fillIn(
      table(t.placesHead, [
        place('passwords'),
        ...(plan.derived.usesPbs && config.backup.encrypt ? [place('backupKey')] : []),
        place('spare'),
        place('strataprox'),
      ]),
    ),
    ...(places.strataprox?.trim() ? [text(t.strataproxLost)] : []),
  ];
}

export const services = (c: Context): Block[] => serviceTable(c, true);

export function addresses(c: Context): Block[] {
  const t = texts(c).addresses;
  const { config, plan, project, locale, running } = c;
  // Of a running cluster only what was read or entered.
  const bmc = realPorts(config, locale);
  const link = (address: string, port: number): Rich => [
    { text: `https://${address}:${port}`, href: `https://${address}:${port}` },
  ];
  const facts = (index: number) => (project.servers ?? {})[String(index)];
  const devices = planDevices(config, plan, locale).filter((d) => d.address);
  /** Nobody looks for one in an emergency that no server uses. */
  const missing = running ? notThere(config, plan, project.servers ?? {}) : null;
  const gone = [...(missing?.storages ?? [])];
  // The sheet sends somebody to the switches and the router: it has to say where they are (round 32).
  const ways = [
    ...bmc.filter((p) => indexOfKey(p.id) !== null && !devices.some((d) => d.address === p.address)).map((p) => [[{ text: p.device, bold: true }], p.address ?? BLANK]), // prettier-ignore
    ...(devices.some((d) => d.address === config.network.addressing.gateway) ? [] : [[[{ text: MESSAGES[locale].engine.network.ipPlan.gateway, bold: true }], config.network.addressing.gateway]]), // prettier-ignore
  ];
  return [
    table(
      t.head,
      allNodes(config).map((n) => {
        const f = facts(n.index);
        const ip = f?.management?.cidr.split('/')[0] ?? roleIp(plan, 'management', n);
        const port = bmc.find((p) => p.cabled && p.device === n.hostname && p.address);
        return [
          [{ text: f?.host || n.hostname, bold: true }],
          ip ? link(ip, 8006) : BLANK,
          port?.address ?? BLANK,
          f?.hardware.serial || BLANK,
        ];
      }),
    ),
    ...(devices.length + ways.length
      ? [
          table(t.othersHead, [
            ...ways,
            ...devices.map((d) => [
              [{ text: d.label, bold: true }, ...(gone.some((id) => d.label.endsWith(` ${id}`)) || (d.ref.kind === 'pbs' && missing?.backupServer) ? [{ text: ` (${MESSAGES[locale].engine.network.ipPlan.storageNotThere})` }] : [])], // prettier-ignore
              d.ref.kind === 'pbs' ? link(d.address, 8007) : d.address,
            ]),
          ]),
        ]
      : []),
    text(keysOnly(c) ? t.loginKeys : t.login),
  ];
}

/** Nobody gets in with the password from the safe: as read, else as designed. */
const keysOnly = ({ config, project }: Context): boolean => {
  const said = Object.values(currentReads(project.servers ?? {})).flatMap((f) => f.setup?.sshPasswords ?? []); // prettier-ignore
  return said.length > 0 ? said.every((x) => !x) : config.security.sshKeysOnly;
};

/** Whether the loss of any server leaves a guest that somebody has to start by hand; true where no read tells. */
function someByHand({ config, project }: Context): boolean {
  const servers = project.servers ?? {};
  if (!liveGuests(currentReads(servers), allNodes(config).length)) return true;
  return allNodes(config).some((n) => serverLoss(config, project.guests ?? [], livedOn(config, servers, n.index) ?? []).byHand.length > 0); // prettier-ignore
}

/** Of each server, by name: who does not come back without it, and who of them has no backup. */
function lostWith(c: Context): string[] {
  const t = texts(c).cases;
  const { config, project } = c;
  const servers = project.servers ?? {};
  if (!liveGuests(currentReads(servers), allNodes(config).length)) return [];
  const cover = guestCover(config, servers, c.now, project);
  const members = Object.values(currentReads(servers)).toSorted((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]?.cluster?.nodes ?? []; // prettier-ignore
  /** Another folder and another command hold for a container: on paper nobody can look it up. */
  const name = (g: { id: number; name: string }) => {
    const box = c.live?.guests.some((x) => x.id === g.id && x.type === 'container') || (c.project.guests ?? []).some((x) => x.id === g.id && x.kind === 'container'); // prettier-ignore
    const id = `${g.id}${box ? `, ${t.container}` : ''}`;
    return g.name || box ? `${g.name || g.id} (${id})` : id;
  };
  const seen = new Set(Object.values(currentReads(servers)).flatMap((f) => (f.guests.list ?? []).map((g) => g.id))); // prettier-ignore
  /** With as many off as the cluster can take, nothing comes back by itself without another one. */
  const down = offNow(servers);
  const spent = down.size > 0 && down.size >= c.plan.derived.survives;
  const since = movedUnread(project.moves ?? [], seen);
  return [
    ...(since.length > 0 ? [t.movedSince(since.join(', '))] : []),
    ...allNodes(config).flatMap((n) => {
      const host = servers[String(n.index)]?.host || n.hostname;
      const was = wereOn(config, servers, n.index);
      const on = (was?.guests ?? []).filter((g) => g.running && g.on && g.on !== host);
      // What is so now, not what would be: it is off already.
      const moved = on.length > 0 ? [t.runElsewhere(host, on.map((g) => `${g.name || g.id} → ${g.on}`).join(', '))] : []; // prettier-ignore
      if (spent && !down.has(host)) return [];
      // It came with a change, and nobody has read the servers since: what runs on it is not known.
      if (!servers[String(n.index)] && members.length > 0 && !members.includes(host))
        return [t.unreadOne(host)];
      const { again, stuck, byHand, off } = serverLoss(
        config,
        project.guests ?? [],
        livedOn(config, servers, n.index) ?? [],
      );
      // No server has a storage for backups: then there is none of anybody.
      const bare = stuck.filter(
        (g) =>
          !c.plan.derived.hasBackup || cover?.find((x) => x.guest.id === g.id)?.worth === 'none',
      );
      const saved = stuck.filter((g) => !bare.includes(g));
      const tight = withoutRoom(saved, project.guests ?? [], currentReads(servers), host);
      const size = (gb: number) => MESSAGES[c.locale].common.num(formatTb(gb / 1000));
      /** Pools only this server has: with them goes what lies there, though no guest stops. */
      const own = dataPools([servers[String(n.index)]].filter((x) => x !== undefined)).map((p) => p.name); // prettier-ignore
      return [
        ...moved,
        // Whoever only has the paper asks where a guest ran, and whether it comes back by itself.
        ...(again.length > 0 && moved.length === 0
          ? [t.againWith(host, again.map((g) => g.name).join(', '))]
          : []),
        ...(own.length > 0 && stuck.length === 0 ? [t.poolWith(host, own.join(', '))] : []),
        ...(saved.length > 0 ? [[(c.project.change?.repair?.kind === 'server' && c.project.change.repair.node === n.index ? t.stuckReplaced : t.stuckWith)(host, saved.map(name).join(', ')), ...(tight.length > 0 ? [t.noRoom(tight.map((g) => `${g.name}, ${size(g.gb)}`).join('; '), size(tight[0]!.most))] : [])].join(' ')] : []), // prettier-ignore
        ...(bare.length > 0 ? [t.stuckBare(host, bare.map(name).join(', '))] : []),
        ...(byHand.length > 0 ? [t.startWithout(host, byHand.map(name).join(', '))] : []),
        ...(off.length > 0 ? [t.offWith(host, off.map(name).join(', '))] : []),
      ];
    }),
  ];
}

/** The storage the backups are on, as the servers call it; '' = several, or not told. */
const backupStore = ({ project }: Context): string => {
  const all = new Set(Object.values(currentReads(project.servers ?? {})).flatMap((f) => (f.stored ?? []).filter((s) => s.guests.length > 0).map((s) => s.storage))); // prettier-ignore
  return all.size === 1 ? [...all][0]! : '';
};

/** `happens`: what the chapter “When something fails” says, by the name of the failure. */
export function cases(c: Context, happens: ReadonlyMap<string, string>): Block[] {
  const e = texts(c);
  const t = e.cases;
  const f = MESSAGES[c.locale].engine.report.failures;
  const { config, plan } = c;
  const { storage } = config;
  // Of a cluster taken over nobody may have said whether there is one.
  const look = noRemote(c) ? t.lookScreen : t.look;
  const cluster = isCluster(c);
  const ha = withHa(c);
  const ceph = hasCeph(config);
  const pools = dataPools(Object.values(c.project.servers ?? {})).map(
    (p) => `${p.name} (${p.host})`,
  );
  const out: Block[] = [];
  const network = happens.has(f.switch) ? f.switch : f.onlySwitch;
  const add = (name: string, items: (string | false)[]) => {
    const text1 = happens.get(name);
    out.push(
      heading(2, name),
      ...(text1 ? [text(text1)] : []),
      // Said from the design: whoever looks for the part on a server has to know it.
      ...(name === network ? plannedOnly(c) : []),
      steps(items.filter((x): x is string => x !== false)),
    );
  };

  if (!cluster)
    add(f.theServer, [t.smoke, look, t.reinstall, plan.derived.hasBackup && t.restoreAll, plan.derived.hasBackup && t.restoreHow(backupStore(c))]); // prettier-ignore
  else {
    const then = afterLoss(config, planStorages(config)[0]!);
    // Those on a storage every server reaches start there, whatever the main one is.
    const place =
      then === 'gone' && planStorages(config).some((p) => holdsDisks(p) && afterLoss(config, p) === 'reached')
        ? 'some'
        : ({ reached: 'shared', copied: 'replica', gone: 'local', unknown: 'unknown' } as const)[then]; // prettier-ignore
    const servers = c.project.servers ?? {};
    const gone = [...offNow(servers)];
    const change = c.project.change;
    const dead = change?.repair?.kind === 'server' ? allNodes(change.before).find((n) => n.index === (change.repair as { node: number }).node)?.hostname : undefined; // prettier-ignore
    // Until it is in again. Switched on with its old configuration it can damage the cluster.
    const replaced = dead && (gone.includes(dead) || !Object.values(currentReads(servers)).some((x) => x.cluster?.nodes.includes(dead))) ? dead : ''; // prettier-ignore
    const spent = gone.length > 0 && gone.length >= plan.derived.survives;
    add(f.server, [
      replaced !== '' && t.replaced(replaced),
      spent && t.spent(gone.join(', ')),
      t.smoke,
      replaced ? t.another(look) : look,
      ha && !spent && t.haMoves,
      // Guests outside of HA stay off until someone acts.
      (!ha || someHa(c) !== null) && (place !== 'shared' || someByHand(c)) && t.byHand[place],
      ceph && t.cephBack,
      t.broken(ceph),
    ]);
    const each = lostWith(c);
    // Apart, as the page shows it for the one server somebody has chosen.
    if (each.length > 0) out.push({ ...list(each), about: 'servers' } as Block);
  }

  const zfs = hasZfs(config);
  const weak = weakPoints(c.evaluation).slice(0, WEAK);
  const backups = backupTimes(config);
  add(t.slow, [
    t.slowWho,
    `${t.slowTasks(cluster)}${backups.length > 0 ? ` ${t.slowBackups(backups.join(', '))}` : ''}`,
    t.slowServer(cluster),
    ceph && t.slowCeph,
    zfs && t.slowZfs,
    central(c) && t.slowCentral,
    t.slowFull,
    t.slowHangs,
    t.slowLog,
    t.slowGuest,
    t.slowNot(cluster && ceph),
  ]);
  // The app shows them with what is behind them instead (SlowHere.tsx).
  if (weak.length > 0) out.push(note(t.slowWeak(weak.map((x) => x.title).join('; '))));

  if (happens.has(f.dataDisk))
    add(
      f.dataDisk,
      ceph
        ? [t.osdFind, t.osdWait, t.oneOsd, pools.length > 0 && t.poolBeside(pools.join(', '))]
        : [t.zfsFind, t.zfsReplace, t.oneDisk],
    );
  if (storage.bootDisk === 'zfs-mirror' && !c.open.has('bootDisk'))
    add(f.systemDisk, [t.bootFind, t.bootReplace]);
  add(network, [t.switchPower, t.switchCables, t.switchSwap]);
  // Nothing reports it, so it stands here with how to find it (round 29).
  if (happens.has(f.peer)) add(f.peer, [t.peerFind, t.peerSwap]);
  for (const way of Object.values(f.wayOut)) if (happens.has(way)) add(way, [t.routerLook, t.routerSwap]); // prettier-ignore
  if (happens.has(f.storage)) add(f.storage, [hasTwoControllers(config) && t.storageController, t.storageLook, t.storageGuests]); // prettier-ignore
  if (cluster) {
    out.push(heading(2, t.majority), text(t.majorityText(plan.derived.quorum, plan.derived.expectedVotes))); // prettier-ignore
    out.push(steps([t.majorityBack, t.majorityNetwork, t.majorityForce]));
  }
  add(f.power, [
    c.open.has('ups') || config.power.ups === 'none' ? t.powerOff : c.running && powerProof(c.project) !== 'passed' ? t.powerUnsure : t.powerUps, // prettier-ignore
    t.powerBack(e.on.title),
  ]);
  if (plan.derived.hasBackup)
    add(f.data, [
      t.isolate,
      t.keepBackups,
      t.restoreNew,
      t.restoreHow(backupStore(c)),
      t.passwords,
    ]);
  return out;
}

/** Guests by what starts them; null = not known. */
function starts(
  c: Context,
  not: ReadonlySet<number>,
): Record<'auto' | 'hand' | 'ha', string[]> | null {
  // Of a server that is away as well, as it last lived: all of them are to run again.
  const lived = allNodes(c.config).flatMap((n) => livedOn(c.config, c.project.servers ?? {}, n.index) ?? []); // prettier-ignore
  const byId = new Map(lived.map((g) => [g.id, g]));
  for (const g of c.live?.guests ?? []) if (g.running || !byId.has(g.id)) byId.set(g.id, { ...byId.get(g.id), ...g }); // prettier-ignore
  const real = c.live ? [...byId.values()].filter((g) => g.running) : undefined;
  // Read, and no guest there: those that are only planned start nowhere (round 31).
  if (c.running && c.live && byId.size === 0) return { auto: [], hand: [], ha: [] };
  const list = real?.length
    ? real.map((g) => ({
        id: g.id,
        name: g.name,
        onboot: g.check?.onboot,
        ha: g.check?.ha ?? false,
      }))
    : (c.project.guests ?? [])
        .filter((g) => !g.draft && !g.adopted)
        .map((g) => ({ id: g.id, name: g.name, onboot: g.onboot, ha: g.ha }));
  if (!list.length || list.some((g) => g.onboot === undefined)) return null;
  const of = (want: (g: (typeof list)[number]) => boolean) =>
    list.filter((g) => !not.has(g.id) && want(g)).map((g) => g.name);
  return {
    auto: of((g) => !g.ha && g.onboot === true),
    hand: of((g) => !g.ha && !g.onboot),
    // Shut down by hand, HA remembers them as stopped.
    ha: of((g) => g.ha),
  };
}

const central = ({ config }: Context) =>
  planStorages(config).some(
    (p) => holdsDisks(p) && (p.kind === 'shared-block' || p.kind === 'shared-file'),
  );

/** What stands beside the servers and the switches, by name: only what this installation has. */
const beside = ({ config, locale }: Context): string[] =>
  nameableDevices(config)
    .filter(
      (d) =>
        ['qdevice', 'nas', 'san', 'veeam'].includes(d.type) ||
        (d.type === 'pbs' && config.backup.pbsPlacement === 'dedicated') ||
        (d.type === 'pdm' && config.manager?.place === 'own'),
    )
    // The central storage has a line of its own.
    .filter(
      (d) =>
        !planStorages(config).some(
          (p) => holdsDisks(p) && (d.key === `nas-${p.id}` || d.key.startsWith(`san-${p.id}`)),
        ),
    ) // prettier-ignore
    .map((d) => deviceName(config, d.key) ?? deviceLabel(config, d.key, locale));
const withUps = (c: Context) => c.open.has('ups') || c.config.power.ups !== 'none';

/** The services with their guests, as they start. */
const served = ({ project }: Context): string[] =>
  startOrder(project.services ?? [])
    .filter((s) => s.guests.length > 0)
    .map((s) => s.name);

export function off(c: Context): Block[] {
  const t = texts(c).off;
  const cluster = isCluster(c);
  const ceph = hasCeph(c.config);
  const last = withoutMonitor(c);
  return [
    text(t.intro),
    steps([
      ...(served(c).length > 0 ? [t.services([...served(c)].reverse().join(', '))] : []),
      t.guests(
        withHa(c),
        c.config.backup.solution !== 'none' && c.config.backup.pbsPlacement === 'vm',
      ),
      t.check,
      ...(ceph ? [t.cephFlag] : []),
      !cluster
        ? t.server
        : !ceph || last?.length === 0
          ? t.servers
          : last === null
            ? t.serversMonitor
            : t.serversLast(some(last)),
      ...(central(c) ? [t.storage] : []),
      t.rest(some(beside(c)), withUps(c)),
    ]),
  ];
}

export function on(c: Context): Block[] {
  const t = texts(c).on;
  const cluster = isCluster(c);
  const ceph = hasCeph(c.config);
  const { quorum, expectedVotes } = c.plan.derived;
  const guests = starts(c, new Set(guestOrder(c.project.services ?? [])));
  const router = routerOf(c.config);
  const items: string[] = [
    (central(c) ? t.networkStorage : t.network)(withUps(c)),
    ...(router && isRouterDevice(router) ? [t.router[router.kind]] : []),
    ...(beside(c).length > 0 ? [t.others(some(beside(c)))] : []),
    cluster ? (ceph && withoutMonitor(c)?.length !== 0 ? t.serversMonitor : t.servers) : t.server,
    ...(cluster ? [t.majority(quorum, expectedVotes)] : []),
    ...(ceph ? [t.ceph, t.cephFlag] : []),
    ...(router && !isRouterDevice(router) ? [t.firewallVm] : []),
    ...(served(c).length > 0 ? [t.services(served(c).join(', '))] : []),
    // Nobody is there yet to be started: an empty line says nothing (round 32).
    ...[
      guests === null
        ? t.guests
        : [
            guests.auto.length ? t.auto(some(guests.auto)) : '',
            guests.hand.length ? t.hand(some(guests.hand)) : '',
            guests.ha.length ? t.ha(some(guests.ha)) : '',
          ]
            .filter(Boolean)
            .join(' '),
    ].filter(Boolean),
    t.check(hasBackup(c.config)),
  ];
  return [steps(items)];
}
