// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Traffic } from './topology.ts';

/**
 * One set of traffic colours (PLAN.md v1.11 item 6), muted so that the Proxmox orange of VM
 * traffic stays the strongest colour. The same values are the `--color-traffic-*` theme
 * tokens in `index.css` (a test keeps both in step); the SVG export uses this table.
 */
export const TRAFFIC_COLOR: Record<Traffic, string> = {
  vm: '#e57000',
  management: '#a0853a',
  corosync: '#c9557e',
  storage: '#3d86c6',
  ceph: '#8a72d0',
  backup: '#2e9c9c',
  server: '#5b8c3a',
  witness: '#9a8c7a',
};
