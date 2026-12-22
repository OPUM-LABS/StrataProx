import { STORAGE_PREFIX } from './appInfo.ts';

/** Who records tasks in this browser: asked once, then filled in. */
const KEY = `${STORAGE_PREFIX}:recorded-by`;

export function recordedBy(): string {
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
