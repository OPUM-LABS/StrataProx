/**
 * StrataProx reads the list of packages of a VM only if somebody has allowed it, by a tag on the
 * VM in Proxmox VE: there everybody sees it, and taking the tag away is enough to end it. Pure.
 */
export const ALLOWED_TAG = 'strataprox-packages';

/** Adds the tag to these VMs and keeps the tags they have; to run on their server. */
export const allowCommand = (ids: readonly number[]): string =>
  `for id in ${ids.join(' ')}; do qm set $id --tags "$(qm config $id | sed -n 's/^tags: //p');${ALLOWED_TAG}"; done`;
