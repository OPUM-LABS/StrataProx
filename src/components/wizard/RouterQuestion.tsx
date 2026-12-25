import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { networkLabel, routedNetworks, type RoutedNetwork } from '../../engine/router.ts';
import { routerFound, tellsMore } from '../../engine/routerFound.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { RouterConfig } from '../../model/schema.ts';
import { useConnections } from '../../store/connections.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** What connects the networks: the internet router, a firewall or the switch, and for which. */
export function RouterQuestion() {
  const t = useT().wizard.router;
  const router = useProject((s) => s.config.network.router);
  const twoSwitches = useProject((s) => s.config.network.switch.redundantSwitches);
  const setRouter = useProject((s) => s.setRouter);
  const change = (patch: Partial<RouterConfig>) => router && setRouter({ ...router, ...patch });
  return (
    <SubPanel
      title={t.title}
      field="network.router"
      meta={
        router ? (
          <Button variant="ghost" className="text-xs!" onClick={() => setRouter(undefined)}>
            {t.clear}
          </Button>
        ) : (
          <span className={muted}>{t.unset}</span>
        )
      }
    >
      <Known router={router} />
      <PanelRow cols={1} note={t.text}>
        <Segmented
          label={t.title}
          hideLabel
          variant="cards"
          columns={3}
          value={router?.kind ?? null}
          onChange={(kind) =>
            setRouter({ place: 'device', pair: false, guests: [], ...router, kind })
          }
          options={(['router', 'firewall', 'switch'] as const).map((value) => ({
            value,
            label: t.kinds[value].label,
            description: t.kinds[value].text,
          }))}
        />
      </PanelRow>
      {router?.kind === 'firewall' && (
        <PanelRow cols={1}>
          <Segmented
            label={t.place}
            value={router.place}
            onChange={(place) => change({ place })}
            options={[
              { value: 'device', label: t.device },
              { value: 'vm', label: t.vm },
            ]}
          />
          <Toggle
            label={t.pair}
            description={t.pairText}
            checked={router.pair}
            onChange={(pair) => change({ pair, guests: router.guests.slice(0, pair ? 2 : 1) })}
          />
          {router.place === 'device' && !router.pair && twoSwitches && (
            <Toggle
              label={t.both}
              description={t.bothText}
              checked={router.bothSwitches === true}
              onChange={(bothSwitches) => change({ bothSwitches })}
            />
          )}
          {router.place === 'vm' && <WhichVm router={router} onChange={change} />}
        </PanelRow>
      )}
      {router && router.kind !== 'switch' && <Ways router={router} onChange={change} />}
    </SubPanel>
  );
}

/** A firewall StrataProx has seen already, to be taken over with one click. */
function Known({ router }: { router: RouterConfig | undefined }) {
  const t = useT().wizard.router.known;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const devices = useProject((s) => s.devices);
  const setRouter = useProject((s) => s.setRouter);
  const setDevices = useProject((s) => s.setDevices);
  const { state } = useConnections();
  const found = useMemo(() => {
    const connected = new Map((state?.servers ?? []).filter((s) => s.firewall).map((s) => [s.id, s.last?.name || s.address])); // prettier-ignore
    return routerFound(config, servers, devices, connected);
  }, [config, servers, devices, state]);
  if (!found || !tellsMore(router, found)) return null;
  const take = () => {
    setRouter({ ...router, ...found.router, ...(router?.routes ? { routes: router.routes } : {}) });
    // From now on it is the one of the design.
    if (found.connection && devices)
      setDevices(devices.map((d) => (d.connection === found.connection && !d.of ? { ...d, of: 'router' } : d))); // prettier-ignore
  };
  return (
    <div className="px-4 py-3.5">
      <Banner tone="info" title={t.title(found.names.join(', '))}>
        <p>{t[found.by]}</p>
        <div className="mt-2">
          <Button icon={<Check className="h-4 w-4" aria-hidden />} onClick={take}>
            {t.take}
          </Button>
        </div>
      </Banner>
    </div>
  );
}

type PartProps = { router: RouterConfig; onChange: (patch: Partial<RouterConfig>) => void };

/** The VMs of the project that are the firewall. */
function WhichVm({ router, onChange }: PartProps) {
  const t = useT().wizard.router;
  const guests = useProject((s) => s.guests);
  const vms = guests.filter((g) => g.kind !== 'container' && !g.draft);
  if (vms.length === 0) return null;
  const pick = (i: number, id: number | null) => {
    const next = [...router.guests];
    if (id === null) next.splice(i, 1);
    else next[i] = id;
    onChange({ guests: next.filter((x) => x !== undefined) });
  };
  const places = router.pair && router.guests.length > 0 ? [0, 1] : [0];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {places.map((i) => (
        <Field key={i} label={t.which(i)} {...(i === 0 ? { hint: t.whichHint } : {})}>
          {(id, hint) => (
            <select
              id={id}
              aria-describedby={hint}
              className={inputClass}
              value={router.guests[i] ?? ''}
              onChange={(e) => pick(i, e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">{t.noGuest}</option>
              {vms
                .filter((g) => g.id === router.guests[i] || !router.guests.includes(g.id))
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.id})
                  </option>
                ))}
            </select>
          )}
        </Field>
      ))}
    </div>
  );
}

/** Each network with a way out, and which one. */
function Ways({ router, onChange }: PartProps) {
  const t = useT().wizard.router;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const networks = useMemo(() => routedNetworks(config, plan), [config, plan]);
  const set = (n: RoutedNetwork, way: string) => {
    const routes = { ...router.routes };
    if (way === 'switch' || way === 'none') routes[n.key] = way;
    else delete routes[n.key];
    onChange({ routes });
  };
  return (
    <PanelRow cols={1} note={t.networksNote}>
      <h4 className="text-sm font-medium">{t.networks}</h4>
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {networks.map((n) => {
          const name = networkLabel(n, locale);
          return (
            <li key={n.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 flex-1 basis-48">
                <span className="text-sm">{name}</span>
                <span className={`block font-mono ${muted}`}>
                  {[n.vlan === null ? '' : t.vlan(n.vlan), n.subnet].filter(Boolean).join(' · ')}
                </span>
              </span>
              {n.by === 'servers' ? (
                <span className="text-sm">{t.bySdn}</span>
              ) : (
                <select
                  aria-label={t.wayOf(name)}
                  className={`${inputClass} max-w-64`}
                  value={n.by}
                  onChange={(e) => set(n, e.target.value)}
                >
                  <option value="router">{t.by[router.kind]}</option>
                  <option value="switch">{t.by.switch}</option>
                  <option value="none">{t.by.none}</option>
                </select>
              )}
            </li>
          );
        })}
      </ul>
    </PanelRow>
  );
}
