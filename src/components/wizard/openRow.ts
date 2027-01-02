// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createContext } from 'react';

/** The network whose settings are open: one at a time, so that the table stays one. */
export const OpenRow = createContext<{
  open: string | null;
  show: (row: string | null) => void;
}>({ open: null, show: () => undefined });
