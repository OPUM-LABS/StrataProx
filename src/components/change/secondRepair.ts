// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Change } from '../../model/schema.ts';

/**
 * Two repairs at once stand in each other's way: the steps of the second expect a cluster that is well.
 * True = nothing else is being repaired, or somebody has said that this one goes first.
 */
export const mayGoFirst = (
  open: Change | undefined,
  t: { first: (name: string, server: boolean) => string },
): boolean => !open?.repair || window.confirm(t.first(open.name, open.repair.kind === 'server'));
