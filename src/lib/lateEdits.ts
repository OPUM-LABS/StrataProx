import { createContext } from 'react';

/**
 * On a cluster that is set up every edit is asked about, so a typed value counts when the field is
 * left: nobody wants to be asked about half a number (test round 10).
 */
export const LateEdits = createContext(false);
