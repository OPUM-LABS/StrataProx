import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { isFree, nextFree, type PlacedDevice, type RackPlan } from '../../engine/rackPlan.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { RackItemSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceNameInput } from './DeviceNameInput.tsx';
import { useMoveDevice } from './useMoveDevice.ts';

const parseItem = zodParser(RackItemSchema.shape.name);

/** What can be said about the device that was clicked: height, power supplies and place. */
export function RackDevicePanel({
  plan,
  chosen,
  onMoved,
  onClose,
}: {
  plan: RackPlan;
  chosen: string;
  onMoved: (text: string) => void;
  onClose: () => void;
}) {
  const racks = useProject((s) => s.config.racks);
  const update = useProject((s) => s.updateRacks);
  const { racks: s, names } = useT().wizard;
  const running = useProject((st) => st.config.meta.running === true);
  const move = useMoveDevice(onMoved);
  const rack = plan.racks.find((r) => r.devices.some((d) => d.key === chosen));
  const placed = rack?.devices.find((d) => d.key === chosen);
  const device = placed ?? plan.homeless.find((d) => d.key === chosen);
  if (!device) return null;

  const own = racks?.own?.find((o) => o.id === device.key);
  const setUnits = (units: number) =>
    own
      ? update({ own: racks!.own!.map((o) => (o === own ? { ...o, units } : o)) })
      : update({ units: { ...racks?.units, [device.key]: units } });
  const setFeeds = (feeds: number) =>
    own
      ? update({ own: racks!.own!.map((o) => (o === own ? { ...o, feeds } : o)) })
      : update({ feeds: { ...racks?.feeds, [device.key]: feeds } });
  const servers = [...plan.racks.flatMap((r) => r.devices), ...plan.homeless].filter((d) => d.kind === 'server'); // prettier-ignore
  const step = (d: PlacedDevice, up: boolean) => {
    const at = nextFree(rack!, d, up);
    return (
      <Button
        disabled={at === null}
        icon={up ? <ArrowUp className="h-4 w-4" aria-hidden /> : <ArrowDown className="h-4 w-4" aria-hidden />} // prettier-ignore
        onClick={() => move(d, { rack: rack!.index, at: at! })}
      >
        {up ? s.up : s.down}
      </Button>
    );
  };
  /** Other racks of the room with room for it, and where. */
  const others = plan.racks
    .filter((r) => r.room === device.room)
    .flatMap((r) => {
      if (r === rack) return [{ r, at: placed!.at }];
      for (let at = r.units - device.units + 1; at >= 1; at--)
        if (isFree(r, at, device.units)) return [{ r, at }];
      return [];
    });
  return (
    <FloatingCard
      title={device.name}
      anchor={`[data-device="${device.key}"]`}
      side="beside"
      spot={rack?.id ?? ''}
      width={320}
      onArrow={(up) => {
        const at = placed ? nextFree(rack!, placed, up) : null;
        if (at !== null) move(placed!, { rack: rack!.index, at });
      }}
      onClose={onClose}
    >
      {own && (
        <Field label={s.ownName}>
          {(id) => (
            <ValidatedInput
              id={id}
              value={own.name}
              placeholder={device.name}
              parse={parseItem}
              onCommit={(name) =>
                update({ own: racks!.own!.map((o) => (o === own ? { ...o, name } : o)) })
              }
            />
          )}
        </Field>
      )}
      {!own && !(running && device.kind === 'server') && (
        <Field label={names.name}>
          {(id) => (
            <DeviceNameInput key={device.key} id={id} deviceKey={device.key} label={device.name} />
          )}
        </Field>
      )}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label={s.units}>
          {(id) => (
            <NumberStepper
              id={id}
              value={device.units}
              min={1}
              max={device.kind === 'taken' ? 60 : 20}
              onChange={setUnits}
            />
          )}
        </Field>
        {device.kind !== 'ups' && device.kind !== 'taken' && (
          <Field label={s.feeds}>
            {(id) => (
              <NumberStepper id={id} value={device.feeds} min={0} max={2} onChange={setFeeds} />
            )}
          </Field>
        )}
        {placed && others.length > 1 && (
          <Field label={s.inRack}>
            {(id) => (
              <select
                id={id}
                value={rack!.id}
                onChange={(e) => {
                  const to = others.find((x) => x.r.id === e.target.value)!;
                  move(placed, { rack: to.r.index, at: to.at });
                }}
                className={`${inputClass} w-auto!`}
              >
                {others.map(({ r }) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {placed && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {s.place}: {s.from(placed.at)}
            </span>
            <div className="flex gap-2">
              {step(placed, true)}
              {step(placed, false)}
            </div>
          </div>
        )}
      </div>
      {device.kind === 'server' && servers.some((d) => d.units !== device.units) && (
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() =>
            update({
              units: {
                ...racks?.units,
                ...Object.fromEntries(servers.map((d) => [d.key, device.units])),
              },
            })
          }
        >
          {s.allServers}
        </Button>
      )}
      {own && (
        <Button
          variant="danger"
          className="w-fit"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          onClick={() => {
            const place = { ...racks!.place };
            delete place[own.id];
            onClose();
            update({ own: racks!.own!.filter((o) => o !== own), place });
          }}
        >
          {s.remove(device.name)}
        </Button>
      )}
    </FloatingCard>
  );
}
