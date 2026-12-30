import { driversOf, isDrivers, isoChoices } from '../../engine/guestImages.ts';
import { useT } from '../../i18n/index.ts';
import type { Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';

/** The ISO a VM is installed from and, for Windows, the one with its drivers. */
export function IsoPicker({
  guest,
  onChange,
}: {
  guest: Guest;
  onChange: (patch: Partial<Guest>) => void;
}) {
  const servers = useProject((s) => s.servers);
  const t = useT().guests.create.iso;
  const choices = isoChoices(servers);
  if (!choices && !guest.iso)
    return (
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {Object.keys(servers).length > 0 ? t.unread : t.noServers}
      </p>
    );
  const pick = (
    label: string,
    hint: string,
    value: string | undefined,
    drivers: boolean,
    choose: (value: string | undefined) => void,
  ) => {
    const list = (choices ?? []).filter((c) => isDrivers(c.value) === drivers);
    return (
      <Field label={label} hint={hint}>
        {(id, describedBy) => (
          <select
            id={id}
            aria-describedby={describedBy}
            value={value ?? ''}
            onChange={(e) => choose(e.target.value || undefined)}
            className={inputClass}
          >
            <option value="">{t.none}</option>
            {value && !list.some((c) => c.value === value) && (
              <option value={value}>{value}</option>
            )}
            {list.map((c) => {
              const [storage, file] = c.value.split(':iso/');
              return (
                <option key={c.value} value={c.value}>
                  {file} ({storage}, {t.on(c.nodes.join(', '))})
                </option>
              );
            })}
          </select>
        )}
      </Field>
    );
  };
  return (
    <PanelRow bare cols={2}>
      {pick(t.title, t.hint, guest.iso, false, (iso) => onChange({ iso }))}
      {guest.kind === 'windows' &&
        pick(t.drivers, t.driversHint, driversOf(guest, servers), true, (driverIso) =>
          onChange({ driverIso }),
        )}
    </PanelRow>
  );
}
