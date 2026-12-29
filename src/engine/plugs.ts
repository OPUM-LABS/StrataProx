import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { CableKind, NicSpeed, SwitchPlug } from '../model/schema.ts';
import { MODULE } from './cables.ts';

/**
 * What a port looks like and what goes into it: an RJ45 jack takes a copper patch cable, a slot
 * (SFP, QSFP) a DAC, or a module with a fibre. Pure.
 */

export const plugOf = (kind: CableKind): SwitchPlug => (kind === 'copper' ? 'rj45' : 'sfp');

/** `RJ45`, `SFP+`, `QSFP28`. */
export const plugName = (plug: SwitchPlug, speed: NicSpeed): string =>
  plug === 'rj45' ? 'RJ45' : MODULE[speed];

/** From 25 GbE on, switches have slots only. */
export const onlySlots = (speed: NicSpeed): boolean => NIC_SPEED_GBPS[speed] >= 25;

/** As switches come, by speed and by what the port is called: `ether1`, `sfp-sfpplus1`. */
export function usualPlug(speed: NicSpeed, name = ''): SwitchPlug {
  if (onlySlots(speed) || /sfp/i.test(name)) return 'sfp';
  return NIC_SPEED_GBPS[speed] <= 2.5 || /^(?:ether|combo)/i.test(name) ? 'rj45' : 'sfp';
}

/** `module`: an RJ45 cable in a slot, which works with a module for it; `no`: it does not go in. */
export type Misfit = 'module' | 'no';

export function misfitOf(
  /** Missing = nobody knows, as of a device of the user's own. */
  cable: SwitchPlug | undefined,
  port: { plug: SwitchPlug; speed: NicSpeed },
): Misfit | null {
  if (!cable || cable === port.plug) return null;
  // Modules with a jack are as large as SFP, SFP+ and SFP28; a QSFP slot takes none.
  return cable === 'rj45' && NIC_SPEED_GBPS[port.speed] <= 25 ? 'module' : 'no';
}
