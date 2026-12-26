import { Plus, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, derive, isHomelab } from '../../model/derive.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  NIC_SPEEDS,
  type NicSpeed,
} from '../../model/schema.ts';
import { goToSection } from '../../lib/sections.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Outcomes } from '../ui/Outcomes.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { InventoryButton } from './InventoryDialog.tsx';
import { OwnPorts } from './OwnPorts.tsx';
import { useOutcomes } from './useOutcomes.ts';

/** Ports slower than this have no RDMA, so nobody is asked. */
const RDMA_GBPS = 25;

/** “Ports & switches”: what is plugged in. Everything else in the step builds on it. */
export function PortsSection() {
  const config = useProject((s) => s.config);
  const updateMeta = useProject((s) => s.updateMeta);
  const updateSwitch = useProject((s) => s.updateSwitch);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const addNicGroup = useProject((s) => s.addNicGroup);
  const updateNicGroup = useProject((s) => s.updateNicGroup);
  const removeNicGroup = useProject((s) => s.removeNicGroup);
  const { network } = config;
  const d = useMemo(() => derive(config), [config]);
  const t = useT();
  const n = t.wizard.network;
  const g = t.wizard.guide;
  const { outcomes } = useOutcomes();
  const free = network.switch.portsPerSwitch;

  return (
    <FormSection
      id="ports"
      title={g.titles.ports}
      question={g.questions.ports}
      terms={['vlan', 'lacp', 'mlag']}
    >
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
              <li key={i} className="flex flex-wrap items-center gap-3">
                <NumberStepper
                  value={group.count}
                  min={1}
                  max={MAX_NICS_PER_GROUP}
                  onChange={(count) => updateNicGroup(i, { count })}
                  ariaLabel={n.nicCountAria(i + 1)}
                />
                <span className="text-sm text-slate-600 dark:text-slate-400">×</span>
                <select
                  aria-label={n.nicSpeedAria(i + 1)}
                  value={group.speed}
                  onChange={(e) => updateNicGroup(i, { speed: e.target.value as NicSpeed })}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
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

      <SubPanel title={n.switchTitle}>
        <PanelRow cols={1}>
          <Field
            field="network.switch.redundantSwitches"
            label={n.switchCount}
            hint={n.switchCountHint}
          >
            {(id, hint) => (
              <NumberStepper
                id={id}
                describedBy={hint}
                value={network.switch.redundantSwitches ? 2 : 1}
                min={1}
                max={2}
                onChange={(count) => updateSwitch({ redundantSwitches: count === 2 })}
              />
            )}
          </Field>
        </PanelRow>
        <PanelRow cols={1}>
          <Toggle
            field="network.switch.vlan8021q"
            label={n.vlanLabel}
            description={n.vlanDescription}
            checked={network.switch.vlan8021q}
            onChange={(vlan8021q) => updateSwitch({ vlan8021q })}
          />
        </PanelRow>
        <PanelRow cols={1}>
          <Toggle
            field="network.switch.lacp8023ad"
            label={n.lacpLabel}
            description={network.switch.redundantSwitches ? n.lacpTwoSwitches : n.lacpDescription}
            // With two switches it only works if they act as one, which StrataProx cannot know.
            always={network.switch.redundantSwitches}
            checked={network.switch.lacp8023ad}
            onChange={(lacp8023ad) => updateSwitch({ lacp8023ad })}
          />
        </PanelRow>
        <PanelRow cols={1}>
          <Toggle
            field="network.lldp"
            label={n.lldpLabel}
            description={n.lldpDescription}
            checked={network.lldp === true}
            onChange={(on) => updateNetwork({ lldp: on || undefined })}
          />
        </PanelRow>
      </SubPanel>
      <Fold
        title={n.portsPerSwitch}
        text={
          config.switchFaces ? g.titles.switchPorts : free > 0 ? String(free) : g.summary.notGiven
        }
      >
        {config.switchFaces ? (
          <div
            data-field="network.switch.portsPerSwitch"
            className="flex flex-col items-start gap-2 text-sm"
          >
            <p>{t.wizard.faces.counted}</p>
            <Button onClick={() => goToSection('switch-ports')}>{t.wizard.faces.goTo}</Button>
          </div>
        ) : (
          <Field
            field="network.switch.portsPerSwitch"
            label={n.portsPerSwitch}
            hint={n.portsPerSwitchHint}
          >
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={free}
                parse={integerParser(0, 1024, { emptyAs: 0 })}
                format={(v) => (v === 0 ? '' : String(v))}
                onCommit={(portsPerSwitch) => updateSwitch({ portsPerSwitch })}
                className="max-w-32"
                mono
              />
            )}
          </Field>
        )}
      </Fold>
      <Outcomes items={outcomes.switches} />
    </FormSection>
  );
}
