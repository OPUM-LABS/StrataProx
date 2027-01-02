// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ExternalLink } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import {
  DATACENTER_FROM,
  WINDOWS_GUIDE_URL,
  WINDOWS_VIRTUAL_URL,
  type WindowsLicensing,
} from '../../model/windowsLicensing.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';

type NumberField = 'maxPerServer' | 'vcpusPerVm' | 'cals' | 'rdsCals';

/** Licences and activation of the Windows Server VMs (v1.21). */
export function WindowsDetails({ lic }: { lic: WindowsLicensing }) {
  const windows = useProject((s) => s.config.windows);
  const update = useProject((s) => s.updateWindows);
  const t = useT();
  const w = t.wizard.windows;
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
  const explain = (all: Record<string, { label: string; description: string }>) =>
    Object.values(all)
      .map((x) => `${x.label}: ${x.description}`)
      .join(' ');

  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800">
      <PanelRow cols={windows.channel === 'subscription' ? 2 : 1}>
        <Segmented
          field="windows.channel"
          label={w.channel}
          hint={explain(w.channels)}
          value={windows.channel}
          onChange={(channel) => update({ channel })}
          options={(['oem', 'volume', 'subscription'] as const).map((v) => ({
            value: v,
            label: w.channels[v].label,
          }))}
        />
        {windows.channel === 'subscription' && (
          <Segmented
            field="windows.basis"
            label={w.basis}
            hint={w.basisNote}
            value={windows.basis}
            onChange={(basis) => update({ basis })}
            options={(['cores', 'vms'] as const).map((v) => ({ value: v, label: w.bases[v] }))}
          />
        )}
      </PanelRow>
      <PanelRow>
        <Segmented
          field="windows.edition"
          label={w.edition}
          hint={lic.byVm ? undefined : w.cheaper(DATACENTER_FROM)}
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
      <p role="status" className="px-4 py-3 text-[13px]">
        {lic.total === null
          ? w.noCores
          : lic.byVm
            ? w.byVm(windows.vms, Math.max(8, windows.vcpusPerVm))
            : windows.edition === 'datacenter'
              ? w.byDatacenter(lic.servers, lic.cores!)
              : w.byStandard(lic.servers, lic.cores!, lic.sets, lic.perServer)}
      </p>
      {windows.channel !== 'oem' && (
        <PanelRow cols={1}>
          <Segmented
            field="windows.activation"
            label={w.activation}
            hint={explain(w.activations)}
            value={windows.activation}
            onChange={(activation) => update({ activation })}
            options={(['ad', 'kms', 'mak'] as const).map((v) => ({
              value: v,
              label: w.activations[v].label,
            }))}
          />
        </PanelRow>
      )}
      <PanelRow cols={3}>
        <Segmented
          field="windows.calType"
          label={w.calType}
          value={windows.calType}
          onChange={(calType) => update({ calType })}
          options={(['user', 'device'] as const).map((v) => ({ value: v, label: w.calTypes[v] }))}
        />
        {number('cals', 0, 100_000)}
        {number('rdsCals', 0, 100_000)}
      </PanelRow>
      <p className="px-4 py-3 text-[13px] text-slate-600 dark:text-slate-400">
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
    </div>
  );
}
