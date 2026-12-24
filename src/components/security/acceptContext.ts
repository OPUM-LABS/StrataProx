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
