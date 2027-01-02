// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Public keys that a licence can be signed with, the newest first (Ed25519, SPKI in base64).
 * `npm run licence -- setup` writes the first one; its private half never comes into the project.
 */
export const LICENCE_KEYS: readonly string[] = [
  'MCowBQYDK2VwAyEAGnj0zj9JxPQNP+MNjBuXOYCYqs0MTM0jF5YP88di6iY=',
];
