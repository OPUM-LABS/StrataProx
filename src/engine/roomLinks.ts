import {
  backupRoom,
  isMetro,
  isTwoSites,
  oobRoom,
  siteOf,
  siteRoom,
  storageRoom,
  switchRoom,
  qdeviceRoom,
  type Room,
} from '../model/derive.ts';
import type { CableKind, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { cableRuns, deviceCables, fibrePlug, portCable, type CableUse } from './cables.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { namedNics } from '../model/nicNames.ts';
import { oobPlan } from './oobPlan.ts';
import { backupSwitch, otherSwitch, qdeviceSwitch, storageSwitch, switchCount } from './switchFailure.ts'; // prettier-ignore
import { switchPortPlan } from './switchPortPlan.ts';

/**
 * The cables of the plan that go from room A to room B. In one rack that is a patch cable; between
 * two buildings it is a line somebody has to lay or to rent, so it is counted before anything is
 * ordered. Fibre Channel and SAS have switches and arrays the plan gives no room. Pure.
 */

export interface RoomLine {
  use: CableUse;
  device?: 'pbs' | 'veeam' | 'qdevice' | 'nas' | 'san' | 'router';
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

/** Null as long as the servers stand in one room. */
export function roomLinks(config: ProjectConfig, plan: NetworkPlan): RoomLinks | null {
  if (!isTwoSites(config)) return null;
  const out = new Map<string, RoomLine>();
  const add = (line: RoomLine) => {
    if (line.count <= 0) return;
    const id = [line.use, line.device, line.speed, line.kind].join('|');
    const known = out.get(id);
    if (known) known.count += line.count;
    else out.set(id, { ...line });
  };
  /** Between room A and B: what stands elsewhere has a way of its own. */
  const apart = (x: Room | null, y: Room | null) =>
    x !== y && (x === 'a' || x === 'b') && (y === 'a' || y === 'b');
  const serverRoom = (node: number) => siteRoom(siteOf(config, node));
  const count = switchCount(config);
  const roomOf = (sw: number): Room => switchRoom(config, Math.min(sw, count - 1));

  const ports = switchPortPlan(config, plan);
  for (const row of [...ports.switches.flatMap((s) => s.rows), ...ports.management]) {
    const to = row.switch >= 2 ? oobRoom(config) : roomOf(row.switch);
    if (!apart(serverRoom(row.node), to)) continue;
    const nic = namedNics(config, row.node).find((x) => x.name === row.port);
    const ref = nic ? `${nic.group}.${nic.position}` : '';
    add({
      ...{ use: 'server', count: 1, speed: row.speed },
      kind: portCable(config, ref, row.speed, row.node).kind,
    });
  }

  const runs = cableRuns(config, plan);
  const mesh = runs.find((r) => r.use === 'mesh');
  if (mesh && plan.mesh)
    add({
      ...{ use: 'mesh', speed: mesh.speed, kind: mesh.cable.kind },
      count: plan.mesh.cabling.filter((c) => apart(serverRoom(c.a.node), serverRoom(c.b.node)))
        .length,
    });
  const peer = runs.find((r) => r.use === 'peer');
  if (peer && count === 2 && apart(roomOf(0), roomOf(1)))
    add({ use: 'peer', count: peer.count, speed: peer.speed, kind: peer.cable.kind });

  for (const run of deviceCables(config, plan)) {
    const { device } = run;
    // The arrays of a mirrored pair stand one in each room, with a switch beside them.
    if (!device || (isMetro(config.storage) && device === 'san')) continue;
    // Two firewalls stand one in each room, each at the switch there.
    if (device === 'router') {
      const at = ports.switches.flatMap((s) => s.others);
      const pair = at.some((r) => r.key === 'router-2');
      const from = config.rooms.router ?? 'a';
      const crossing = pair ? 0 : at.filter((r) => apart(from, roomOf(r.switch))).length;
      add({ use: 'device', device, count: crossing, speed: run.speed, kind: run.cable.kind });
      continue;
    }
    const [from, home] =
      device === 'qdevice'
        ? [qdeviceRoom(config), qdeviceSwitch(config)]
        : device === 'nas' || device === 'san'
          ? [storageRoom(config), storageSwitch(config)]
          : [backupRoom(config), backupSwitch(config)];
    const crossing = Array.from({ length: run.count }, (_, i) =>
      run.count > 1 && count > 1 ? (i % 2 ? otherSwitch(home) : home) : home,
    ).filter((sw) => apart(from, roomOf(sw))).length;
    add({ use: 'device', device, count: crossing, speed: run.speed, kind: run.cable.kind });
  }

  // The management ports, by where their device stands.
  const deviceRoom = (id: string): Room | null => {
    const server = /^bmc-(\d+)$/.exec(id);
    if (server) return serverRoom(Number(server[1]));
    if (id.startsWith('switch-')) return roomOf(Number(id.slice(7)));
    if (id.startsWith('bmc-')) return backupRoom(config);
    return isMetro(config.storage) ? null : storageRoom(config);
  };
  add({
    ...{ use: 'oob', speed: '1G', kind: 'copper' },
    count: oobPlan(config).ports.filter(
      (p) =>
        p.cabled && apart(deviceRoom(p.id), p.switch === null ? oobRoom(config) : roomOf(p.switch)),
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
