// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Merge, Ban, Plus, Settings2, Trash2, X } from 'lucide-react';
import { useCallback, useState } from 'react';
import {
  freeUnits,
  RACK_UNITS,
  racksOf,
  usedUnits,
  type PlacedDevice,
  type Rack,
  type RackDevice,
  type RackPlan,
} from '../../engine/rackPlan.ts';
import { roomWatts, stripsOf } from '../../engine/power.ts';
import { useT } from '../../i18n/index.ts';
import type { RackRows } from '../../lib/rackRows.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  MAX_RACK_ITEMS,
  MAX_RACKS,
  RackNameSchema,
  type RackItem,
  type ServerRoom,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { FilesAtTitled } from '../files/FilesAt.tsx';
import { useProjectFiles } from '../files/useProjectFiles.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { More } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { DeviceChip } from './DeviceChip.tsx';
import { RackPicture } from './RackPicture.tsx';
import { RoomName } from './RoomName.tsx';
import type { DeviceDrag } from './useDeviceDrag.ts';

const parseName = zodParser(RackNameSchema);
const muted = 'text-xs text-slate-600 dark:text-slate-400';

interface RoomCardProps {
  room: ServerRoom;
  /** The only one: it has the whole width. */
  wide: boolean;
  devices: RackDevice[];
  /** null = no racks. */
  plan: RackPlan | null;
  rowsOf: (rack: Rack) => RackRows;
  chosen: string | null;
  drag: DeviceDrag;
  onChoose: (key: string) => void;
  onStep: (device: PlacedDevice, rack: Rack, at: number) => void;
  /** Nothing stands in it: it can go again. */
  onRemove?: () => void;
  /** Everything in it goes to the other room, and this one is no longer there. */
  onEmpty?: () => void;
}

/** One room with its racks, or its devices as a list. */
export function RoomCard({
  room,
  wide,
  devices,
  plan,
  rowsOf,
  chosen,
  drag,
  onChoose,
  onStep,
  onRemove,
  onEmpty,
}: RoomCardProps) {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateRacks);
  const t = useT();
  const s = t.wizard.racks;
  const racks = plan?.racks.filter((r) => r.room === room) ?? [];
  const homeless = plan ? plan.homeless.filter((d) => d.room === room) : devices;
  const list = racksOf(config, room).map((r) => ({ units: r.units, name: r.name }));
  const setList = (next: { units: number; name: string }[]) =>
    update({ rooms: { ...config.racks?.rooms, [room]: next } });
  const own = config.racks?.own ?? [];
  const add = (more: Partial<RackItem>) => {
    const id = `rack.${Math.max(0, ...own.map((o) => Number(o.id.slice(5)))) + 1}`;
    update({ own: [...own, { id, name: '', room, units: 1, feeds: 0, ...more }] });
    onChoose(id);
  };
  const removeRack = ({ index }: Rack) => {
    // Places are by rack number, which changes: those of the room start afresh.
    const here = new Set(devices.map((d) => d.key));
    const place = config.racks?.place;
    const left = list.filter((_, k) => k !== index);
    const others = { ...config.racks?.rooms };
    delete others[room];
    update({
      rooms: left.length > 0 ? { ...others, [room]: left } : others,
      place: place && Object.fromEntries(Object.entries(place).filter(([k]) => !here.has(k))),
    });
  };
  const { held } = drag;
  const target = held?.fits === true && held.room === room && held.rack === null;
  const full = own.length >= MAX_RACK_ITEMS;
  const watts = roomWatts(config, room);
  return (
    <section
      data-room={room}
      className={`min-w-0 rounded-sm border bg-white dark:bg-slate-900 flex flex-col ${wide ? '@2xl:col-span-2' : ''} ${
        target
          ? 'border-accent-500 outline-2 outline-accent-500'
          : 'border-slate-300 dark:border-slate-700'
      }`}
    >
      <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <RoomName room={room} />
        {onRemove && (
          <Button
            variant="ghost"
            className="px-1.5! py-1.5!"
            icon={<X className="h-4 w-4" aria-hidden />}
            aria-label={t.rooms.close}
            title={t.rooms.close}
            onClick={onRemove}
          />
        )}
        {onEmpty && (
          <Button
            className="px-2! py-1!"
            icon={<Merge className="h-4 w-4" aria-hidden />}
            onClick={onEmpty}
          >
            {t.rooms.oneRoom}
          </Button>
        )}
      </header>
      <div className="flex flex-1 flex-col gap-3 px-4 pb-4">
        {devices.length === 0 && (
          <p className="rounded-sm border border-dashed border-slate-400 px-4 py-6 text-center text-[13px] text-slate-600 dark:border-slate-600 dark:text-slate-400">
            {plan ? t.rooms.empty : t.rooms.emptyPlain}
          </p>
        )}
        {homeless.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {homeless.map((d) => (
              <DeviceChip
                key={d.key}
                device={d}
                chosen={chosen === d.key}
                faded={held?.device.key === d.key}
                onGrab={drag.grab(d)}
                onChoose={(detail) => drag.isClick(detail) && onChoose(d.key)}
              />
            ))}
          </div>
        )}
        {racks.length > 0 && (
          <div>
            <RackPicture
              {...{ racks, rowsOf, chosen, drag, onChoose, onStep }}
              caption={(r) => (
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Caption rack={r} plan={plan!} />
                  <RackSettings
                    rack={r}
                    entry={list[r.index]!}
                    onChange={(patch) =>
                      setList(list.map((x, k) => (k === r.index ? { ...x, ...patch } : x)))
                    }
                    {...(list.length > 1 || devices.length === 0
                      ? { onRemove: () => removeRack(r) }
                      : {})}
                  />
                </div>
              )}
            />
          </div>
        )}
        {watts !== null && devices.length > 0 && (
          <p className={muted}>{t.rooms.ups.draws(t.common.num(String(watts)))}</p>
        )}
        {plan && (
          <div data-field="racks.rooms" className="flex flex-wrap items-center gap-2">
            <Button
              className="px-2! py-1!"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              disabled={list.length >= MAX_RACKS}
              onClick={() =>
                // The first one of an empty room is the one every room starts with.
                setList(
                  racks.length === 0
                    ? list
                    : [...list, { units: list.at(-1)?.units ?? RACK_UNITS, name: '' }],
                )
              }
            >
              {s.addRack}
            </Button>
            <Button
              className="px-2! py-1!"
              icon={<Plus className="h-4 w-4" aria-hidden />}
              disabled={full}
              onClick={() => add({})}
            >
              {s.addOwn}
            </Button>
            <Button
              className="px-2! py-1!"
              icon={<Ban className="h-4 w-4" aria-hidden />}
              disabled={full}
              onClick={() => add({ units: 4, placeholder: true })}
            >
              {s.addTaken}
            </Button>
            <More>{s.ownText}</More>
          </div>
        )}
      </div>
    </section>
  );
}

