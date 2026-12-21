import { STORAGE_PREFIX } from './appInfo.ts';
import type { InstallPath } from './deployGuide.ts';

/**
 * What only the person knows about a deployment: whether its servers have Proxmox VE already,
 * and whether the install network has a DHCP server. Kept in this browser, per deployment.
 */
export interface GuideChoices {
  path: InstallPath | null;
  ownDhcp: boolean;
}

const KEY = `${STORAGE_PREFIX}:guide`;
const NONE: GuideChoices = { path: null, ownDhcp: false };

/** `of` names the deployment: a new one starts with nothing chosen. */
export function readChoices(of: string): GuideChoices {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const c = all[of] as Partial<GuideChoices> | undefined;
    return {
      path: c?.path === 'iso' || c?.path === 'have' ? c.path : null,
      ownDhcp: c?.ownDhcp === true,
    };
  } catch {
    return NONE;
  }
}

/** Keeps the choices of the last few deployments. */
export function keepChoices(of: string, choices: GuideChoices): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    delete all[of];
    const last = Object.entries(all).slice(-9);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...last, [of, choices]])));
  } catch {
    // Storage blocked or full: chosen again after a reload.
  }
}
