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
