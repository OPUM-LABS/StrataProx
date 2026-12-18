import { createContext } from 'react';

/** True inside a subtree whose foldable code blocks start open (the print document). */
export const ExpandCode = createContext(false);
