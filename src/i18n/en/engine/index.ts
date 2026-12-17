import { checklist } from './checklist.ts';
import { network } from './network.ts';
import { qdevice } from './qdevice.ts';
import { summary } from './summary.ts';
import { topology } from './topology.ts';

/** Texts the planning engine writes (checklist, guide, summary, topology, configs). */
export const engine = { checklist, network, qdevice, summary, topology };
