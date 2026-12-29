import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { nicsByServer } from '../../engine/perServer.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { scrollBehavior } from '../../lib/scroll.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, derive, isHomelab } from '../../model/derive.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  NIC_SPEEDS,
  type NicSpeed,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { OwnPorts } from './OwnPorts.tsx';
import { PortPicture } from './PortPicture.tsx';
import { PortsTable } from './PortsTable.tsx';
import { useNetworkTable } from './useNetworkTable.ts';
import { useOutcomes } from './useOutcomes.ts';

/** Ports slower than this have no RDMA, so nobody is asked. */
const RDMA_GBPS = 25;

/** Everything that changes the ports, folded under the table. */
const SETTINGS = 'port-settings';

/** “Server ports”: which ones there are, what each carries, and the switch it goes to. */
export function PortsSection() {
  const config = useProject((s) => s.config);
  const updateMeta = useProject((s) => s.updateMeta);
  const addNicGroup = useProject((s) => s.addNicGroup);
  const updateNicGroup = useProject((s) => s.updateNicGroup);
  const removeNicGroup = useProject((s) => s.removeNicGroup);
  const { network } = config;
  const d = useMemo(() => derive(config), [config]);
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const locale = useLocale();
  const table = useNetworkTable();
  const [host, setHost] = useState<string | null>(null);
  const arrange = (of: string) => {
    setHost(of);
    const el = document.getElementById(SETTINGS);
    if (!(el instanceof HTMLDetailsElement)) return;
    el.open = true;
    window.setTimeout(
      () =>
        el
          .querySelector('[data-field="network.portLayout"]')
          ?.scrollIntoView({ block: 'center', behavior: scrollBehavior() }),
      0,
    );
  };
  const settings = (
    <>
      <SubPanel
        title={n.portsTitle}
        field="network.nicGroups"
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <ServerMark field="network.nicGroups" />
            <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
              {n.nicsPerNode(d.totalNics)}
            </span>
          </span>
        }
      >
        {/* Wrong for an imported cluster whose servers differ: they are listed below. */}
        <PanelRow cols={1} note={network.nodePorts ? undefined : n.nicsDescription}>
          <ul className="flex flex-col gap-2">
            {network.nicGroups.map((group, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-1.5 gap-y-2 sm:gap-3">
                <NumberStepper
                  value={group.count}
                  min={1}
                  max={MAX_NICS_PER_GROUP}
                  onChange={(count) => updateNicGroup(i, { count })}
                  ariaLabel={n.nicCountAria(i + 1)}
                />
                <span className="text-sm text-slate-600 max-sm:hidden dark:text-slate-400">×</span>
                <select
                  aria-label={n.nicSpeedAria(i + 1)}
                  value={group.speed}
                  onChange={(e) => updateNicGroup(i, { speed: e.target.value as NicSpeed })}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm sm:px-3 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                >
                  {NIC_SPEEDS.map((sp) => (
                    <option key={sp} value={sp}>
                      {t.common.num(NIC_SPEED_LABEL[sp])}
                    </option>
                  ))}
                </select>
                {(NIC_SPEED_GBPS[group.speed] >= RDMA_GBPS || group.rdma) && (
                  <label
                    className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400"
                    title={n.rdmaHint}
                  >
                    <input
                      type="checkbox"
                      checked={group.rdma ?? false}
                      onChange={(e) => updateNicGroup(i, { rdma: e.target.checked })}
                      aria-label={n.rdmaAria(i + 1)}
                      className="accent-accent-500"
                    />
                    <span className="font-mono">RDMA</span>
                  </label>
                )}
                <Button
                  variant="ghost"
                  aria-label={n.removeRowAria(i + 1)}
                  icon={<Trash2 className="h-4 w-4" />}
                  onClick={() => removeNicGroup(i)}
                  disabled={network.nicGroups.length <= 1}
                />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={<Plus className="h-4 w-4" />}
              onClick={() => addNicGroup()}
              disabled={network.nicGroups.length >= MAX_NIC_GROUPS}
            >
              {n.addNicRow}
            </Button>
            <div data-section="read-servers" className="scroll-mt-64">
              <InventoryButton />
            </div>
          </div>
        </PanelRow>
        {d.totalNics === 1 && !isHomelab(config) && (
          <PanelRow cols={1}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600 dark:text-slate-400">
              {t.wizard.purpose.onePort}
              <Button onClick={() => updateMeta({ purpose: 'homelab' })}>
                {t.wizard.purpose.itIsHomelab}
              </Button>
            </p>
          </PanelRow>
        )}
      </SubPanel>
      <OwnPorts />

      <PortPicture host={host} onHost={setHost} />
    </>
  );
  return (
    <FormSection
      id="ports"
      title={g.titles.ports}
      question={g.questions.ports}
      terms={['bond', 'lacp']}
    >
      <div data-field="network.noCable" className="flex flex-col gap-4">
        {table ? <PortsTable table={table} onArrange={arrange} /> : settings}
      </div>
      {table && (
        <Fold id={SETTINGS} title={t.wizard.portTable.settings} text={nicsByServer(config, locale)}>
          {settings}
        </Fold>
      )}
      <Outcomes items={outcomes.ports} />
    </FormSection>
  );
}
