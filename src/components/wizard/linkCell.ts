import type { CSSProperties } from 'react';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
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
}

export const speedColors = (speed: NicSpeed) =>
  ({
    '--speed': SPEED_COLOR[speed].light,
    '--speed-dark': SPEED_COLOR[speed].dark,
  }) as CSSProperties;
