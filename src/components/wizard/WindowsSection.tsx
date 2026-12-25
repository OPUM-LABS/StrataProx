import { ExternalLink } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import {
  DATACENTER_FROM,
  WINDOWS_GUIDE_URL,
  WINDOWS_VIRTUAL_URL,
  windowsLicensing,
} from '../../model/windowsLicensing.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';

type NumberField = 'vms' | 'maxPerServer' | 'vcpusPerVm' | 'cals' | 'rdsCals';

/** Licences and activation of the Windows Server VMs (v1.21). */
export function WindowsSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateWindows);
  const t = useT();
  const w = t.wizard.windows;
  const g = t.wizard.guide;
  const { windows } = config;
  const lic = windowsLicensing(config);
  const onList =
    useProject((s) => s.moves)?.filter((m) => /windows server/i.test(m.os)).length ?? 0;

  const number = (key: NumberField, min = 0, max = 5000) => (
    <Field label={w[key]} hint={w.hints[key]} field={`windows.${key}`}>
      {(id, hint) => (
        <NumberStepper
          id={id}
          describedBy={hint}
          value={windows[key]}
          min={min}
          max={max}
          onChange={(n) => update({ [key]: n })}
        />
      )}
    </Field>
  );

  return (
    <FormSection id="windows" title={g.titles.windows} question={g.questions.windows}>
      {number('vms')}
      {onList > 0 && onList !== windows.vms && (
        <Button className="w-fit" onClick={() => update({ vms: onList })}>
          {t.moves.windowsOnList(onList)}
        </Button>
      )}
      {lic && (
        <>
          <Segmented
            field="windows.channel"
            label={w.channel}
            variant="cards"
            columns={3}
            value={windows.channel}
            onChange={(channel) => update({ channel })}
            options={(['oem', 'volume', 'subscription'] as const).map((v) => ({
              value: v,
              ...w.channels[v],
            }))}
          />
          <SubPanel title={w.licences}>
            {windows.channel === 'subscription' && (
              <PanelRow cols={1} note={w.basisNote}>
                <Segmented
                  field="windows.basis"
                  label={w.basis}
                  value={windows.basis}
                  onChange={(basis) => update({ basis })}
                  options={(['cores', 'vms'] as const).map((v) => ({
                    value: v,
                    label: w.bases[v],
                  }))}
                />
              </PanelRow>
            )}
            <PanelRow cols={2} note={lic.byVm ? undefined : w.cheaper(DATACENTER_FROM)}>
              <Segmented
                field="windows.edition"
                label={w.edition}
                value={windows.edition}
                onChange={(edition) => update({ edition })}
                options={[
                  { value: 'standard', label: 'Standard' },
                  { value: 'datacenter', label: 'Datacenter' },
                ]}
              />
              {lic.byVm
                ? number('vcpusPerVm', 1, 256)
                : lic.servers > 1 && windows.edition === 'standard' && number('maxPerServer')}
            </PanelRow>
            <div role="status" className="px-4 py-3 text-sm">
              <p className="font-medium">
                {lic.total === null ? w.noCores : w.total(t.common.num(String(lic.total)))}
              </p>
              {lic.total !== null && (
                <p className="text-slate-600 dark:text-slate-400">
                  {lic.byVm
                    ? w.byVm(windows.vms, Math.max(8, windows.vcpusPerVm))
                    : windows.edition === 'datacenter'
                      ? w.byDatacenter(lic.servers, lic.cores!)
                      : w.byStandard(lic.servers, lic.cores!, lic.sets, lic.perServer)}
                </p>
              )}
            </div>
          </SubPanel>
          {windows.channel !== 'oem' && (
            <Segmented
              field="windows.activation"
              label={w.activation}
              variant="cards"
              columns={3}
              value={windows.activation}
              onChange={(activation) => update({ activation })}
              options={(['ad', 'kms', 'mak'] as const).map((v) => ({
                value: v,
                ...w.activations[v],
              }))}
            />
          )}
          <SubPanel title={w.access}>
            <PanelRow cols={3}>
              <Segmented
                field="windows.calType"
                label={w.calType}
                value={windows.calType}
                onChange={(calType) => update({ calType })}
                options={(['user', 'device'] as const).map((v) => ({
                  value: v,
                  label: w.calTypes[v],
                }))}
              />
              {number('cals', 0, 100_000)}
              {number('rdsCals', 0, 100_000)}
            </PanelRow>
          </SubPanel>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {w.disclaimer}{' '}
            {[
              [WINDOWS_GUIDE_URL, w.guide],
              [WINDOWS_VIRTUAL_URL, w.virtualGuide],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="mr-2 inline-flex items-center gap-1 font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
              >
                {label}
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            ))}
          </p>
        </>
      )}
    </FormSection>
  );
}
