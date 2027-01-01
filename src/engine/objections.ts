import { haMissing, liveGuests } from './guestCompare.ts';
import { offNow } from './offNow.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import type { Change, ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { healthLines } from './changeChecks.ts';
import type { PlanStep } from './deploymentPlan.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { verifyServers } from './verifyServers.ts';

/**
 * What a read made since the change began says against a step that is ticked: memory that is not
 * there, disks that are not in Ceph, a cluster that is not well. A tick is what somebody says; the
 * servers know. By the key of the step. Pure.
 */
export function objections(
  steps: readonly PlanStep[],
  ticked: (key: string) => boolean,
  change: Change,
  target: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale,
  guests: readonly Guest[] = [],
): Record<string, string> {
  const since = Date.parse(change.startedAt);
  const last = currentReads(servers);
  const reads = Object.fromEntries(Object.entries(last).filter(([, f]) => Date.parse(f.collectedAt) > since)); // prettier-ignore
  const done = steps.filter((s) => ticked(s.key));
  if (Object.keys(reads).length === 0 || done.length === 0) return {};
  const t = MESSAGES[locale].engine.change.checks;
  const plan = planNetwork(target);
  const report = verifyServers(target, plan, reads, locale);
  const off = offNow(last);
  /**
   * Switched off for the work, a server says nothing any more: then what it said last counts, by
   * itself. Else a wrong tick became true the moment the server went off (round 25).
   */
  const linesOf = (node: number) => {
    const host = allNodes(target).find((n) => n.index === node)?.hostname ?? '';
    const own = off.has(host) ? last[String(node)] : undefined;
    const from = own ? verifyServers(target, plan, { [String(node)]: own }, locale) : report;
    return from.servers.find((s) => s.node.index === node)?.lines ?? [];
  };
  const wrong = (node: number, of: (l: { take?: string; step?: string }) => boolean) =>
    linesOf(node).filter((l) => l.state === 'fail' && of(l)).map((l) => l.text); // prettier-ignore
  const out: Record<string, string> = {};
  const say = (s: PlanStep, texts: string[]) => {
    if (texts.length > 0) out[s.key] = t.readSays(texts.join('; '));
  };
  for (const s of done) {
    if (s.maintenance !== undefined)
      say(
        s,
        wrong(s.maintenance, (l) => l.take === 'hardware'),
      );
    else if (s.id.startsWith('change.ceph.'))
      for (const n of allNodes(target))
        if (s.id.slice('change.ceph.'.length).split('-').includes(n.hostname))
          say(
            s,
            wrong(n.index, (l) => l.step?.includes('ceph-osd') === true),
          );
    if (/(^|\.)ha\.resources$/.test(s.id)) {
      const noHa = haMissing(guests, liveGuests(reads, target.cluster.nodeCount)?.guests ?? []);
      say(s, noHa.length > 0 ? [MESSAGES[locale].engine.verify.haMissing(noHa.join(', '))] : []);
    }
    if (s.id === 'change.after.health')
      say(s, healthLines(target, reads, locale, { daily: true }).filter((l) => l.state === 'fail').map((l) => l.text)); // prettier-ignore
  }
  return out;
}
