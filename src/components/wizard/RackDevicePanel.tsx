// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import {
  isFree,
  nextFree,
  type PlacedDevice,
  type RackDevice,
  type RackPlan,
} from '../../engine/rackPlan.ts';
import { deviceLabel } from '../../engine/deviceList.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { roomName } from '../../model/derive.ts';
import { withName } from '../../model/naming.ts';
import { roomFixed } from '../../model/roomEdit.ts';
import { withServerWatts, withWatts } from '../../model/ups.ts';
import { RackItemSchema, type QdeviceRoom } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { FilesAtTitled } from '../files/FilesAt.tsx';
import { useProjectFiles } from '../files/useProjectFiles.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceNameInput } from './DeviceNameInput.tsx';
import { useMoveDevice } from './useMoveDevice.ts';

const parseItem = zodParser(RackItemSchema.shape.name);
const parseWatts = integerParser(0, 100_000, { emptyAs: 0 });
const ROOMS_ABC: QdeviceRoom[] = ['a', 'b', 'c'];

/** What can be said about the device that was clicked: height, power supplies and place. */
export function RackDevicePanel({
  plan,
  devices,
  chosen,
  onMoved,
  onClose,
}: {
  /** null = no racks: then only its name, room and watts matter. */
  plan: RackPlan | null;
  devices: readonly RackDevice[];
  chosen: string;
  onMoved: (text: string) => void;
  onClose: () => void;
}) {
  const config = useProject((s) => s.config);
  const { racks } = config;
  const change = useProject((st) => st.changeRooms);
  const update = useProject((s) => s.updateRacks);
  const t = useT();
  const { racks: s, names, cluster } = t.wizard;
  const r = t.rooms;
  const running = useProject((st) => st.config.meta.running === true);
  const move = useMoveDevice(onMoved);
  const files = useProjectFiles();
  const rack = plan?.racks.find((r) => r.devices.some((d) => d.key === chosen));
  const placed = rack?.devices.find((d) => d.key === chosen);
  const device = placed ?? devices.find((d) => d.key === chosen);
  // Alone in the third room it is no part of the racks.
  const third = chosen === 'qdevice' && config.rooms.qdevice === 'c';
  if (!device) return third ? <Witness onMoved={onMoved} onClose={onClose} /> : null;
  const fixed = roomFixed(config, device.key);
  const ownWatts = config.power.watts?.[device.key] ?? 0;
  const { serverWatts } = config.power;

  const own = racks?.own?.find((o) => o.id === device.key);
  const setUnits = (units: number) =>
    own
      ? update({ own: racks!.own!.map((o) => (o === own ? { ...o, units } : o)) })
      : update({ units: { ...racks?.units, [device.key]: units } });
  const setFeeds = (feeds: number) =>
    own
      ? update({ own: racks!.own!.map((o) => (o === own ? { ...o, feeds } : o)) })
      : update({ feeds: { ...racks?.feeds, [device.key]: feeds } });
  const filed = files.places.find((p) => p.key === device.key);
  const servers = devices.filter((d) => d.kind === 'server');
  const step = (d: PlacedDevice, up: boolean) => {
    const at = nextFree(rack!, d, up);
    return (
      <Button
        disabled={at === null}
        icon={up ? <ArrowUp className="h-4 w-4" aria-hidden /> : <ArrowDown className="h-4 w-4" aria-hidden />} // prettier-ignore
        onClick={() => move(d, { room: d.room, place: { rack: rack!.index, at: at! } })}
      >
        {up ? s.up : s.down}
      </Button>
    );
  };
  /** Other racks of the room with room for it, and where. */
  const others = (plan?.racks ?? [])
    .filter((x) => x.room === device.room)
    .flatMap((x) => {
      if (x === rack) return [{ r: x, at: placed!.at }];
      for (let at = x.units - device.units + 1; at >= 1; at--)
        if (isFree(x, at, device.units)) return [{ r: x, at }];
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
        if (at !== null) move(placed!, { room: placed!.room, place: { rack: rack!.index, at } });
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
      {fixed ? (
        <p className="text-[13px] text-slate-600 dark:text-slate-400">{r.fixed[fixed]}</p>
      ) : (
        <Segmented<QdeviceRoom>
          label={r.inRoom}
          value={device.room}
          onChange={(room) => move(device, { room })}
          options={(device.key === 'qdevice' ? ROOMS_ABC : ROOMS_ABC.slice(0, 2)).map((value) => ({
            value,
            label: cluster.sites.roomOption(roomName(config, value)),
          }))}
        />
      )}
      {device.kind !== 'ups' && device.kind !== 'taken' && (
        <Field
          label={r.watts}
          hint={
            device.kind !== 'server'
              ? r.wattsOther
              : serverWatts > 0
                ? r.wattsServer(t.common.num(String(serverWatts)))
                : r.wattsServerOpen
          }
        >
          {(id, hint) => (
            <span className="block w-28">
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={ownWatts}
                parse={parseWatts}
                format={(n) => (n === 0 ? '' : String(n))}
                placeholder={device.kind === 'server' && serverWatts > 0 ? String(serverWatts) : ''}
                onCommit={(w) => change((c) => withWatts(c, device.key, w), true)}
                mono
              />
            </span>
          )}
        </Field>
      )}
      {device.kind === 'server' && ownWatts > 0 && servers.length > 1 && (
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => change((c) => withServerWatts(c, ownWatts), true)}
        >
          {r.sameWatts}
        </Button>
      )}
      {plan && (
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
                    move(placed, { room: placed.room, place: { rack: to.r.index, at: to.at } });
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
      )}
      {plan && device.kind === 'server' && servers.some((d) => d.units !== device.units) && (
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
      {filed && <FilesAtTitled place={filed} of={files} />}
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

/** The QDevice in the third room: only its name, and where it stands. */
function Witness({ onMoved, onClose }: { onMoved: (text: string) => void; onClose: () => void }) {
  const config = useProject((s) => s.config);
  const locale = useLocale();
  const t = useT();
  const move = useMoveDevice(onMoved);
  const name = withName(config, deviceLabel(config, 'qdevice', locale), 'qdevice');
  return (
    <FloatingCard title={name} anchor='[data-device="qdevice"]' width={320} onClose={onClose}>
      <Field label={t.wizard.names.name}>
        {(id) => <DeviceNameInput id={id} deviceKey="qdevice" label={name} />}
      </Field>
      <Segmented<QdeviceRoom>
        label={t.rooms.inRoom}
        value="c"
        onChange={(room) => move({ key: 'qdevice', name, room: 'c' }, { room })}
        options={ROOMS_ABC.map((value) => ({
          value,
          label: t.wizard.cluster.sites.roomOption(roomName(config, value)),
        }))}
      />
    </FloatingCard>
  );
}
