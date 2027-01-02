// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * StrataProx looks into a VM only if somebody has allowed it, by a tag on the VM in Proxmox VE: there
 * everybody sees it, and taking the tag away is enough to end it. One tag is for the list of its
 * packages, another for what runs in it (INSIDE_TAG in insideScript.ts). Pure.
 */
export const ALLOWED_TAG = 'strataprox-packages';

/** Adds the tag to these VMs and keeps the tags they have; to run on their server. */
export const allowCommand = (ids: readonly number[], tag: string = ALLOWED_TAG): string =>
  `for id in ${ids.join(' ')}; do qm set $id --tags "$(qm config $id | sed -n 's/^tags: //p');${tag}"; done`;

/** Takes it away again; without any tag left, the line goes. */
export const forbidCommand = (ids: readonly number[], tag: string): string =>
  `for id in ${ids.join(' ')}; do t=$(qm config $id | sed -n 's/^tags: //p' | tr ';' '\\n' | grep -vx ${tag} | paste -sd';' -); if [ -n "$t" ]; then qm set $id --tags "$t"; else qm set $id --delete tags; fi; done`;
