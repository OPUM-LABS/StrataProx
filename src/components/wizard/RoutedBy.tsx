// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { bridgeWay, netWay, routedByAll, routedNetworks, wayOf } from '../../engine/router.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import type { RouterConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const KINDS = ['router', 'firewall', 'switch'] as const;
/** Before an answer that counts for every network. */
const ALL = 'all:';

/** Who routes one network, to be read. */
export function RoutedText({
  of: key,
  told = false,
}: {
  of: string | null;
  /** Only who does, with a dot before it, and nothing where nobody does or has said it. */
  told?: boolean;
}) {
  const t = useT().wizard.router;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const way = key === null ? 'none' : wayOf(config, plan, key);
  if (told && (!way || way === 'none')) return null;
  if (way === null) return t.open;
  if (way === undefined) return '–';
  const text = way === 'servers' ? t.bySdnShort : t.by[way === 'router' ? (config.network.router?.kind ?? 'router') : way]; // prettier-ignore
  return told ? ` · ${text}` : text;
}

/**
 * Who routes one network, by its key in `router.routes`, and in the same list who routes all of
 * them: there is one device for it. Those of storage, Ceph and Corosync have none, as they stay
 * among themselves. `null` is one of these.
 */
export function RoutedBy({ of: key, name }: { of: string | null; name: string }) {
  const t = useT().wizard.router;
  const config = useProject((s) => s.config);
  const setRouter = useProject((s) => s.setRouter);
  const plan = useNetworkPlan();
  const { router } = config.network;
  const network = useMemo(
    () => routedNetworks(config, plan).find((n) => n.key === key),
    [config, plan, key],
  );
  if (key === null) return <span className={muted}>{t.by.none}</span>;
  const bridge = key.startsWith('bridge:') ? key.slice('bridge:'.length) : null;
  const net = key.startsWith('net:') ? key.slice('net:'.length) : null;
  /** Nobody has to route it, so each has an answer of its own. */
  const apart = bridge !== null || net !== null;
  if (router && !network && !apart) return <span className={muted}>–</span>;
  if (network?.by === 'servers') return <span className={muted}>{t.bySdn}</span>;
  const now = bridge !== null ? bridgeWay(config, bridge) : net !== null ? netWay(config, net) : network?.by; // prettier-ignore
  if (now === 'line') return <span className={muted}>{t.by.line}</span>;
  const set = (way: string) => {
    if (way === ALL) return setRouter(undefined);
    if (way.startsWith(ALL)) return setRouter(routedByAll(config, way.slice(ALL.length) as RouterConfig['kind'])); // prettier-ignore
    if (!router) return;
    const routes = { ...router.routes };
    if (way === 'switch' || way === 'none' || apart) routes[key] = way as 'router';
    else delete routes[key];
    setRouter({ ...router, routes });
  };
  /** A layer 3 switch routes every network it has; only these may be apart from it. */
  const ways = !router
    ? []
    : router.kind !== 'switch'
      ? (['router', 'switch', 'none'] as const)
      : apart
        ? (['switch', 'none'] as const)
        : (['switch'] as const);
  return (
    <select
      aria-label={t.wayOf(name)}
      className={`w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 ${now ? '' : 'text-slate-600 dark:text-slate-400'}`}
      value={now ?? ''}
      onChange={(e) => set(e.target.value)}
    >
      {!now && <option value="">{t.open}</option>}
      {ways.length > 0 && (
        <optgroup label={t.this}>
          {ways.map((w) => (
            <option key={w} value={w}>
              {t.by[w === 'router' ? router!.kind : w]}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label={t.all}>
        {KINDS.map((kind) => (
          <option key={kind} value={ALL + kind}>
            {t.forAll(t.by[kind])}
          </option>
        ))}
        {router && <option value={ALL}>{t.clear}</option>}
      </optgroup>
    </select>
  );
}
