// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isMetro, isTwoSites } from '../../model/derive.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import {
  ArrowRight,
  FoldVertical,
  Plus,
  TriangleAlert,
  UnfoldVertical,
  WandSparkles,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { deviceLabel } from '../../engine/deviceList.ts';
import { rackDevices, rackPlan, type Rack } from '../../engine/rackPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { MIN_BAND, rackRows } from '../../lib/rackRows.ts';
import { usesPbs } from '../../model/backupTargets.ts';
import { derive } from '../../model/derive.ts';
import { withName } from '../../model/naming.ts';
import { roomFixed, withOneRoom, withoutRoom, withSecondRoom } from '../../model/roomEdit.ts';
import { POWER_ROOMS } from '../../model/ups.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { More } from '../ui/Info.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { DeviceChip } from './DeviceChip.tsx';
import { RackDevicePanel } from './RackDevicePanel.tsx';
import { RoomCard } from './RoomCard.tsx';
import { RoomName } from './RoomName.tsx';
import { RoomsBetween } from './RoomsBetween.tsx';
import { UpsList } from './UpsList.tsx';
import { useDeviceDrag } from './useDeviceDrag.ts';
import { useMoveDevice } from './useMoveDevice.ts';

const card = 'rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900';
const muted = 'text-[13px] text-slate-600 dark:text-slate-400';

/**
 * The rooms as they are: what stands in each, in which rack, and what holds its power. A device
 * is dragged from one place to another, or clicked for everything else.
 */
