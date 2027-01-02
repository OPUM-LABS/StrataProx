// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { routerSpeed } from '../../engine/router.ts';
import { routerFound, tellsMore } from '../../engine/routerFound.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { NIC_SPEEDS, type NicSpeed, type RouterConfig } from '../../model/schema.ts';
import { useConnections } from '../../store/connections.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/**
 * The firewall that routes: where it runs, and whether there are two. That it is one, and for which
 * networks, is said in the table above (RoutedBy.tsx).
 */
export function FirewallPanel() {
  const t = useT().wizard.router;
  const router = useProject((s) => s.config.network.router);
  const twoSwitches = useProject((s) => s.config.network.switch.redundantSwitches);
  const setRouter = useProject((s) => s.setRouter);
  if (router?.kind !== 'firewall') return null;
  const change = (patch: Partial<RouterConfig>) => setRouter({ ...router, ...patch });
  return (
    <SubPanel title={t.by.firewall} field="network.router">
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
          onChange={(pair) =>
            change({ pair, on: undefined, guests: router.guests.slice(0, pair ? 2 : 1) })
          }
        />
        {router.place === 'device' && !router.pair && twoSwitches && (
          <Toggle
            label={t.both}
            description={t.bothText}
            checked={router.bothSwitches === true}
            onChange={(bothSwitches) => change({ bothSwitches, on: undefined })}
          />
        )}
        {router.place === 'device' && <RouterPorts />}
        {router.place === 'vm' && <WhichVm router={router} onChange={change} />}
      </PanelRow>
    </SubPanel>
  );
}

/** A firewall StrataProx has seen already, to be taken over as the one that routes with one click. */
export function KnownRouter() {
  const t = useT().wizard.router.known;
  const router = useProject((s) => s.config.network.router);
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
    <Banner tone="info" title={t.title(found.names.join(', '))}>
      <p>{t[found.by]}</p>
      <div className="mt-2">
        <Button icon={<Check className="h-4 w-4" aria-hidden />} onClick={take}>
          {t.take}
        </Button>
      </div>
    </Banner>
  );
}

/** How fast its ports are; until somebody says it, they take what is free on the switches. */
function RouterPorts() {
  const T = useT();
  const t = T.netStart.have;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const setCable = useProject((s) => s.setDeviceCable);
  const speed = config.order?.cables?.router?.speed;
  const label = (s: NicSpeed) => T.common.num(NIC_SPEED_LABEL[s]);
  return (
    <Field
      label={T.wizard.router.speed}
      field="network.router.speed"
      hint={speed ? undefined : t.planned(label(routerSpeed(config, plan)))}
      className="max-w-60"
    >
      {(id, hint) => (
        <select
          id={id}
          aria-describedby={hint}
          className={inputClass}
          value={speed ?? ''}
          onChange={(e) => setCable('router', { speed: (e.target.value || undefined) as NicSpeed | undefined })} // prettier-ignore
        >
          <option value="">{t.unknown}</option>
          {NIC_SPEEDS.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </select>
      )}
    </Field>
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
