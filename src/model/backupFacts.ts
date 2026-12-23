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

/** The backups a storage holds, by guest: only times, sizes and whether they were checked. */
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
      }),
    )
    .max(10_000),
});
export type StoredBackups = z.infer<typeof StoredBackupsSchema>;
