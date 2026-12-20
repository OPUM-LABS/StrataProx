import { powerPlan } from '../../engine/power.ts';
import { useT } from '../../i18n/index.ts';
import { decimalParser } from '../../lib/parsers.ts';
import { isTwoSites } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseServer = decimalParser(0, 20_000, { unit: 'W', emptyAs: 0 });
const parseOther = decimalParser(0, 100_000, { unit: 'W', emptyAs: 0 });
const formatWatts = (n: number) => (n === 0 ? '' : String(n));

/** UPS: how many, how big, and how the servers hear from it (v1.20). */
export function PowerSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updatePower);
  const t = useT();
  const p = t.wizard.backup.power;
  const g = t.wizard.guide;
  const { power } = config;
  const plan = powerPlan(config);
  const va = Math.max(0, ...(plan?.rooms.map((r) => r.va ?? 0) ?? []));

  return (
    <FormSection id="power" title={g.titles.power} question={g.questions.power}>
      <Segmented
        field="power.ups"
        label={p.ups}
        hideLabel
        variant="cards"
        columns={3}
        value={power.ups}
        onChange={(ups) => update({ ups })}
        options={(['none', 'one', 'two'] as const).map((v) => ({ value: v, ...p.options[v] }))}
      />
      {plan && (
        <SubPanel title={p.ups}>
          <PanelRow
            cols={3}
            note={[
              va > 0 ? p.size(plan.count, t.common.num(String(va))) : p.sizeOpen,
              isTwoSites(config) ? p.perRoom : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <Field label={p.serverWatts} hint={p.serverWattsHint} field="power.serverWatts">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={power.serverWatts}
                  parse={parseServer}
                  format={formatWatts}
                  onCommit={(w) => update({ serverWatts: Math.round(w) })}
                  mono
                />
              )}
            </Field>
            <Field label={p.otherWatts} hint={p.otherWattsHint} field="power.otherWatts">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={power.otherWatts}
                  parse={parseOther}
                  format={formatWatts}
                  onCommit={(w) => update({ otherWatts: Math.round(w) })}
                  mono
                />
              )}
            </Field>
            <Field label={p.runtime} hint={p.runtimeHint} field="power.runtimeMin">
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={power.runtimeMin}
                  min={1}
                  max={480}
                  onChange={(runtimeMin) => update({ runtimeMin })}
                />
              )}
            </Field>
          </PanelRow>
          <PanelRow cols={1} note={p.connectionHint}>
            <Segmented
              field="power.connection"
              label={p.connection}
              value={power.connection}
              onChange={(connection) => update({ connection })}
              options={[
                { value: 'network', label: p.network },
                { value: 'usb', label: p.usb },
              ]}
            />
          </PanelRow>
        </SubPanel>
      )}
      <a
        href="#/ups"
        onClick={() => window.scrollTo({ top: 0 })}
        className="w-fit text-sm font-medium text-accent-700 hover:underline dark:text-accent-400"
      >
        {t.ups.link} →
      </a>
    </FormSection>
  );
}
