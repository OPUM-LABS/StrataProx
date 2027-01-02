// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ActivityItem } from '../src/lib/serviceTypes.ts';
import { isoAgain } from '../src/lib/deployGuide.ts';
import type { Deployments } from './deployments.ts';

/**
 * What StrataProx does right now and what it has done lately, for the panel that is on every page.
 * Everything that takes a while says here when it begins and how it ends; the scripts of a
 * deployment are asked for themselves, as they go on when StrataProx restarts.
 */

const DAY = 24 * 3600_000;
const KEEP = 60;
/** An installer asks again every few seconds as long as nobody has said which server it becomes. */
const ASKS = 5 * 60_000;

type Begun = Pick<ActivityItem, 'kind' | 'name'> &
  Partial<
    Pick<
      ActivityItem,
      'project' | 'server' | 'of' | 'guest' | 'phase' | 'round' | 'does' | 'reading'
    >
  >;
/** How it ended; null = as if it had never been, so nobody is told. */
export type Ended = (state: 'done' | 'failed' | 'stopped' | null, detail?: string, more?: Partial<Begun>) => void; // prettier-ignore
/** Of one that runs: how far it is, from 0 to 1. */
type Progress = () => number | null;

export class Activity {
  private readonly now: () => number;
  /** So that one of before a restart is never taken for a new one. */
  private readonly start: string;
  private count = 0;
  private readonly running = new Map<string, { item: ActivityItem; progress: Progress | null }>();
  private finished: ActivityItem[] = [];

  constructor(now: () => number = Date.now) {
    this.now = now;
    this.start = now().toString(36);
  }

  begin(what: Begun, progress: Progress | null = null): Ended {
    const id = `${this.start}-${++this.count}`;
    const item: ActivityItem = { ...what, id, state: 'running', since: this.at() };
    this.running.set(id, { item, progress });
    return (state, detail = '', more = {}) => {
      if (!this.running.delete(id) || state === null) return;
      this.finished.unshift({ ...item, ...more, state, end: this.at(), ...(detail ? { detail: detail.slice(0, 300) } : {}) }); // prettier-ignore
      this.finished.length = Math.min(this.finished.length, KEEP);
    };
  }

  private at = () => new Date(this.now()).toISOString();

  /** `all`: also what only an administrator may see. Newest first. */
  list(all: boolean, deployments: Deployments | null = null): ActivityItem[] {
    const items = [
      ...[...this.running.values()].map(({ item, progress }) => {
        const p = progress?.() ?? null;
        return p === null ? item : { ...item, progress: Math.min(1, Math.max(0, p)) };
      }),
      ...this.finished.filter((i) => this.now() - Date.parse(i.end!) < DAY),
      ...(deployments ? this.deploying(deployments) : []),
    ];
    return items
      .filter((i) => all || i.kind === 'read' || i.kind === 'security')
      .sort((a, b) => (b.end ?? b.since).localeCompare(a.end ?? a.since));
  }

  private deploying(all: Deployments): ActivityItem[] {
    const reading = all.readings.dhcps().map(({ project, card, at }): ActivityItem => ({
      ...{ project, id: `${project}-dhcp-${at}`, kind: 'dhcp', state: 'running' },
      ...{ name: card, since: at, reading: true },
    }));
    const deployments = all.each().flatMap(({ id: project, deployment }) => {
      const s = deployment.state();
      if (!s) return [];
      const own = { project, projectName: s.project };
      const nameOf = (n: number) =>
        [...s.servers, s.backup, s.witness].find((x) => x?.index === n)?.hostname ?? '';
      const scripts = s.runs.flatMap((r): ActivityItem[] => {
        const item = {
          ...{ ...own, id: `${project}-${s.createdAt}-${r.n}`, kind: 'deploy' as const },
          ...{ name: nameOf(r.server), number: r.server, step: r.step, apply: r.apply === true },
          // One of an early version can lack it.
          since: r.at || s.createdAt,
        };
        if (!r.end) {
          // After a restart of StrataProx nobody follows it until the key is unlocked.
          const asks = !s.open ? { kind: 'unlock' as const, text: '' } : r.question;
          return [asks ? { ...item, state: 'waiting', question: { kind: 'tag' in asks && asks.tag === 'osd' ? 'erase' : asks.kind, text: asks.text.slice(0, 300) } } : { ...item, state: 'running' }]; // prettier-ignore
        }
        const ok = r.result === 'ok';
        // It does not know StrataProx yet: that is no failure, but it needs its password once.
        if (r.result === 'denied' && !r.apply) {
          const last = s.runs.find((x) => x.server === r.server) === r;
          return last ? [{ ...item, state: 'waiting', since: r.end, question: { kind: 'password', text: '' } }] : []; // prettier-ignore
        }
        // Looks and reads that went well are only on the way to something.
        // What went wrong and was made up for since needs nobody any more.
        if (!ok && s.runs.some((x) => x.n > r.n && x.server === r.server && x.step === r.step && x.result === 'ok' && (x.apply || x.nothing || !r.apply))) return []; // prettier-ignore
        if (this.now() - Date.parse(r.end) > DAY || r.result === 'stopped' || (ok && !r.apply)) return []; // prettier-ignore
        return [
          {
            ...item,
            state: ok ? 'done' : 'failed',
            end: r.end,
            detail: r.detail,
            ...(ok || !r.result ? {} : { result: r.result }),
          },
        ];
      });
      const installed = deployment.auto.state().machines;
      const closed = installed
        .filter((m) => m.keyMissing && !s.runs.some((r) => r.server === m.assigned?.server))
        .map((m): ActivityItem => ({
          ...{ ...own, id: `${project}-${m.id}-key`, kind: 'deploy', state: 'waiting' },
          ...{ name: nameOf(m.assigned!.server), number: m.assigned!.server, step: 'check' },
          ...{ since: m.firstBootAt ?? m.lastSeen, question: { kind: 'password', text: '' } },
        }));
      const stuck = installed
        .filter((m) => m.assigned && (m.occupied || isoAgain(m, this.now(), s.runs)))
        .map((m): ActivityItem => ({
          ...{ ...own, id: `${project}-${m.id}-iso-${m.reported?.at ?? 'disk'}`, kind: 'deploy' },
          ...{ state: 'waiting', name: nameOf(m.assigned!.server), number: m.assigned!.server },
          ...{ since: m.lastSeen, question: { kind: m.occupied ? 'disk' : 'iso', text: '' } },
        }));
      const machines = installed
        .filter((m) => !m.assigned && this.now() - Date.parse(m.lastSeen) < ASKS)
        .map((m): ActivityItem => ({
          ...{ ...own, id: `${project}-${m.id}`, kind: 'machine', state: 'waiting' },
          ...{ name: [m.vendor, m.model, m.serial].filter(Boolean).join(' '), since: m.firstSeen },
        }));
      const installing = installed
        .filter((m) => m.assigned && m.answeredAt && !m.reported)
        .map((m): ActivityItem => ({
          ...{ ...own, id: `${project}-${m.id}-installs`, kind: 'install', state: 'running' },
          ...{ name: nameOf(m.assigned!.server), number: m.assigned!.server, since: m.answeredAt! },
        }));
      const dhcp = deployment.dhcpSince();
      return [
        ...scripts,
        ...closed,
        ...stuck,
        ...machines,
        ...installing,
        ...(dhcp ? [{ ...own, id: `${project}-dhcp-${dhcp.at}`, kind: 'dhcp' as const, state: 'running' as const, name: dhcp.card, since: dhcp.at }] : []), // prettier-ignore
      ];
    });
    return [...deployments, ...reading];
  }
}
