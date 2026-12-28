import { deviceName } from '../model/naming.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { letterOf, switchKey } from '../model/switches.ts';

/** What stands after the word “Switch”: the name somebody gave it, else its letter. */
export const switchWord = (config: ProjectConfig, index: number): string =>
  deviceName(config, switchKey(index)) ?? letterOf(config, index);
