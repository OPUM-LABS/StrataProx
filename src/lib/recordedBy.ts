// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { STORAGE_PREFIX } from './appInfo.ts';
import { me } from './service.ts';
import { FIRST_USER } from './serviceTypes.ts';

/** What somebody entered as “By” in this browser: filled in there again, where they see it. */
const KEY = `${STORAGE_PREFIX}:task-by`;
/** Up to 27 December 2026; the name of whoever accepted a risk got in there too. */
const OLD_KEY = `${STORAGE_PREFIX}:recorded-by`;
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

let own = '';
/** What whoever is signed in calls themselves, once StrataProx has told; `admin` is no name. */
export const calledNow = (name: string): void => void (own = name === FIRST_USER ? '' : name);

/**
 * Who did something with one click. Nobody saw a name there, so it is only that of the login:
 * never one that this browser remembers from somewhere else.
 */
export const signedInAs = (): string => own || (me.name !== FIRST_USER ? me.name : '');

/** To begin with in a field that shows it. */
export const recordedBy = (): string => signedInAs() || read(KEY);
export const rememberRecordedBy = (name: string): void => write(KEY, name);

export const acceptedBy = (): string => read(RISK_KEY) || recordedBy();
export const rememberAcceptedBy = (name: string): void => write(RISK_KEY, name);

try {
  localStorage.removeItem(OLD_KEY);
} catch {
  // Storage blocked, or none: then there is nothing in it either.
}
