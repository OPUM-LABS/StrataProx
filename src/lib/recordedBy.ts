import { STORAGE_PREFIX } from './appInfo.ts';
import { me } from './service.ts';
import { FIRST_USER } from './serviceTypes.ts';

/** Who records tasks in this browser: asked once, then filled in. */
const KEY = `${STORAGE_PREFIX}:recorded-by`;
/** Who answers for a risk is often somebody else than who sits here. */
const RISK_KEY = `${STORAGE_PREFIX}:accepted-by`;

const read = (key: string): string => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};
const write = (key: string, name: string): void => {
  try {
    localStorage.setItem(key, name);
  } catch {
    // Storage blocked: it is asked again.
  }
};

/** Signed in under a name of their own, that one counts. */
export const recordedBy = (): string => (me.name !== FIRST_USER ? me.name : read(KEY));
export const rememberRecordedBy = (name: string): void => write(KEY, name);

export const acceptedBy = (): string => read(RISK_KEY) || recordedBy();
export const rememberAcceptedBy = (name: string): void => write(RISK_KEY, name);
