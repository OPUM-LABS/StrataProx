// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { PortVlans } from '../../engine/portVlans.ts';
import type { Messages } from '../../i18n/index.ts';

/** `untagged 20`, `tagged 30`. */
export const vlanWord = (vlan: number | 'native', untagged: boolean, t: Messages): string =>
  vlan === 'native'
    ? t.wizard.faces.vlans.native
    : untagged
      ? t.wizard.faces.untagged(String(vlan))
      : t.wizard.faces.tagged(String(vlan));

/** The VLANs of a port in words, for its hint. */
export const vlanWords = (v: PortVlans | undefined, t: Messages): string[] =>
  v
    ? [
        ...(v.untagged === null ? [] : [vlanWord(v.untagged, true, t)]),
        ...(v.tagged.length > 0 ? [t.wizard.faces.tagged(v.tagged.join(', '))] : []),
      ]
    : [];
