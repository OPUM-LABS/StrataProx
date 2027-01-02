// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Derived } from '../../model/derive.ts';
import type { ProjectConfig } from '../../model/schema.ts';

/**
 * Checks on things a running server does not tell (PLAN.md v1.30). In an imported project the
 * settings behind them hold only the app's defaults, so the checks count neither as a gap nor
 * as passed until the user changes the setting or says that it is right.
 */
export const UNREAD_RULES = [
  'backup.no-offsite',
  'backup.pbs-in-cluster',
  'operations.only-root',
  'operations.no-alerts',
  'security.ssh-passwords',
  'network.oob-none',
  'spof.single-switch',
  'power.no-ups',
] as const;

/** The defaults that look good: here it is the passed check that nobody told. */
export const ASSUMED: Record<string, (d: Derived) => boolean> = {
  'backup.pbs-in-cluster': (d) => d.usesPbs,
  'spof.single-switch': (d) => d.isCluster,
  'operations.no-alerts': () => true,
};

/** Rules that build on an answer: without it they say nothing. */
export const DEPENDS: Record<string, string> = {
  'spof.single-uplink': 'spof.single-switch',
  'backup.single-uplink': 'spof.single-switch',
  'network.mlag-without-lacp': 'spof.single-switch',
};

/** Projects imported before v1.30 have no list of their own. */
export const unreadRules = (config: ProjectConfig): readonly string[] =>
  config.meta.running ? (config.meta.unread ?? UNREAD_RULES) : [];
