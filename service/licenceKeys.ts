/**
 * Public keys that a licence can be signed with, the newest first (Ed25519, SPKI in base64).
 * `npm run licence -- setup` writes the first one; its private half never comes into the project.
 */
export const LICENCE_KEYS: readonly string[] = [
  'MCowBQYDK2VwAyEAGnj0zj9JxPQNP+MNjBuXOYCYqs0MTM0jF5YP88di6iY=',
];