export function RoomsSection() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeRooms);
  const updateRacks = useProject((s) => s.updateRacks);
  const locale = useLocale();
  const t = useT();
  const r = t.rooms;
  const plan = useMemo(() => rackPlan(config, locale), [config, locale]);
  const devices = useMemo(() => rackDevices(config, locale), [config, locale]);
  const [every, setEvery] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [moved, setMoved] = useState('');
  const close = useCallback(() => setChosen(null), []);
  /** Once more on the same one closes it. */
  const choose = (key: string) => setChosen((now) => (now === key ? null : key));
  const root = useRef<HTMLDivElement>(null);
  const move = useMoveDevice(setMoved);
  const rowsOf = (rack: Rack) => rackRows(rack.units, rack.devices, every);
  const drag = useDeviceDrag({
    ...{ root, rowsOf, racks: plan?.racks ?? [] },
    fixed: (key) => roomFixed(config, key) !== null,
    onDrop: move,
  });

  const { names } = config.rooms;
  const used = new Set(devices.map((d) => d.room));
  const shown = POWER_ROOMS.filter(
    (room, i) =>
      used.has(room) || names[i] !== '' || config.racks?.rooms?.[room] || config.rooms.both,
  );
  const d = derive(config);
  const thirdRoom = d.hasQDevice && config.rooms.qdevice === 'c';
  const { backup } = config;
  const remote = usesPbs(config) && backup.pbsPlacement === 'remote';
  const copy = d.hasBackup && backup.offsiteCopy;
  const byHand = config.racks?.place !== undefined || config.racks?.kept !== undefined;
  const bands = plan?.racks.some((x) => rackRows(x.units, x.devices, false).bands.some((b) => b.free)); // prettier-ignore

  return (
    <FormSection id="rooms" title={r.title} terms={['room']}>
      <div className="flex flex-col gap-3">
        <Segmented
          field="racks.use"
          label={r.racks}
          hint={r.racksHint}
          value={config.racks?.use ?? null}
          onChange={(use) => updateRacks({ use })}
          variant="cards"
          columns={3}
          options={(['none', 'existing', 'new'] as const).map((value) => ({
            value,
            label: r.rackUse[value],
            picture: `racks-${value}` as const,
          }))}
        />
        <span className="flex flex-wrap items-center gap-2">
          <span className={muted}>{r.how}</span>
          <More>{r.roomHint}</More>
        </span>
      </div>
      {plan && plan.homeless.length > 0 && (
        <div className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>{t.wizard.racks.noRoom}</p>
        </div>
      )}
      {isTwoSites(config) && hasCeph(config) && (
        // The storage was chosen before anybody asked for the rooms.
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-500/10">
          <span className="min-w-0 flex-1 basis-72">{r.cephApart}</span>
          <Button
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => goToField('storage', 'storage.primary')}
          >
            {r.cephTo}
          </Button>
        </div>
      )}
      {(shown.length === 1 || (plan && byHand) || bands) && (
        <div className="flex flex-wrap items-center gap-2">
          {shown.length === 1 && (
            <Button
              icon={<Plus className="h-4 w-4" aria-hidden />}
              onClick={() => change(withSecondRoom, true)}
            >
              {r.addRoom}
            </Button>
          )}
          {plan && byHand && (
            <Button
              icon={<WandSparkles className="h-4 w-4" aria-hidden />}
              onClick={() => updateRacks({ place: undefined, kept: undefined })}
            >
              {t.wizard.racks.giveBack}
            </Button>
          )}
          {bands && (
            <Button
              icon={
                every ? (
                  <FoldVertical className="h-4 w-4" aria-hidden />
                ) : (
                  <UnfoldVertical className="h-4 w-4" aria-hidden />
                )
              }
              onClick={() => setEvery(!every)}
            >
              {every ? t.wizard.racks.bandsOn(MIN_BAND) : t.wizard.racks.bandsOff}
            </Button>
          )}
        </div>
      )}
      <div ref={root} data-field="rooms.servers" className="relative">
        <div className="@container">
          <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
            {shown.map((room) => (
              <RoomCard
                key={room}
                room={room}
                wide={shown.length === 1}
                devices={devices.filter((x) => x.room === room)}
                plan={plan}
                rowsOf={rowsOf}
                chosen={chosen}
                drag={drag}
                onChoose={choose}
                onStep={(device, rack, at) =>
                  move(device, { room: device.room, place: { rack: rack.index, at } })
                }
                {...(used.has(room)
                  ? room === 'b' && used.has('a') && !isMetro(config.storage)
                    ? { onEmpty: () => change((c) => withOneRoom(c)) }
                    : {}
                  : {
                      // An empty room means nothing to the servers.
                      onRemove: () => change((c) => withoutRoom(c, room), true),
                    })}
              />
            ))}
            {thirdRoom && (
              <section className={`${card} flex flex-col gap-2 px-4 py-3`}>
                <RoomName room="c" />
                <DeviceChip
                  device={{
                    key: 'qdevice',
                    name: withName(config, deviceLabel(config, 'qdevice', locale), 'qdevice'),
                    kind: 'other',
                  }}
                  chosen={chosen === 'qdevice'}
                  onChoose={() => choose('qdevice')}
                />
                <p className={muted}>{shown.length > 1 ? r.third : r.thirdAlone}</p>
              </section>
            )}
            {(copy || remote) && (
              <section className={`${card} flex flex-col gap-2 px-4 py-3`}>
                <RoomName room="offsite" />
                <p className="text-sm">
                  {[remote && r.offsiteServer, copy && r.offsite].filter(Boolean).join(' · ')}
                </p>
                {copy && <p className={muted}>{r.offsiteWhere[config.rooms.offsite]}</p>}
                <button
                  type="button"
                  onClick={() =>
                    goToField('backup', copy ? 'backup.offsiteCopy' : 'backup.pbsPlacement')
                  }
                  className="inline-flex w-fit cursor-pointer items-center gap-1 text-[13px] font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                >
                  {r.offsiteTo}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              </section>
            )}
          </div>
        </div>
        {chosen && (
          <RackDevicePanel
            key={chosen}
            plan={plan}
            devices={devices}
            chosen={chosen}
            onMoved={setMoved}
            onClose={close}
          />
        )}
        <p aria-live="polite" className="sr-only">
          {moved}
        </p>
      </div>
      <UpsList rooms={shown} />
      <RoomsBetween />
    </FormSection>
  );
}
