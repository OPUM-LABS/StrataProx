// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { BatteryCharging, Plus, Trash2 } from 'lucide-react';
import { deviceLabel } from '../../engine/deviceList.ts';
import { rackPlan } from '../../engine/rackPlan.ts';
import { withUpsMoved, withUpsRemoved } from '../../model/upsKept.ts';
import {
  outletsDo,
  plugsOn,
  powerPlan,
  roomWatts,
  stripsOf,
  vaFor,
  wattsOfVa,
  wellFilled,
} from '../../engine/power.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import { roomName } from '../../model/derive.ts';
import { withName } from '../../model/naming.ts';
import type { ServerRoom, UpsUnit } from '../../model/schema.ts';
import {
  canAddUps,
  POWER_ROOMS,
  upsRooms,
  withNewUps,
  withUps,
  type Ups,
} from '../../model/ups.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { parseDevice } from './parseDevice.ts';

const parseVa = integerParser(0, 1_000_000, { emptyAs: 0 });
const parseOutlets = integerParser(0, 200, { emptyAs: 0 });
const optional = (n: number) => (n === 0 ? '' : String(n));
const amber = 'font-medium text-amber-800 dark:text-amber-300';

/** Every UPS of the design, each with its room, its size and what is plugged into it. */
export function UpsList({ rooms }: { rooms: readonly ServerRoom[] }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeRooms);
  const t = useT();
  const u = t.rooms.ups;
  const all = upsRooms(config);
  const nameOf = (room: ServerRoom) => t.wizard.cluster.sites.roomOption(roomName(config, room));
  return (
    <div
      data-field="power.ups"
      className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
    >
      <h3 className="flex items-center gap-1.5 px-4 pt-3 pb-2 text-base font-semibold">
        <BatteryCharging className="h-4 w-4" aria-hidden />
        {u.title}
        <Info of={u.title}>{u.hint}</Info>
      </h3>
      <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {all.flatMap((r) =>
          r.units.map((unit, at) => (
            <OneUps key={unit.name} room={r.room} at={at} ups={unit} nameOf={nameOf} />
          )),
        )}
        {rooms.map((room) => {
          const none = !all.some((r) => r.room === room);
          if (!canAddUps(config, room)) return null;
          return (
            <div
              key={room}
              data-field={none ? `power.ups.${room}` : undefined}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
            >
              <Button
                icon={<Plus className="h-4 w-4" aria-hidden />}
                onClick={() => change((c) => withNewUps(c, room))}
              >
                {rooms.length > 1 ? u.addIn(nameOf(room)) : u.add}
              </Button>
              {none && (
                <span className={`text-[13px] ${all.length > 0 ? amber : ''}`}>
                  {rooms.length > 1 ? u.noneIn(nameOf(room)) : u.none}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OneUps({
  room,
  at,
  ups,
  nameOf,
}: {
  room: ServerRoom;
  at: number;
  ups: Ups;
  nameOf: (room: ServerRoom) => string;
}) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeRooms);
  const locale = useLocale();
  const t = useT();
  const u = t.rooms.ups;
  const num = (n: number) => t.common.num(String(Math.round(n)));
  const label = withName(config, deviceLabel(config, ups.name, locale), ups.name);
  // With a UPS in both rooms, each says where it is.
  const both = upsRooms(config).length > 1 && !label.includes(nameOf(room));
  const name = both ? `${label} (${nameOf(room)})` : label;
  const watts = roomWatts(config, room);
  const need = powerPlan(config)?.rooms.find((r) => r.room === room)?.need ?? null;
  const max = ups.va === null ? null : wattsOfVa(ups.va);
  const state =
    max === null || watts === null || watts <= wellFilled(ups.va!)
      ? 'ok'
      : watts <= max
        ? 'tight'
        : 'full';
  const FILL = { ok: 'bg-emerald-600', tight: 'bg-amber-500', full: 'bg-red-600' };
  const plugs = plugsOn(config, room, at);
  const enough = outletsDo(ups, plugs);
  /** One UPS only: the strip on the order list is for the side beside it. */
  const racks = rackPlan(config, locale);
  const otherStrip =
    upsRooms(config).find((r) => r.room === room)?.units.length === 1 &&
    Boolean(racks?.racks.some((r) => r.room === room && stripsOf(config, racks, r).count > 0));
  const set = (patch: { [K in keyof UpsUnit]?: UpsUnit[K] | undefined }, quiet = false) =>
    change((c) => withUps(c, room, at, patch), quiet);
  const other: ServerRoom = room === 'a' ? 'b' : 'a';
  return (
    <section
      aria-label={name}
      data-field={`power.ups.${ups.name}`}
      className="flex flex-col gap-3 px-4 py-3.5"
    >
      <header className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold">{name}</h4>
        <Button
          variant="danger"
          className="px-1.5! py-1.5!"
          icon={<Trash2 className="h-4 w-4" aria-hidden />}
          aria-label={u.remove(name)}
          title={u.remove(name)}
          onClick={() => change((c) => withUpsRemoved(c, room, at))}
        />
      </header>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <Field label={t.rooms.inRoom}>
          {(id) => (
            <select
              id={id}
              value={room}
              onChange={(e) => {
                const to = e.target.value as ServerRoom;
                change((c) => withUpsMoved(c, room, at, to));
              }}
              className={`${inputClass} w-fit! max-w-full`}
            >
              {POWER_ROOMS.map((r) => (
                <option key={r} value={r} disabled={r === other && !canAddUps(config, other)}>
                  {nameOf(r)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={u.va} hint={u.vaHint}>
          {(id, hint) => (
            <span className="block w-28">
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={ups.va ?? 0}
                parse={parseVa}
                format={optional}
                // How large it is means nothing to the servers.
                onCommit={(va) => set({ va: va || undefined }, true)}
                placeholder={need === null ? '' : num(need)}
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
              value={ups.runtimeMin}
              min={1}
              max={480}
              onChange={(runtimeMin) => set({ runtimeMin })}
            />
          )}
        </Field>
        <Field label={u.outlets} hint={u.outletsHint}>
          {(id, hint) => (
            <span className="block w-24">
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={ups.outlets ?? 0}
                parse={parseOutlets}
                format={optional}
                onCommit={(outlets) => set({ outlets: outlets || undefined }, true)}
                mono
              />
            </span>
          )}
        </Field>
        {config.power.connection === 'network' && (
          <Field label={u.address} hint={u.addressHint}>
            {(id, hint) => (
              <span className="block w-40">
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={ups.address}
                  parse={parseDevice}
                  onCommit={(address) => set({ address })}
                  mono
                />
              </span>
            )}
          </Field>
        )}
      </div>
      {max !== null && watts !== null && (
        // The numbers below say the same.
        <div aria-hidden className="h-3 overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-700">
          <div
            className={`h-full ${FILL[state]}`}
            style={{ width: `${Math.min(100, (watts / max) * 100).toFixed(1)}%` }}
          />
        </div>
      )}
      {plugs === 0 ? (
        <p className="text-[13px] text-slate-600 dark:text-slate-400">{u.nothing}</p>
      ) : (
        <div className="flex flex-col gap-0.5 text-[13px]">
          <p className={state === 'ok' ? '' : amber}>
            {watts === null
              ? u.open
              : max === null
                ? u.needs(num(watts), num(need!), config.power.otherWatts > 0)
                : state === 'ok'
                  ? u.load(num(watts), num(max))
                  : u.small(num(watts), num(max), num(vaFor(watts)))}
          </p>
          <p className={enough === false ? amber : ''}>
            {enough === null
              ? u.plugsOpen(plugs)
              : enough
                ? u.plugsFit(plugs, ups.outlets!)
                : u.plugsShort(plugs, ups.outlets!)}
          </p>
          {enough && otherStrip && <p>{u.plugsOther}</p>}
        </div>
      )}
    </section>
  );
}
