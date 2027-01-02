// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { newestRead, serviceState, startRead } from './serviceApi.ts';
import type { ServiceServer } from './serviceTypes.ts';

const POLL_MS = 1500;

/** Has a connected server read now and waits for what comes out. */
export async function readConnected(
  id: string,
): Promise<{ text: string } | { error: NonNullable<ServiceServer['error']> | null } | 'stopped'> {
  await startRead(id, []);
  for (;;) {
    await new Promise((r) => window.setTimeout(r, POLL_MS));
    const server = (await serviceState()).servers.find((s) => s.id === id);
    if (!server) return { error: null };
    if (server.reading) continue;
    if (server.stopped) return 'stopped';
    return server.error || !server.last ? { error: server.error } : { text: await newestRead(id) };
  }
}
