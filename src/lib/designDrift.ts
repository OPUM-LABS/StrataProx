import { allNodes, roleIp } from '../engine/networkRenderer.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { deployableBackup } from '../engine/pbsScript.ts';
import { renderSetupScript } from '../engine/setupScript.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { deployProgress, type Deployment } from './serviceTypes.ts';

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

/**
 * Servers that were set up with another setup script than the design gives now. Not one whose
 * setup is not done yet: it runs that script anyway, and the guide says so.
 */
export async function setUpOtherwise(
  config: ProjectConfig,
  d: Deployment,
): Promise<{ index: number; hostname: string }[]> {
  const network = planNetwork(config);
  const progress = deployProgress(d);
  const out: { index: number; hostname: string }[] = [];
  for (const node of allNodes(config)) {
    if (progress[d.servers.findIndex((s) => s.index === node.index)]?.stage === 'setup') continue;
    const run = d.runs.find(
      (r) =>
        r.server === node.index &&
        r.step === 'setup' &&
        r.result === 'ok' &&
        (r.apply === true || r.nothing === true),
    );
    if (!run?.scriptHash) continue;
    // Made in the language the app had then.
    const now = await Promise.all(
      (['en', 'de'] as const).map((l) => sha256(renderSetupScript(config, network, node, l).code)),
    );
    if (!now.includes(run.scriptHash)) out.push({ index: node.index, hostname: node.hostname });
  }
  return out;
}
