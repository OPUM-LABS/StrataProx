import { createContext } from 'react';

/** The steps that are done belong to a deployment that has ended: their ticks are a record. */
export const StepsLocked = createContext(false);
