import { checklist } from './checklist.ts';
import { inventory } from './inventory.ts';
import { network } from './network.ts';
import { qdevice } from './qdevice.ts';
import { script } from './script.ts';
import { summary } from './summary.ts';
import { topology } from './topology.ts';

/** Texts the planning engine writes (checklist, guide, summary, topology, configs). */
export const engine = { checklist, inventory, network, qdevice, script, summary, topology };
