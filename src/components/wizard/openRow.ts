import { createContext } from 'react';

/** The network whose settings are open: one at a time, so that the table stays one. */
export const OpenRow = createContext<{
  open: string | null;
  show: (row: string | null) => void;
}>({ open: null, show: () => undefined });
