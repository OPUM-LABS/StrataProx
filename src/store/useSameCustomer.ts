// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback } from 'react';
import { OWN_CUSTOMER } from '../lib/rights.ts';
import { useAccess } from './access.ts';
import { useLibraryIndex } from './projectLibrary.ts';

/** Whether something belongs to the customer of the open project: the others are not named there. */
export function useSameCustomer(): (x: { customer?: string }) => boolean {
  const { projects } = useAccess();
  const { activeId } = useLibraryIndex();
  const customer = projects[activeId]?.customer;
  return useCallback(
    (x) => customer === undefined || (x.customer ?? OWN_CUSTOMER) === customer,
    [customer],
  );
}
