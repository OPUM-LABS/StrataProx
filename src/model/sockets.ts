// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from './schema.ts';

/**
 * Which socket at the back of a server is which port. The system numbers its ports in its own way,
 * so somebody has to look once; whoever plugs in a cable later only sees the case. It goes by the
 * name of the port, as another use of a port does not move its socket. Pure.
 */

export const socketOf = (config: ProjectConfig, node: number, port: string): string =>
  config.network.sockets?.[String(node)]?.[port] ?? '';

/** '' = not known any more. Two ports have no socket in common: the other one loses it. */
export function withSocket(
  config: ProjectConfig,
  node: number,
  port: string,
  socket: string,
): ProjectConfig {
  const key = String(node);
  const mine = Object.fromEntries(
    Object.entries(config.network.sockets?.[key] ?? {}).filter(
      ([name, x]) => name !== port && x.toLowerCase() !== socket.toLowerCase(),
    ),
  );
  if (socket) mine[port] = socket;
  const all = { ...config.network.sockets, [key]: mine };
  if (Object.keys(mine).length === 0) delete (all as Record<string, unknown>)[key];
  const network = { ...config.network, sockets: all };
  if (Object.keys(all).length === 0) delete (network as Partial<typeof network>).sockets;
  return { ...config, network };
}
