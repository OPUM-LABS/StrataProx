// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { initials, logoAddress } from '../../lib/customerLogo.ts';
import type { Customer } from '../../lib/rights.ts';

const SIZE = {
  small: { picture: 'max-h-8 max-w-24', letters: 'h-8 w-8 text-xs' },
  normal: { picture: 'max-h-14 max-w-36', letters: 'h-14 w-14 text-lg' },
  large: { picture: 'max-h-20 max-w-56', letters: 'h-20 w-20 text-2xl' },
} as const;

/** The logo of a customer, or the first letters of their name. The name always stands beside it. */
export function CustomerLogo({
  customer,
  name,
  size = 'normal',
}: {
  customer: Customer;
  name: string;
  size?: keyof typeof SIZE;
}) {
  const { picture, letters } = SIZE[size];
  const address = logoAddress(customer);
  /** It could not be loaded, such as after a backup without the pictures. */
  const [lost, setLost] = useState('');
  if (address && lost !== address)
    return (
      <img
        src={address}
        alt=""
        onError={() => setLost(address)}
        className={`shrink-0 rounded-sm border border-slate-300 dark:border-slate-700 ${picture}`}
      />
    );
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-sm border border-slate-300 bg-slate-100 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${letters}`}
    >
      {initials(name)}
    </span>
  );
}
