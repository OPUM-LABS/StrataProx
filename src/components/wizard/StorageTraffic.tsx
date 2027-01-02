// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { pathedSans, twoStorageNetworks } from '../../model/inactive.ts';
import { useMemo } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { jumboBlocked } from '../../engine/networkUse.ts';
import { sameOutcome } from '../../engine/portPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { Callout } from './Callout.tsx';
import { useInactive } from './useInactive.ts';

/** How the servers reach their storage: links of its own, larger packets, or a full mesh. */
export function StorageTraffic() {
  const storage = useProject((s) => s.config.storage);
  const jumbo = useProject((s) => s.config.network.jumboFramesStorage);
  const isCluster = useProject((s) => s.config.cluster.deployment === 'cluster');
  const nodeCount = useProject((s) => s.config.cluster.nodeCount);
  const pveVersion = useProject((s) => s.config.meta.pveVersion);
  const update = useProject((s) => s.updateStorage);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const isMesh = isCluster && storage.storageTopology === 'full-mesh';
  const t = useT();
  const s = t.storage.step;
  const n = t.wizard.network;
  const off = useInactive();
  const labels = t.common.labels;
  const config = useProject((x) => x.config);
  const plan = useNetworkPlan();
  const blocked = jumboBlocked(config, plan);
  const servers = allNodes(config).length;
  const changeStorages = useProject((x) => x.changeStorages);
  /** The ports are the same with it and without. */
  const same = useMemo(() => {
    const other = {
      ...config,
      storage: {
        ...config.storage,
        dedicatedStorageNetwork: !config.storage.dedicatedStorageNetwork,
      },
    };
    return sameOutcome(config, other);
  }, [config]);
  return (
    <>
      <Toggle
        field="storage.dedicatedStorageNetwork"
        label={s.dedicatedLabel}
        description={s.dedicatedDesc}
        checked={storage.dedicatedStorageNetwork}
        onChange={(dedicatedStorageNetwork) => update({ dedicatedStorageNetwork })}
        inactive={off('storage.dedicatedStorageNetwork') ?? (same ? s.dedicatedSame : undefined)}
      />
      {pathedSans(config).length > 0 && (
        <Toggle
          field="storage.twoNetworks"
          label={s.twoNetworks}
          description={s.twoNetworksText}
          checked={twoStorageNetworks(config)}
          onChange={(on) =>
            changeStorages((c) => {
              const next = { ...c.storage };
              if (on) next.twoNetworks = true;
              else delete next.twoNetworks;
              return { ...c, storage: next };
            })
          }
        />
      )}
      <Toggle
        field="network.jumboFramesStorage"
        label={n.jumboLabel}
        description={n.jumboDescription}
        checked={jumbo}
        onChange={(jumboFramesStorage) => updateNetwork({ jumboFramesStorage })}
        inactive={off('network.jumboFramesStorage')}
      />
      {blocked.map(({ link, hosts }) => (
        <Callout key={link}>
          {t.wizard.serverPorts.jumboNot(
            link,
            hosts.length === servers ? '' : hosts.join(', '),
            config.network.addressing.vlans.management.id !== null,
          )}
        </Callout>
      ))}

      {isCluster && (
        <Segmented
          field="storage.storageTopology"
          label={s.topologyLabel}
          variant="cards"
          value={storage.storageTopology}
          onChange={(storageTopology) => update({ storageTopology })}
          inactive={off('storage.storageTopology')}
          options={[
            {
              value: 'switched',
              label: s.switched,
              description: s.switchedDesc,
            },
            {
              value: 'full-mesh',
              label: s.fullMesh,
              description: s.fullMeshDesc(nodeCount - 1),
            },
          ]}
        />
      )}

      {isMesh && (
        <SubPanel title={s.fullMesh}>
          <PanelRow cols={1}>
            <Segmented
              field="storage.meshMode"
              label={s.meshModeLabel}
              variant="cards"
              value={storage.meshMode}
              onChange={(meshMode) => update({ meshMode })}
              inactive={off('storage.meshMode')}
              options={[
                {
                  value: 'frr-openfabric',
                  label: labels.meshMode['frr-openfabric'],
                  badge: s.recommended,
                  description: s.meshModeDesc['frr-openfabric'],
                },
                {
                  value: 'frr-ospf',
                  label: labels.meshMode['frr-ospf'],
                  description: s.meshModeDesc['frr-ospf'],
                },
                {
                  value: 'routed-simple',
                  label: labels.meshMode['routed-simple'],
                  description: s.meshModeDesc['routed-simple'],
                },
                {
                  value: 'broadcast-bond',
                  label: labels.meshMode['broadcast-bond'],
                  description: s.meshModeDesc['broadcast-bond'],
                },
              ]}
              columns={2}
            />
          </PanelRow>
          <PanelRow cols={1}>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              <p className="font-medium text-slate-700 dark:text-slate-200">{s.meshCompareTitle}</p>
              <p className="mt-0.5">{s.meshCompare}</p>
            </div>
          </PanelRow>
          <PanelRow cols={1}>
            <Callout>
              {pveVersion === 9 ? (
                <>
                  {s.pve9Before} <strong>{s.pve9Fabric}</strong> {s.pve9After}
                </>
              ) : (
                <>
                  {s.pve8Install} <code>frr</code>
                  {s.pve8Enable} <code>/etc/frr/daemons</code> {s.pve8Deploy}{' '}
                  <code>/etc/frr/frr.conf</code> {s.pve8After}
                </>
              )}{' '}
              {s.corosyncOff}
            </Callout>
          </PanelRow>
        </SubPanel>
      )}
    </>
  );
}
