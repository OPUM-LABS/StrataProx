// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createContext, useContext } from 'react';

export interface AcceptGiven {
  package: string;
  hole: string;
  reason: string;
  waiting: boolean;
  days: number;
}
export interface AcceptActions {
  /** Missing = whoever looks may not. */
  accept?: (given: AcceptGiven) => Promise<void>;
  takeBack?: (key: string) => Promise<void>;
}
export const AcceptContext = createContext<AcceptActions>({});
export const useAccept = (): AcceptActions => useContext(AcceptContext);
