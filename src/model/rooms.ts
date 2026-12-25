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
