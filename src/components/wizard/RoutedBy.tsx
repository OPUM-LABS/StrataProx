import { useMemo } from 'react';
import { routedNetworks } from '../../engine/router.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import type { RouterConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const KINDS = ['router', 'firewall', 'switch'] as const;
/** Before an answer that counts for every network. */
const ALL = 'all:';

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
  if (router && !network) return <span className={muted}>–</span>;
  if (network?.by === 'servers') return <span className={muted}>{t.bySdn}</span>;
  const set = (way: string) => {
    if (way === ALL) return setRouter(undefined);
    if (way.startsWith(ALL)) {
      const next: RouterConfig = { place: 'device', pair: false, guests: [], ...router, kind: way.slice(ALL.length) as RouterConfig['kind'] }; // prettier-ignore
      // Every network goes that way, also one that had another.
      delete next.routes;
      return setRouter(next);
    }
    if (!router) return;
    const routes = { ...router.routes };
    if (way === 'switch' || way === 'none') routes[key] = way;
    else delete routes[key];
    setRouter({ ...router, routes });
  };
  /** A layer 3 switch routes every network it has. */
  const single = router && router.kind !== 'switch';
  return (
    <select
      aria-label={t.wayOf(name)}
      className={`w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 ${router ? '' : 'text-slate-600 dark:text-slate-400'}`}
      value={network?.by ?? ''}
      onChange={(e) => set(e.target.value)}
    >
      {!router && <option value="">{t.open}</option>}
      {single && (
        <optgroup label={t.this}>
          <option value="router">{t.by[router.kind]}</option>
          <option value="switch">{t.by.switch}</option>
          <option value="none">{t.by.none}</option>
        </optgroup>
      )}
      {router?.kind === 'switch' && <option value="switch">{t.by.switch}</option>}
      <optgroup label={t.all}>
        {KINDS.map((kind) => (
          <option key={kind} value={ALL + kind}>
            {t.by[kind]}
          </option>
        ))}
        {router && <option value={ALL}>{t.clear}</option>}
      </optgroup>
    </select>
  );
}
