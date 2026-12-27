import { powerPlan, roomWatts, wattsOfVa, wellFilled } from '../../engine/power.ts';
import { useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import type { RoomUps as RoomUpsConfig, ServerRoom } from '../../model/schema.ts';
import { upsKind, upsRooms, withRoomUps } from '../../model/ups.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { parseDevice } from './parseDevice.ts';

const parseVa = integerParser(0, 1_000_000, { emptyAs: 0 });

/** What holds the power of a room: how many UPSs, how large, how long, and what hangs on them. */
export function RoomUps({ room, beside }: { room: ServerRoom; beside: boolean }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeRooms);
  const t = useT();
  const u = t.rooms.ups;
  const num = (n: number) => t.common.num(String(Math.round(n)));
  const kind = upsKind(config, room);
  const mine = upsRooms(config).find((r) => r.room === room);
  const planned = powerPlan(config)?.rooms.find((r) => r.room === room);
  const watts = roomWatts(config, room);
  const set = (patch: Partial<RoomUpsConfig>, quiet = false) =>
    change((c) => withRoomUps(c, room, patch), quiet);
  const max = mine?.va ? wattsOfVa(mine.va) : null;
  const part = max !== null && watts !== null ? watts / max : null;
  const state = part === null || watts! <= wellFilled(mine!.va!) ? 'ok' : part <= 1 ? 'tight' : 'full'; // prettier-ignore
  const FILL = { ok: 'bg-emerald-600', tight: 'bg-amber-500', full: 'bg-red-600' };
  const missing = kind === 'none' && upsRooms(config).length > 0;
  return (
    <div
      data-field={`power.ups.${room}`}
      className={`flex flex-col gap-3 border-t border-slate-200 px-4 py-3.5 dark:border-slate-800 ${beside ? '@2xl:border-t-0 @2xl:border-l @2xl:pt-0' : ''}`}
    >
      <Segmented
        field="power.ups"
        label={u.title}
        hint={u.hint}
        value={kind}
        onChange={(ups) => set({ ups })}
        options={(['none', 'one', 'two'] as const).map((value) => ({
          value,
          label: u.kinds[value],
        }))}
      />
      {part !== null && (
        // The numbers below say the same.
        <div aria-hidden className="h-3 overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-700">
          <div
            className={`h-full ${FILL[state]}`}
            style={{ width: `${Math.min(100, part * 100).toFixed(1)}%` }}
          />
        </div>
      )}
      {(watts !== null || mine) && (
        <p
          className={`text-[13px] ${state === 'ok' ? '' : 'font-medium text-amber-800 dark:text-amber-300'}`}
        >
          {watts === null
            ? u.open
            : !mine
              ? u.draws(num(watts))
              : max === null
                ? u.needs(num(watts), num(planned!.va!))
                : u.load(num(watts), num(max))}
        </p>
      )}
      {missing && (
        <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">{u.missing}</p>
      )}
      {mine && (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <Field label={u.va} hint={u.vaHint}>
            {(id, hint) => (
              <span className="block w-32">
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={mine.va ?? 0}
                  parse={parseVa}
                  format={(n) => (n === 0 ? '' : String(n))}
                  // How large it is means nothing to the servers.
                  onCommit={(va) => set({ va: va || undefined } as Partial<RoomUpsConfig>, true)}
                  placeholder={planned?.va && mine.va === null ? num(planned.va) : ''}
                  mono
                />
              </span>
            )}
          </Field>
          <Field label={u.runtime} hint={u.runtimeHint} field="power.runtimeMin">
            {(id, hint) => (
              <NumberStepper
                id={id}
                describedBy={hint}
                value={mine.runtimeMin}
                min={1}
                max={480}
                onChange={(runtimeMin) => set({ runtimeMin })}
              />
            )}
          </Field>
          {config.power.connection === 'network' &&
            mine.addresses.map((address, i) => (
              <Field
                key={i}
                label={u.address(i + 1, mine.addresses.length === 1)}
                hint={u.addressHint}
              >
                {(id, hint) => (
                  <span className="block w-44">
                    <ValidatedInput
                      id={id}
                      describedBy={hint}
                      value={address}
                      parse={parseDevice}
                      onCommit={(next) =>
                        set({ addresses: mine.addresses.map((a, k) => (k === i ? next : a)) })
                      }
                      mono
                    />
                  </span>
                )}
              </Field>
            ))}
        </div>
      )}
    </div>
  );
}
