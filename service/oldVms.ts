// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { LIST_COMMAND } from '../src/engine/moves.ts';
import { splitAddress, type OldPlatform } from '../src/lib/serviceTypes.ts';
import type { Activity } from './activity.ts';
import { ServiceError } from './servers.ts';
import { fingerprintOf, isHostKey, runOnWindows, scanHostKey } from './ssh.ts';
import { lookAt, vmsOf, VsphereError } from './vsphere.ts';

/**
 * The list of the VMs that are to move here, read from the old platform itself: vCenter or ESXi
 * over their web services, Hyper-V over SSH with the same command somebody would type. It only
 * reads. User and password are used for this one read and kept nowhere.
 */

const READ_MS = 5 * 60_000;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
/** `Administrator`, `LAB\\admin`, `reader@vsphere.local`; never an option for ssh. */
const ACCOUNT = /^[A-Za-z0-9_][A-Za-z0-9 ._@\\-]{0,103}$/;

export interface Looked {
  /** What is confirmed and sent along with the read. */
  proof: string;
  fingerprint: string;
  /** Somebody known vouches for it: nothing to compare. */
  trusted: boolean;
}

/** As people copy it: `https://vcenter.example.lan/ui/` is only a host. */
function atOf(platform: OldPlatform, address: string) {
  const bare = address.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, ''); // prettier-ignore
  const at = splitAddress(bare);
  if (!at) throw new ServiceError('address');
  return platform === 'vmware' && !/:\d+$/.test(bare) ? { ...at, port: 443 } : at;
}

export class OldVms {
  activity: Activity | null = null;
  private readonly dataDir: string;
  private readonly log: (line: string) => void;
  private running = false;

  constructor(dataDir: string, log: (line: string) => void) {
    this.dataDir = dataDir;
    this.log = log;
  }

  async look(platform: OldPlatform, address: string): Promise<Looked> {
    const at = atOf(platform, address);
    if (platform === 'vmware')
      try {
        const { fingerprint, trusted } = await lookAt(at);
        return { proof: fingerprint, fingerprint, trusted };
      } catch (e) {
        throw e instanceof VsphereError ? new ServiceError(e.kind) : e;
      }
    const hostKey = await scanHostKey(at.host, at.port);
    if (!hostKey) throw new ServiceError('noAnswer');
    return { proof: hostKey, fingerprint: fingerprintOf(hostKey), trusted: false };
  }

  /** The table, or what came instead of it. */
  async read(
    platform: OldPlatform,
    address: string,
    proof: string,
    user: string,
    password: string,
  ): Promise<{ csv: string } | { output: string }> {
    const at = atOf(platform, address);
    if (!(platform === 'vmware' ? FINGERPRINT.test(proof) : isHostKey(proof)))
      throw new ServiceError('input');
    if (!ACCOUNT.test(user) || password === '' || password.length > 1024)
      throw new ServiceError('input');
    if (this.running) throw new ServiceError('busy');
    this.running = true;
    const ended = this.activity?.begin({ kind: 'oldVms', name: at.host });
    let ok = false;
    try {
      if (platform === 'vmware') {
        const csv = await vmsOf(at, proof, user, password);
        ok = true;
        return { csv };
      }
      const target = { id: 'old-platform', ...at, hostKey: proof, user };
      const script = LIST_COMMAND.hyperv.replace(/\| Export-Csv .*$/, '| ConvertTo-Csv -NoTypeInformation'); // prettier-ignore
      const r = await runOnWindows(this.dataDir, target, password, script, new AbortController().signal, READ_MS); // prettier-ignore
      if (r.failure?.kind === 'denied') throw new ServiceError('password');
      if (r.failure?.kind === 'hostKey') throw new ServiceError('otherHostKey');
      if (r.failure?.kind === 'unreachable') throw new ServiceError('noAnswer');
      ok = /^\uFEFF?"?Name"?,/.test(r.stdout.trimStart());
      return ok ? { csv: r.stdout } : { output: r.output.slice(-3000) };
    } catch (e) {
      throw e instanceof VsphereError ? new ServiceError(e.kind) : e;
    } finally {
      this.running = false;
      this.log(`List of VMs from ${platform}, ${at.host}: ${ok ? 'read' : 'not read'}`);
      ended?.(ok ? 'done' : 'failed');
    }
  }
}
