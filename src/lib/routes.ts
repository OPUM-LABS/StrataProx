// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { parseRef, refText, type CompareRef } from './compareRef.ts';
import { RepairSchema, type Repair } from '../model/schema.ts';

/**
 * Hash-based navigation (`#/design/network`, `#/output/prepare`).
 * GitHub Pages serves only index.html, so path-based routing would 404 on reload;
 * the hash never reaches the server.
 */

export const WIZARD_STEPS = [
  'servers',
  'cluster',
  'storage',
  'network',
  'backup',
  'rooms',
  'operations',
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** What to order, the deployment plan's stages in order, then the export page. */
export const OUTPUT_TABS = [
  'overview',
  'order',
  'prepare',
  'node',
  'cluster',
  'verify',
  'export',
] as const;
export type OutputTab = (typeof OUTPUT_TABS)[number];

/** Tabs of the pre-1.2 deployment plan, so old links and bookmarks still land somewhere useful. */
const LEGACY_TABS: Record<string, OutputTab> = {
  summary: 'overview',
  network: 'prepare',
  checklist: 'prepare',
  config: 'node',
  qdevice: 'cluster',
};

/** What a new project starts with; a running cluster has the import page. */
export const START_WITH = ['new', 'sample', 'file'] as const;
export type StartWith = (typeof START_WITH)[number];

/** Pages whose address is only their name. */
const PLAIN_VIEWS = [
  ...(['home', 'health', 'projects', 'docs', 'operation', 'tasks', 'ceph', 'check'] as const),
  ...(['connections', 'nic-names', 'rebuild', 'updates', 'security', 'restore-test', 'import', 'ups', 'access', 'log', 'files', 'snippets', 'backups', 'deploy', 'moves', 'services'] as const), // prettier-ignore
] as const;

export type Route =
  /** The open project at a glance, and what to do next. */
  | { view: 'home' }
  | { view: 'wizard'; step: WizardStep }
  | { view: 'output'; tab: OutputTab }
  /** How a new project begins. */
  | { view: 'start'; with?: StartWith }
  /** Every finding of the health check. */
  | { view: 'health' }
  /** All projects. */
  | { view: 'projects' }
  /** All customers at a glance, or one of them: self-hosted only. */
  | { view: 'customers'; customer?: string }
  /** Two projects, or versions of them. */
  | { view: 'compare'; a?: CompareRef; b?: CompareRef }
  /** A running cluster as a new project (v1.29). */
  | { view: 'import' }
  /** Sets up and repairs a UPS on running servers (v1.47). */
  | { view: 'ups' }
  /** Password, authenticator and sign-ins, self-hosted only. */
  | { view: 'access' }
  /** Who did what, for administrators, self-hosted only. */
  | { view: 'log' }
  /** What is kept for the open project: self-hosted only. */
  | { view: 'files' }
  /** Commands somebody keeps: self-hosted only. */
  | { view: 'snippets' }
  /** The backup of StrataProx itself. */
  | { view: 'backups' }
  /** Sets up new servers over SSH, self-hosted only (v2.0 item 5). */
  | { view: 'deploy' }
  /** The documents: overview, technical design, complete plan. */
  | { view: 'docs' }
  /** The cluster in use: what is wrong or due today. */
  | { view: 'operation' }
  /** What comes round again, what is done once, the log and the reminders. */
  | { view: 'tasks' }
  /** The servers, or everything about the one with this number. */
  | { view: 'servers'; node?: number }
  /** Whether everything would come back after a loss. */
  /** Ceph in numbers. */
  | { view: 'ceph' }
  | { view: 'loss'; guest?: number }
  /** A running cluster beside its design. */
  | { view: 'check' }
  /** What StrataProx reads: servers, NAS, firewalls and other devices. */
  | { view: 'connections' }
  /** Gives the network cards of running servers fixed names. */
  | { view: 'nic-names' }
  /** Installs updates, one server after the other. */
  | { view: 'updates' }
  /** Takes this server out to work on it, and brings it back. */
  | { view: 'maintenance'; node: number }
  /** Something is not working: what to look at, for a guest or in general. */
  | { view: 'trouble'; guest?: number; node?: number }
  /** Gets a guest or some of its files back from a backup. */
  | { view: 'bring-back'; guest?: number }
  /** Known holes in what is installed. */
  | { view: 'security' }
  /** Restores one guest beside itself, to see that its backup works. */
  | { view: 'restore-test' }
  /** Makes a project that sets a lost cluster up again. */
  | { view: 'rebuild' }
  /** VMs and containers: all of them, the one with this ID (v1.28) or its way out, or the guide. */
  | { view: 'guests'; guest?: number; guide?: true; table?: true; leave?: true }
  /** VMs that move here from VMware or Hyper-V, one by one. */
  | { view: 'moves' }
  /** Which guests are one thing for those who work with them. */
  | { view: 'services' }
  /** A change to the running cluster (v1.8 item 4). */
  | {
      view: 'change';
      repair?: Repair;
      /** The server (1-based) somebody wants to take out: it is chosen already. */
      remove?: number;
    }
  /** A shared project in the link (see lib/shareLink.ts). */
  | { view: 'open'; payload: string };

type PlainRoute = Extract<Route, { view: (typeof PLAIN_VIEWS)[number] }>;
const isPlain = (route: Route): route is PlainRoute => isOneOf(PLAIN_VIEWS, route.view);

export const DEFAULT_ROUTE: Route = { view: 'home' };

export function parseHash(hash: string): Route {
  const [view, sub, sub2] = hash.replace(/^#\/?/, '').split('/');
  if (view === 'open') return { view, payload: hash.replace(/^#\/?open\/?/, '') };
  // How the cluster is had a page of its own beside Today.
  if (view === 'status') return { view: 'operation' };
  // The page was called Wizard before; its old links still open it.
  if ((view === 'design' || view === 'wizard') && isOneOf(WIZARD_STEPS, sub))
    return { view: 'wizard', step: sub };
  if (view === 'change') {
    const out = /^remove-(\d{1,2})$/.exec(sub ?? '');
    if (out) return { view, remove: Number(out[1]) };
    const m = /^(osd|boot-disk|pool-disk|server)-(\d+)$/.exec(sub ?? '');
    const pool = m?.[1] === 'pool-disk' && sub2 ? { pool: decodeURIComponent(sub2) } : {};
    const r = m && RepairSchema.safeParse({ kind: m[1], node: Number(m[2]), ...pool });
    return r?.success ? { view, repair: r.data } : { view };
  }
  if (view === 'compare') {
    const [a, b] = [parseRef(sub), parseRef(sub2)];
    return a && b ? { view, a, b } : { view };
  }
  if (view === 'customers')
    return /^(own|[0-9a-f]{12})$/.test(sub ?? '') ? { view, customer: sub! } : { view };
  // Servers that are there had a way of their own before.
  if (view === 'start' && sub === 'existing') return { view, with: 'new' };
  if (view === 'start') return isOneOf(START_WITH, sub) ? { view, with: sub } : { view };
  if (view === 'guests' && sub === 'guide') return { view, guide: true };
  if (view === 'guests' && sub === 'table') return { view, table: true };
  if (view === 'guests')
    return /^[1-9]\d{2,8}$/.test(sub ?? '')
      ? { view, guest: Number(sub), ...(sub2 === 'move' ? { leave: true as const } : {}) }
      : { view };
  if (view === 'maintenance' && /^[1-9]\d?$/.test(sub ?? '')) return { view, node: Number(sub) };
  if (view === 'trouble' && /^server-[1-9]\d?$/.test(sub ?? ''))
    return { view, node: Number(sub!.slice('server-'.length)) };
  if (view === 'trouble' || view === 'bring-back' || view === 'loss')
    return /^[1-9]\d{2,8}$/.test(sub ?? '') ? { view, guest: Number(sub) } : { view };
  if (view === 'servers')
    return /^[1-9]\d?$/.test(sub ?? '') ? { view, node: Number(sub) } : { view };
  // More kinds than TypeScript takes apart by itself; each is one of `Route`.
  if (isOneOf(PLAIN_VIEWS, view)) return { view } as Route;
  // Once the last stage of the plan.
  if (view === 'output' && sub === 'operate') return { view: 'operation' };
  if (view === 'output')
    return {
      view,
      tab: isOneOf(OUTPUT_TABS, sub)
        ? sub
        : sub && Object.hasOwn(LEGACY_TABS, sub)
          ? LEGACY_TABS[sub]!
          : 'overview',
    };
  return DEFAULT_ROUTE;
}

export function toHash(route: Route): string {
  if (isPlain(route)) return `#/${route.view}`;
  if (route.view === 'guests' && route.guide) return '#/guests/guide';
  if (route.view === 'guests' && route.table) return '#/guests/table';
  if (route.view === 'guests')
    return route.guest ? `#/guests/${route.guest}${route.leave ? '/move' : ''}` : '#/guests';
  if (route.view === 'maintenance') return `#/maintenance/${route.node}`;
  if (route.view === 'trouble' && route.node) return `#/trouble/server-${route.node}`;
  if (route.view === 'trouble' || route.view === 'bring-back' || route.view === 'loss')
    return route.guest ? `#/${route.view}/${route.guest}` : `#/${route.view}`;
  if (route.view === 'customers')
    return route.customer ? `#/customers/${route.customer}` : '#/customers';
  if (route.view === 'servers') return route.node ? `#/servers/${route.node}` : '#/servers';
  if (route.view === 'change')
    return route.repair
      ? `#/change/${route.repair.kind}-${route.repair.node}${route.repair.pool ? `/${encodeURIComponent(route.repair.pool)}` : ''}`
      : route.remove
        ? `#/change/remove-${route.remove}`
        : '#/change';
  if (route.view === 'compare')
    return route.a && route.b ? `#/compare/${refText(route.a)}/${refText(route.b)}` : '#/compare';
  if (route.view === 'start') return route.with ? `#/start/${route.with}` : '#/start';
  if (route.view === 'open') return `#/open/${route.payload}`;
  return route.view === 'wizard' ? `#/design/${route.step}` : `#/output/${route.tab}`;
}

function isOneOf<T extends string>(list: readonly T[], value: string | undefined): value is T {
  return value !== undefined && (list as readonly string[]).includes(value);
}
