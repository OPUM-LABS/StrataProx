// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes, roleIp } from '../engine/networkRenderer.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { deployableBackup } from '../engine/pbsScript.ts';
import { renderSetupScript } from '../engine/setupScript.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { scriptOfDesign, type ScriptStep } from '../engine/scriptOfDesign.ts';
import { BACKUP_SERVER, deployProgress, type Deployment } from './serviceTypes.ts';

/** Where the design no longer is what an open deployment was started or carried out for. */
export type Mismatch =
  | { kind: 'count' | 'cluster' | 'name' | 'address'; was: string; now: string; host?: string }
  | { kind: 'backup'; was: string; now: string };

/** What the deployment refuses its scripts for: whom it is for must stay the same. */
export function mismatches(config: ProjectConfig, d: Deployment): Mismatch[] {
  const network = planNetwork(config);
  const nodes = allNodes(config);
  const out: Mismatch[] = [];
  const cluster = config.cluster.deployment === 'cluster' ? config.cluster.clusterName : '';
  if (cluster !== d.cluster) out.push({ kind: 'cluster', was: d.cluster, now: cluster });
  if (nodes.length !== d.servers.length)
    out.push({ kind: 'count', was: String(d.servers.length), now: String(nodes.length) });
  for (const s of d.servers) {
    const n = nodes.find((x) => x.index === s.index);
    if (!n) continue;
    if (n.hostname !== s.hostname) out.push({ kind: 'name', was: s.hostname, now: n.hostname });
    const address = roleIp(network, 'management', n) ?? '';
    if (address !== s.address)
      out.push({ kind: 'address', was: s.address, now: address, host: s.hostname });
  }
  if (d.backup) {
    const b = deployableBackup(config);
    const of = (x: { hostname: string; address: string } | null) =>
      x ? `${x.hostname} (${x.address})` : '';
    if (!b || of(b) !== of(d.backup) || !b.named !== !d.backup.named)
      out.push({ kind: 'backup', was: of(d.backup), now: of(b) });
  }
  return out;
}

const sha256 = async (text: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

/** A script that ran for another design than the one there is now. */
export interface RunOtherwise {
  step: ScriptStep;
  /** The server it runs on. */
  index: number;
  hostname: string;
}

/**
 * What was set up with another script than the design gives now. Not a part whose turn is not over
 * yet: it runs that script anyway, and the guide says so.
 */
export async function setUpOtherwise(
  config: ProjectConfig,
  d: Deployment,
): Promise<RunOtherwise[]> {
  const network = planNetwork(config);
  const progress = deployProgress(d);
  const lastRun = (index: number, step: ScriptStep) =>
    d.runs.find(
      (r) =>
        r.server === index &&
        r.step === step &&
        r.result === 'ok' &&
        (r.apply === true || r.nothing === true),
    );
  const out: RunOtherwise[] = [];
  for (const node of allNodes(config)) {
    if (progress[d.servers.findIndex((s) => s.index === node.index)]?.stage === 'setup') continue;
    const run = lastRun(node.index, 'setup');
    if (!run?.scriptHash) continue;
    // Made in the language the app had then.
    const now = await Promise.all(
      (['en', 'de'] as const).map((l) => sha256(renderSetupScript(config, network, node, l).code)),
    );
    if (!now.includes(run.scriptHash))
      out.push({ step: 'setup', index: node.index, hostname: node.hostname });
  }
  const first = d.servers[0];
  const design = (step: 'cluster' | 'backup', index: number, hostname: string) => {
    const was = lastRun(index, step)?.designHash;
    const now = scriptOfDesign(config, step);
    if (was && now && was !== now) out.push({ step, index, hostname });
  };
  if (d.backup) design('backup', BACKUP_SERVER, d.backup.hostname);
  if (first && progress[0]?.stage === 'done') design('cluster', first.index, first.hostname);
  return out;
}

/** What can be looked at together: a server runs one script at a time, and the cluster's comes last. */
export const lookFirst = (list: readonly RunOtherwise[]): RunOtherwise[] => {
  const of = (step: ScriptStep) => list.filter((x) => x.step === step);
  return [of('setup'), of('backup'), of('cluster')].find((x) => x.length > 0) ?? [];
};
