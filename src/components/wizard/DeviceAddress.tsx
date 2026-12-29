import { useMemo } from 'react';
import { planDevices, type DeviceRef } from '../../engine/addressPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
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
  return (
    <Field label={t.backups.address} field={field}>
      {(id, hint) => (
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
      )}
    </Field>
  );
}
