import { STORAGE_PREFIX } from './appInfo.ts';
import { me } from './service.ts';
import { FIRST_USER } from './serviceTypes.ts';

/** Who records tasks in this browser: asked once, then filled in. */
const KEY = `${STORAGE_PREFIX}:recorded-by`;

export function recordedBy(): string {
  // Signed in under a name of their own.
  if (me.name !== FIRST_USER) return me.name;
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberRecordedBy(name: string): void {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    // Storage blocked: it is asked again.
  }
}
