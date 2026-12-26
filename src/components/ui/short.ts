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
