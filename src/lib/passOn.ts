// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Who the plan is passed on to: each needs something else of it. */
export const RECIPIENTS = ['customer', 'sales', 'installer', 'colleague', 'backup'] as const;
export type Recipient = (typeof RECIPIENTS)[number];
