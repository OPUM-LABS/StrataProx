// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { planDevices, type DeviceRef, deviceConflicts } from '../../engine/addressPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { parseDevice } from './parseDevice.ts';

/** The address of one device beside the servers, the same value as in the IP plan. */
export function DeviceAddress({
  kind,
  field,
}: {
  kind: Exclude<DeviceRef['kind'], 'nas' | 'portal' | 'ups' | 'own'>;
  field: string;
}) {
  const config = useProject((s) => s.config);
  const set = useProject((s) => s.setDeviceAddresses);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT();
  const device = useMemo(
    () => planDevices(config, plan, locale).find((d) => d.ref.kind === kind),
    [config, plan, locale, kind],
  );
  const taken = useMemo(() => deviceConflicts(config, plan, locale), [config, plan, locale]);
  return (
    <Field label={t.backups.address} field={field}>
      {(id, hint) => (
        <>
          <ValidatedInput
            id={id}
            describedBy={hint}
            value={device?.address ?? ''}
            parse={parseDevice}
            onCommit={(address) => set([{ ref: { kind }, address }])}
            placeholder={
              device?.suggestion ? t.wizard.ipPlan.suggestion(device.suggestion) : undefined
            }
            className="max-w-60"
            mono
          />
          {taken
            .filter((x) => x.key === device?.key)
            .map((x) => (
              <p key={x.other} role="alert" className="text-sm text-red-700 dark:text-red-400">
                {t.wizard.addressTable.inUse(x.other)}
              </p>
            ))}
          {device?.suggestion && !device.address && (
            <Button
              className="mt-1.5 px-2! py-1! text-xs!"
              icon={<Check className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => set([{ ref: { kind }, address: device.suggestion! }])}
            >
              {t.wizard.ipPlan.useSuggestions(1)}: {device.suggestion}
            </Button>
          )}
        </>
      )}
    </Field>
  );
}
