// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { roomInUse, siteOf, siteRoom, twoRoomsInUse, type Room } from './derive.ts';
import { nameableDevices } from './naming.ts';
import type { ProjectConfig, Rooms } from './schema.ts';

/** Everything of the servers in room A; the QDevice and the offsite copy keep their place. */
export const ONE_ROOM: Partial<Rooms> = {
  ...{ servers: [], switches: ['a', 'a'], storage: 'a', backup: 'a', oob: 'a', router: 'a' },
};

/**
 * A start for two rooms: the servers in halves and a switch in each, the backup away from most
 * servers. Where each thing really stands is on the page of the rooms.
 */
export function splitRooms({ cluster }: ProjectConfig): Partial<Rooms> {
  const inA = Math.ceil(cluster.nodeCount / 2);
  return {
    servers: Array.from({ length: cluster.nodeCount }, (_, i) => (i < inA ? 'a' : 'b')),
    switches: ['a', 'b'],
    backup: 'b',
  };
}

/** How many rooms something of the plan stands in, the servers and every device beside them. */
export const roomsUsed = (config: ProjectConfig): number =>
  new Set<Room>(
    [
      ...Array.from({ length: config.cluster.nodeCount }, (_, i) =>
        siteRoom(siteOf(config, i + 1)),
      ),
      // Where the QDevice stands is only suggested, until somebody says it.
      ...nameableDevices(config)
        .filter((d) => d.key !== 'qdevice' || config.rooms.qdevice !== undefined)
        .map((d) => d.room),
    ].filter((r) => r !== 'offsite'),
  ).size;

/**
 * Where a QDevice begins: with two rooms in a third one, as it decides between them. In one room
 * there is nothing to decide between, so it stands beside the servers.
 */
export const withQdeviceRoom = (c: ProjectConfig): ProjectConfig => {
  const one = roomInUse(c, 'b') && !roomInUse(c, 'a') ? 'b' : 'a';
  return { ...c, rooms: { ...c.rooms, qdevice: twoRoomsInUse(c) ? 'c' : one } };
};
