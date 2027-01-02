// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createContext, useContext } from 'react';

/**
 * Whether the design leaves its explanations away (expert view). A section then has a button that
 * brings its own back, so nothing is out of reach; outside such a section they always stay.
 */
export const ShortContext = createContext(false);

/** A text beside a control: away where the design is short, unless one has to know it anyway. */
export function useExplained<T>(text: T, always = false): T | undefined {
  return useContext(ShortContext) && !always ? undefined : text;
}

/**
 * A page that shows labels, values and state only: what a setting is for opens on mouseover or by
 * click (Info.tsx). What is wrong, or cannot be undone, stays in sight.
 */
export const QuietContext = createContext(false);
/** Whether this text goes behind a sign. */
export const useQuiet = (always = false): boolean => useContext(QuietContext) && !always;
