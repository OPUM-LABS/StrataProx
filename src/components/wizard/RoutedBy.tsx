import { useMemo } from 'react';
import { routedNetworks } from '../../engine/router.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Who routes one network, by its key in `router.routes`. Those of storage, Ceph and Corosync have
 * none: they stay among themselves. `null` is one of these.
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
  if (!router)
    return (
      <button
        type="button"
        title={t.say}
        aria-label={`${t.say}: ${name}`}
        className={`cursor-pointer underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400 ${muted}`}
        onClick={() => goToField('network', 'network.router')}
      >
        {t.open}
      </button>
    );
  if (!network) return <span className={muted}>–</span>;
  if (network.by === 'servers') return <span className={muted}>{t.bySdn}</span>;
  if (router.kind === 'switch') return <span className={muted}>{t.by.switch}</span>;
  const set = (way: string) => {
    const routes = { ...router.routes };
    if (way === 'switch' || way === 'none') routes[key] = way;
    else delete routes[key];
    setRouter({ ...router, routes });
  };
  return (
    <select
      aria-label={t.wayOf(name)}
      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
      value={network.by}
      onChange={(e) => set(e.target.value)}
    >
      <option value="router">{t.by[router.kind]}</option>
      <option value="switch">{t.by.switch}</option>
      <option value="none">{t.by.none}</option>
    </select>
  );
}
