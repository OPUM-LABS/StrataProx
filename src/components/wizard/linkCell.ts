// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CSSProperties } from 'react';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import type { PortState } from '../../engine/portStates.ts';
import type { NicSpeed } from '../../model/schema.ts';

/** What runs on a port, as it is written in the picture. */
export interface Runs {
  key: string;
  color: string;
  tag: string;
  name: string;
  untagged: boolean;
}

/** One port of a drawn link. */
export interface CellPort {
  id: string;
  name: string;
  speed: NicSpeed;
  /** Where its cable goes, or that it is out. */
  text: string;
  out?: boolean;
  /** Whether it has a link, as last read, with the words for it. */
  state?: { is: PortState; text: string } | null;
}

export const speedColors = (speed: NicSpeed) =>
  ({
    '--speed': SPEED_COLOR[speed].light,
    '--speed-dark': SPEED_COLOR[speed].dark,
  }) as CSSProperties;
