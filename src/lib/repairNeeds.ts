import { buildChangePlan } from '../engine/changePlan.ts';
import { knownDead } from '../engine/deadServer.ts';
import type { Locale } from '../i18n/types.ts';
import { ChangeSchema, type ProjectData } from '../model/schema.ts';

type Project = Pick<ProjectData, 'config' | 'servers' | 'guests' | 'change'>;

/**
 * What somebody has to have at hand before a dead server is replaced: new disks for the system
 * where guests are on the old ones. Known before the change begins, so that it is said in time.
 */
export function repairNeeds(
  p: Project,
  node: number,
  locale: Locale,
): { count: number; item: string }[] {
  const open =
    p.change?.repair?.kind === 'server' && p.change.repair.node === node ? p.change : null;
  const before = open?.before ?? p.config;
  const known = open?.known ?? knownDead(before, p.servers, node);
  const change = open ?? ChangeSchema.parse({ name: '', startedAt: new Date(0).toISOString(), before, guests: p.guests, repair: { kind: 'server', node }, ...(known && { known }) }); // prettier-ignore
  const plan = buildChangePlan(p.config, change, locale, p.servers, undefined, p.guests);
  return plan.order.filter((l) => l.id === 'boot-new').map(({ count, item }) => ({ count, item }));
}
