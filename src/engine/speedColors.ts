// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { NicSpeed } from '../model/schema.ts';

/**
 * One colour for each speed of a port, on a light and on a dark ground. Every two of them can be
 * told apart, also with red-green blindness; the speed stands beside it all the same. They are
 * none of the traffic colours (trafficColors.ts): what a port can do is not what it carries.
 */
export const SPEED_COLOR: Record<NicSpeed, { light: string; dark: string }> = {
  '1G': { light: '#2daeaf', dark: '#00b3b7' },
  '2.5G': { light: '#ca991a', dark: '#8e8132' },
  '10G': { light: '#2c6be6', dark: '#0165a1' },
  '25G': { light: '#a750a1', dark: '#aa61dc' },
  '40G': { light: '#87391a', dark: '#a43701' },
  '100G': { light: '#548205', dark: '#54b802' },
};
