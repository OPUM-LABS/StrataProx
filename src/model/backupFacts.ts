// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { z } from 'zod';

/**
 * What a Proxmox Backup Server says about itself: room in its datastores and how its jobs ended.
 * Read by the collector on that server; what each guest has there tells Proxmox VE.
 */

const text = (max = 128) => z.string().max(max);

export const BACKUP_JOBS = ['sync', 'verify', 'prune', 'gc'] as const;

export const BackupServerFactsSchema = z.object({
  collectedAt: text(64),
  host: text(253),
  version: text(64),
  datastores: z
    .array(
      z.object({
        name: text(64),
        totalBytes: z.number().min(0),
        usedBytes: z.number().min(0),
        /** It does not answer, e.g. its disk is gone. */
        failed: z.boolean(),
        /** Seconds; when it will be full, going by the last month. In the past = it does not grow. */
        fullAt: z.number().optional(),
        /** What the backups in it add up to, and what of that is stored after deduplication. */
        indexBytes: z.number().min(0).optional(),
        diskBytes: z.number().min(0).optional(),
      }),
    )
    .max(64),
  jobs: z
    .array(
      z.object({
        kind: z.enum(BACKUP_JOBS),
        id: text(64),
        store: text(64),
        /** For `sync`: another server is on the other side, so it is a copy elsewhere. */
        remote: z.boolean(),
        /** For `sync`: it sends to the other server, or fetches from there; missing = read before. */
        push: z.boolean().optional(),
        /** Only for a part of the datastore, a namespace. */
        part: z.literal(true).optional(),
        /** For `prune`: how many it keeps; all 0 = it deletes nothing. */
        keep: z
          .object({
            ...{ last: z.number(), hourly: z.number(), daily: z.number() },
            ...{ weekly: z.number(), monthly: z.number(), yearly: z.number() },
          })
          .optional(),
        /** '' = only by hand. */
        schedule: text(128),
        /** Seconds; null = it never ran. */
        end: z.number().min(0).nullable(),
        ok: z.boolean().nullable(),
      }),
    )
    .max(200),
});
export type BackupServerFacts = z.infer<typeof BackupServerFactsSchema>;

/** The backups a storage holds, by guest: times, sizes and whether they were checked. */
export const StoredBackupsSchema = z.object({
  storage: text(100),
  type: text(32),
  guests: z
    .array(
      z.object({
        id: z.number().int().min(0),
        count: z.number().int().min(0),
        /** Seconds. */
        newest: z.number().min(0),
        /** How the check of the newest one ended; null = not checked yet. */
        verified: z.boolean().nullable(),
        /** The newest one whose check ended well; null = none. */
        lastGood: z.number().min(0).nullable(),
        /** Backups whose check found damage. */
        damaged: z.number().int().min(0),
        /** Size of the newest one, on a Proxmox Backup Server before deduplication. */
        bytes: z.number().min(0).optional(),
      }),
    )
    .max(10_000),
});
export type StoredBackups = z.infer<typeof StoredBackupsSchema>;
