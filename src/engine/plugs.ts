// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
export function usualPlug(
  speed: NicSpeed,
  name = '',
  /** Of 10 GbE, which comes with both. */
  ten: SwitchPlug = 'sfp',
): SwitchPlug {
  if (onlySlots(speed) || /sfp/i.test(name)) return 'sfp';
  return NIC_SPEED_GBPS[speed] <= 2.5 || /^(?:ether|combo)/i.test(name) ? 'rj45' : ten;
}

/** Four lanes in one plug, twice as wide: neither goes into the slot of the other. */
const wide = (speed: NicSpeed): boolean => NIC_SPEED_GBPS[speed] >= 40;
const isFibre = (kind: CableKind | undefined) => kind === 'multimode' || kind === 'singlemode';

/**
 * `module`: an RJ45 cable in a slot, which works with a module for it; `no`: it does not go in;
 * `optics`: it goes in, but a module for fibre has one speed, so that there is no link.
 */
export type Misfit = 'module' | 'no' | 'optics';
/** What keeps it from working at all. */
export const isBlocked = (m: Misfit | null | undefined): boolean => m === 'no' || m === 'optics';

/** A cable as far as it matters for a port. */
export interface Plug {
  of?: string;
  /** Missing = nobody knows, as of a device of the user's own. */
  plug?: SwitchPlug;
  speed: NicSpeed | null;
  kind?: CableKind;
  order?: { chosen: boolean };
}

export function misfitOf(
  cable: Plug | null | undefined,
  port: { plug: SwitchPlug; speed: NicSpeed },
): Misfit | null {
  if (!cable?.plug) return null;
  if (cable.plug !== port.plug)
    // Modules with a jack are as large as SFP, SFP+ and SFP28; a QSFP slot takes none.
    return cable.plug === 'rj45' && !wide(port.speed) ? 'module' : 'no';
  if (cable.plug === 'rj45' || !cable.speed) return null;
  if (wide(cable.speed) !== wide(port.speed)) return 'no';
  // The cable of a device is bought for its port; the ports of a server are what they are.
  return cable.of === 'server' && isFibre(cable.kind) && NIC_SPEED_GBPS[cable.speed] > NIC_SPEED_GBPS[port.speed] ? 'optics' : null; // prettier-ignore
}

/** Whether StrataProx may put it there: nobody chose the cable of this device, so it gets one that fits. */
export const goesInto = (c: Plug, port: { plug: SwitchPlug; speed: NicSpeed }): Misfit | null => {
  const open = c.of === 'device' && c.order?.chosen === false;
  const m = misfitOf(c, port);
  return open && port.plug === 'rj45' ? null : m;
};
