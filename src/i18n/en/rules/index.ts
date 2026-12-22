import { backup } from './backup.ts';
import { cluster } from './cluster.ts';
import { live } from './live.ts';
import { network } from './network.ts';
import { running } from './running.ts';
import { storage } from './storage.ts';
/** Health-check texts, one catalog per rules file. */
export const rules = { cluster, network, running, storage, backup, live };
