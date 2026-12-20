import { useCallback, useSyncExternalStore } from 'react';
import { RepairSchema, type Repair } from '../model/schema.ts';

/**
 * Hash-based navigation (`#/wizard/network`, `#/output/prepare`).
 * GitHub Pages serves only index.html, so path-based routing would 404 on reload;
 * the hash never reaches the server.
 */

export const WIZARD_STEPS = ['servers', 'cluster', 'network', 'storage', 'backup'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** Deployment plan stages in order, then the export page. */
export const OUTPUT_TABS = [
  'overview',
  'prepare',
  'node',
  'cluster',
  'verify',
  'operate',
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

export type Route =
  | { view: 'wizard'; step: WizardStep }
  | { view: 'output'; tab: OutputTab }
  | { view: 'compare' }
  /** A running cluster as a new project (v1.29). */
  | { view: 'import' }
  /** Sets up and repairs a UPS on running servers (v1.47). */
  | { view: 'ups' }
  /** The documents: overview, technical design, complete plan. */
  | { view: 'docs' }
  /** VMs and containers: all of them, or the one with this ID (v1.28). */
  | { view: 'guests'; guest?: number }
  /** A change to the running cluster (v1.8 item 4). */
  | { view: 'change'; repair?: Repair }
  /** A shared project in the link (see lib/shareLink.ts). */
  | { view: 'open'; payload: string };

export const DEFAULT_ROUTE: Route = { view: 'wizard', step: 'cluster' };

export function parseHash(hash: string): Route {
  const [view, sub] = hash.replace(/^#\/?/, '').split('/');
  if (view === 'open') return { view, payload: hash.replace(/^#\/?open\/?/, '') };
  if (view === 'wizard' && isOneOf(WIZARD_STEPS, sub)) return { view, step: sub };
  if (view === 'wizard') return DEFAULT_ROUTE;
  if (view === 'change') {
    const m = /^(osd|boot-disk|server)-(\d+)$/.exec(sub ?? '');
    const r = m && RepairSchema.safeParse({ kind: m[1], node: Number(m[2]) });
    return r?.success ? { view, repair: r.data } : { view };
  }
  if (view === 'guests')
    return /^[1-9]\d{2,8}$/.test(sub ?? '') ? { view, guest: Number(sub) } : { view };
  if (view === 'compare' || view === 'docs' || view === 'import' || view === 'ups') return { view };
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
  if (
    route.view === 'compare' ||
    route.view === 'docs' ||
    route.view === 'import' ||
    route.view === 'ups'
  )
    return `#/${route.view}`;
  if (route.view === 'guests') return route.guest ? `#/guests/${route.guest}` : '#/guests';
  if (route.view === 'change')
    return route.repair ? `#/change/${route.repair.kind}-${route.repair.node}` : '#/change';
  if (route.view === 'open') return `#/open/${route.payload}`;
  return route.view === 'wizard' ? `#/wizard/${route.step}` : `#/output/${route.tab}`;
}

function isOneOf<T extends string>(list: readonly T[], value: string | undefined): value is T {
  return value !== undefined && (list as readonly string[]).includes(value);
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const getHash = () => window.location.hash;

export function useRoute(): [Route, (route: Route) => void] {
  const hash = useSyncExternalStore(subscribe, getHash, () => '');
  const navigate = useCallback((route: Route) => {
    const next = toHash(route);
    if (window.location.hash !== next) {
      window.location.hash = next;
      window.scrollTo({ top: 0 });
    }
  }, []);
  return [parseHash(hash), navigate];
}