/** Name and height of one rack, in a card under it. */
function RackSettings({
  rack,
  entry,
  onChange,
  onRemove,
}: {
  rack: Rack;
  /** As entered. */
  entry: { units: number; name: string };
  onChange: (patch: Partial<{ units: number; name: string }>) => void;
  /** Missing = it is the only one of its room. */
  onRemove?: () => void;
}) {
  const s = useT().wizard.racks;
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className="relative">
      <Button
        className="px-2! py-1! text-xs!"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={s.settings(rack.name)}
        icon={<Settings2 className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => setOpen(!open)}
      >
        {s.settingsShort}
      </Button>
      {open && (
        <FloatingCard title={rack.name} anchor="button" width={256} onClose={close}>
          <Field label={s.name}>
            {(id) => (
              <ValidatedInput
                id={id}
                value={entry.name}
                parse={parseName}
                placeholder={rack.name}
                onCommit={(name) => onChange({ name })}
              />
            )}
          </Field>
          <Field label={s.height}>
            {(id) => (
              <NumberStepper
                id={id}
                value={entry.units}
                min={4}
                max={60}
                onChange={(units) => onChange({ units })}
              />
            )}
          </Field>
          <RackFiles id={rack.id} />
          {onRemove && (
            <Button
              variant="danger"
              className="w-fit"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                close();
                onRemove();
              }}
            >
              {s.removeRack(rack.name)}
            </Button>
          )}
        </FloatingCard>
      )}
    </div>
  );
}

/** Pictures of the rack and the like: self-hosted only. */
function RackFiles({ id }: { id: string }) {
  const files = useProjectFiles();
  const place = files.places.find((p) => p.key === `rack-${id}`);
  return place ? <FilesAtTitled place={place} of={files} /> : null;
}

function Caption({ rack, plan }: { rack: Rack; plan: RackPlan }) {
  const config = useProject((x) => x.config);
  const s = useT().wizard.racks;
  const { count, outlets } = stripsOf(config, plan, rack);
  const free = freeUnits(rack);
  return (
    <p className={muted}>
      {s.usage(usedUnits(rack), rack.units)}
      <span className="block">{s.freeUnits(free.all, free.largest)}</span>
      {count > 0 && <span className="block">{s.strips(count, outlets)}</span>}
    </p>
  );
}
