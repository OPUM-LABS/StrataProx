import { checklist } from './checklist.ts';
import { network } from './network.ts';
import { qdevice } from './qdevice.ts';
import { script } from './script.ts';
import { summary } from './summary.ts';
import { topology } from './topology.ts';
import type { engine as en } from '../../en/engine/index.ts';
import type { Translation } from '../../types.ts';

export const engine: Translation<typeof en> = {
  checklist,
  network,
  qdevice,
  script,
  summary,
  topology,
};
