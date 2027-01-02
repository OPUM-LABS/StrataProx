// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The way back when a new network cuts a server off: a timer that puts the old one in place. */

/** Minutes after which the safety net puts the old network back (v1.9 decision b). */
export const DEFAULT_SAFETY_MINUTES = 5;
/** The transient systemd unit of the safety net: `.timer` waits, `.service` restores. */
export const NETBACK = 'strataprox-netback';
