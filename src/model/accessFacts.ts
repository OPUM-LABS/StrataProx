// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { z } from 'zod';

/**
 * Who may do what in Proxmox VE, and its firewall rules: kept so that they can come back after a
 * loss. Without passwords, keys, notes and mail addresses; the collector leaves them out.
 */

const text = (max = 128) => z.string().max(max);
/** Longer than any file people write by hand. */
export const MAX_RULES = 200_000;
export const MAX_GUEST_RULES = 20_000;

export const AccessFactsSchema = z.object({
  users: z
    .array(
      z.object({
        id: text(),
        on: z.boolean(),
        /** Seconds; 0 = never. */
        until: z.number().int().min(0),
      }),
    )
    .max(2000),
  groups: z.array(z.object({ id: text(), users: z.array(text()).max(2000) })).max(500),
  /** Only roles somebody made. */
  roles: z.array(z.object({ id: text(), privs: z.array(text(64)).max(200) })).max(200),
  acl: z
    .array(
      z.object({
        path: text(255),
        /** A user, `@group` or `user!token`. */
        who: text(255),
        role: text(),
        /** Also for what is below the path. */
        down: z.boolean(),
      }),
    )
    .max(5000),
  pools: z.array(z.object({ id: text(), storages: z.array(text(100)).max(100) })).max(500),
  tokens: z.array(z.object({ id: text(255), privsep: z.boolean() })).max(500),
  /** Without pam and pve, which are always there. */
  realms: z
    .array(
      z.object({
        id: text(32),
        type: text(32),
        options: z.array(z.object({ key: text(64), value: text(1000) })).max(40),
      }),
    )
    .max(50),
});
export type AccessFacts = z.infer<typeof AccessFactsSchema>;

export const RulesFactsSchema = z.object({
  /** The files as they are, without their comments; '' = there is none. */
  cluster: text(MAX_RULES),
  host: text(MAX_GUEST_RULES),
  /** Of the guests on this server that have any. */
  guests: z.array(z.object({ id: z.number().int().min(1), text: text(MAX_GUEST_RULES) })).max(5000),
  /** Files that are too long to keep. */
  left: z.array(text(255)).max(100),
});
export type RulesFacts = z.infer<typeof RulesFactsSchema>;

/** Both, of a whole cluster. */
export const KeptAccessSchema = z.object({
  access: AccessFactsSchema.optional(),
  rules: z
    .object({
      cluster: text(MAX_RULES),
      hosts: z.array(z.object({ host: text(253), text: text(MAX_GUEST_RULES) })).max(64),
      guests: RulesFactsSchema.shape.guests,
      left: RulesFactsSchema.shape.left,
    })
    .optional(),
});
export type KeptAccess = z.infer<typeof KeptAccessSchema>;
