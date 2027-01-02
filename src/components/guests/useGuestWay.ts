// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { canDeploy } from '../../lib/service.ts';
import { useGuestLoad } from './useGuestLoad.ts';

/**
 * How a planned guest gets onto the servers from here: `later` = they are not set up yet, `app` =
 * StrataProx creates it, `commands` = somebody runs what the page shows.
 */
export type GuestWay = 'later' | 'app' | 'commands';

export function useGuestWay(): GuestWay {
  const { run } = useGuestLoad();
  return !run ? 'later' : canDeploy ? 'app' : 'commands';
}
