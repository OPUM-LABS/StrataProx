import {
  backupRoom,
  isMetro,
  siteOf,
  siteRoom,
  switchRoom,
  twoRoomsInUse,
  type Room,
} from '../model/derive.ts';
import type { CableKind, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { cableRuns, deviceCables, fibrePlug, isBetweenRooms, linkCables, PEER_CABLES, peerPairs, cableToSwitch, roomOfDevice, routerRooms, type CableRun, type CableUse } from './cables.ts'; // prettier-ignore
import type { NetworkPlan } from './networkGenerator.ts';
import { namedNics } from '../model/nicNames.ts';
import { nameableDevices } from '../model/naming.ts';
import { oobPlan } from './oobPlan.ts';
import { deviceSwitches, switchCount } from './switchFailure.ts';
import { indexOfKey, THIRD_SWITCH } from '../model/switches.ts';
import { switchPortPlan } from './switchPortPlan.ts';

/**
 * The cables of the plan that go from room A to room B. In one rack that is a patch cable; between
 * two buildings it is a line somebody has to lay or to rent, so it is counted before anything is
 * ordered. Fibre Channel and SAS have switches and arrays the plan gives no room. Pure.
 */

export interface RoomLine {
  use: CableUse;
  device?: CableRun['device'];
  count: number;
  speed: NicSpeed;
  kind: CableKind;
}

export interface RoomLinks {
  lines: RoomLine[];
  /** Cables that end in RJ45, which no fibre takes. */
  copper: number;
  /** Single fibres the others need: two each, or eight with MPO plugs. */
  fibres: number;
  /** Cables with their ends attached (DAC, AOC): they cannot be joined to a line of the building. */
  fixed: number;
}

/** Null as long as everything stands in one room. */
export function roomLinks(config: ProjectConfig, plan: NetworkPlan): RoomLinks | null {
  if (!twoRoomsInUse(config)) return null;
  const out = new Map<string, RoomLine>();
  const add = (line: RoomLine) => {
    if (line.count <= 0) return;
    const id = [line.use, line.device, line.speed, line.kind].join('|');
    const known = out.get(id);
    if (known) known.count += line.count;
    else out.set(id, { ...line });
  };
  const apart = isBetweenRooms;
  const serverRoom = (node: number) => siteRoom(siteOf(config, node));
  const count = switchCount(config);
  const roomOf = (sw: number): Room => switchRoom(config, sw === 1 && count === 1 ? 0 : sw);

  const ports = switchPortPlan(config, plan);
  for (const row of [...ports.switches.flatMap((s) => s.rows), ...ports.management]) {
    const to = roomOf(row.switch);
    if (!apart(serverRoom(row.node), to)) continue;
    const nic = namedNics(config, row.node).find((x) => x.name === row.port);
    const ref = nic ? `${nic.group}.${nic.position}` : '';
    add({
      ...{ use: 'server', count: 1, speed: row.speed },
      kind: cableToSwitch(config, ref, row.speed, row.node, row.switch).kind,
    });
  }

  const runs = cableRuns(config, plan);
  // Those that leave the room have a length nobody has said yet, or one of their own.
  for (const [use, cables] of Object.entries({
    mesh: (plan.mesh?.cabling ?? []).filter((c) => apart(serverRoom(c.a.node), serverRoom(c.b.node))).length, // prettier-ignore
    peer: peerPairs(config).filter(([a, b]) => apart(roomOf(a), roomOf(b))).length * PEER_CABLES,
  }) as ['mesh' | 'peer', number][]) {
    const of = runs.filter((r) => r.use === use);
    const run = of.find((r) => r.count === cables && r.cable.lengthM === 0) ?? of.find((r) => r.cable.lengthM === 0) ?? of[0]; // prettier-ignore
    if (run && cables > 0) add({ use, count: cables, speed: run.speed, kind: run.cable.kind });
  }

  for (const { pair, speed, cable } of linkCables(config, plan))
    if (apart(roomOf(pair[0]), roomOf(pair[1])))
      add({ use: 'link', count: 1, speed, kind: cable.kind });

  for (const run of deviceCables(config, plan)) {
    const { device } = run;
    // The arrays of a mirrored pair stand one in each room, with a switch beside them.
    if (!device || (isMetro(config.storage) && device === 'san')) continue;
    // Two firewalls stand one in each room, but there may be a switch in one of them only.
    if (device === 'router') {
      const at = ports.switches.flatMap((s) => s.others);
      const rooms = routerRooms(config);
      const crossing = at.filter((r) => apart(rooms[r.key === 'router-2' ? 1 : 0] ?? 'a', roomOf(r.switch))).length; // prettier-ignore
      add({ use: 'device', device, count: crossing, speed: run.speed, kind: run.cable.kind });
      continue;
    }
    const from = roomOfDevice(config, device, run.storage, run.key);
    const at = deviceSwitches(config, device, run.count, run.storage, run.key);
    const crossing = Array.from({ length: run.count }, (_, i) => at[i % at.length]!).filter((sw) =>
      apart(from, roomOf(sw)),
    ).length;
    add({ use: 'device', device, count: crossing, speed: run.speed, kind: run.cable.kind });
  }

  // The management ports, by where their device stands.
  const deviceRoom = (id: string): Room | null => {
    const server = /^bmc-(\d+)$/.exec(id);
    if (server) return serverRoom(Number(server[1]));
    const sw = indexOfKey(id);
    if (sw !== null) return roomOf(sw);
    if (id.startsWith('bmc-')) return backupRoom(config);
    // `san-tank-A` is the controller of `san-tank`, `san-tankB-A` that of the array in room B.
    const key = id.replace(/^(san-.+)-[AB]$/, '$1');
    return nameableDevices(config).find((d) => d.key === key)?.room ?? null;
  };
  add({
    ...{ use: 'oob', speed: '1G', kind: 'copper' },
    count: oobPlan(config).ports.filter(
      (p) => p.cabled && apart(deviceRoom(p.id), roomOf(p.switch ?? THIRD_SWITCH)),
    ).length,
  });

  const lines = [...out.values()];
  const sum = (pick: (l: RoomLine) => number) => lines.reduce((n, l) => n + pick(l), 0);
  return {
    lines,
    copper: sum((l) => (l.kind === 'copper' ? l.count : 0)),
    fibres: sum((l) =>
      l.kind === 'multimode' || l.kind === 'singlemode'
        ? l.count * (fibrePlug(l.kind, l.speed) === 'MPO' ? 8 : 2)
        : 0,
    ),
    fixed: sum((l) => (l.kind === 'dac' || l.kind === 'aoc' ? l.count : 0)),
  };
}

/** What the answer about the line between the rooms leaves unsolved; null = it fits, or no answer. */
export function roomLinkGap(
  config: ProjectConfig,
  links: RoomLinks | null,
): 'none' | 'copper' | 'fibres' | null {
  const { between } = config.rooms;
  if (!links || links.lines.length === 0 || !between || between.way === 'direct') return null;
  if (between.way === 'none') return 'none';
  if (between.fibres > 0 && between.fibres < links.fibres) return 'fibres';
  return links.copper + links.fixed > 0 ? 'copper' : null;
}
