// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { repairProof } from './repairProof.ts';
import { dataPools } from './poolRepair.ts';
import { wasSwapped } from './diskSwap.ts';
import { swapNews } from './diskRoles.ts';
import { haMissing, liveGuests } from './guestCompare.ts';
import { offNow } from './serverState.ts';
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

/** Beside the objections: one of them is about something this very change has left behind. */
export const LEFT_BEHIND = 'change.after.left';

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
  /** The server that is out for the work at this moment; 0 = none. */
  out = 0,
): Record<string, string> {
  const since = Date.parse(change.startedAt);
  const last = currentReads(servers);
  const reads = Object.fromEntries(Object.entries(last).filter(([, f]) => Date.parse(f.collectedAt) > since)); // prettier-ignore
  const done = steps.filter((s) => ticked(s.key));
  const t = MESSAGES[locale].engine.change.checks;
  const host = allNodes(target).find((n) => n.index === out)?.hostname ?? '';
  // It answers with its new parts, and its guests are still elsewhere: nobody begins with the next one.
  const waits = Object.fromEntries(done.filter((s) => out > 0 && s.maintenance === out).map((s) => [s.key, t.stillOut(host)])); // prettier-ignore
  if (Object.keys(reads).length === 0 || done.length === 0) return waits;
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
  const against: Record<string, string> = { ...waits };
  const say = (s: PlanStep, texts: string[]) => {
    if (texts.length > 0) against[s.key] = t.readSays(texts.join('; ').replace(/\.$/, ''));
  };
  /** The disk is in once its last step is done; the ones before only look and prepare. */
  const lastOfRepair = steps.filter((s) => s.id.startsWith('change.repair.')).at(-1)?.id;
  // Said of the first one that is not done: whoever follows it to a later one finds nothing there.
  const last1 = done.some((s) => s.id === lastOfRepair);
  const blamed = last1 ? (done.find((s) => repairProof(change, target, reads, s.id) === false)?.id ?? lastOfRepair) : undefined; // prettier-ignore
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
    const part = change.repair && change.repair.kind !== 'server' && /^change\.repair\.(.+)\.(?:osd|boot|pool)(?:\.|$)/.exec(s.id)?.[1]; // prettier-ignore
    if (part && s.id === blamed) {
      const f = reads[String(change.repair!.node)];
      const ill = change.repair!.kind === 'pool-disk' && f ? dataPools([f]).find((p) => (!change.repair!.pool || p.name === change.repair!.pool) && !p.well) : undefined; // prettier-ignore
      say(s, [...(ill ? [t.poolStillIll(ill.name)] : []), ...(wasSwapped(change, f) === false ? [t.sameDisks(part)] : swapNews(change, f, locale).wrong)]); // prettier-ignore
    }
    // It is ticked as joined, and the cluster does not list it (round 32).
    const joins = /^change\.add\.([^.]+)$/.exec(s.id)?.[1];
    if (joins) {
      const members = Object.values(reads).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]?.cluster?.nodes; // prettier-ignore
      say(s, members && !members.includes(joins) ? [t.notJoined(joins)] : []);
    }
    if (/(^|\.)ha\.resources$/.test(s.id)) {
      const noHa = haMissing(guests, liveGuests(reads, target.cluster.nodeCount)?.guests ?? []);
      say(s, noHa.length > 0 ? [MESSAGES[locale].engine.verify.haMissing(noHa.join(', '))] : []);
    }
    if (s.id === 'change.after.health') {
      const wrongNow = healthLines(target, reads, locale, { daily: true }).filter((l) => l.state === 'fail'); // prettier-ignore
      say(s, wrongNow.map((l) => l.text)); // prettier-ignore
      if (wrongNow.some((l) => l.help === 'noout')) against[LEFT_BEHIND] = s.key;
    }
  }
  return against;
}
