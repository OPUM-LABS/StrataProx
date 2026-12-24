import { Ban, Plus, Settings2, Trash2, TriangleAlert } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import {
  freeUnits,
  powerStrips,
  rackItemName,
  rackPlan,
  rackRoom,
  racksOf,
  RACK_UNITS,
  roomWatts,
  usedUnits,
  type Rack,
} from '../../engine/rackPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  MAX_RACK_ITEMS,
  MAX_RACKS,
  RackItemSchema,
  RackNameSchema,
  type RacksConfig,
  type ServerRoom,
} from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { RackDevicePanel } from './RackDevicePanel.tsx';
import { RackPicture } from './RackPicture.tsx';

const parseName = zodParser(RackNameSchema);
const parseItem = zodParser(RackItemSchema.shape.name);
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/** The racks of each room, drawn, with whatever stands in them. */
export function RacksSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateRacks);
  const locale = useLocale();
  const t = useT();
  const s = t.wizard.racks;
  const g = t.wizard.guide;
  const plan = useMemo(() => rackPlan(config, locale), [config, locale]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [moved, setMoved] = useState('');
  const close = useCallback(() => setChosen(null), []);
  /** Once more on the same one closes it. */
  const choose = (key: string) => setChosen((now) => (now === key ? null : key));
  const rooms = [...new Set(plan?.racks.map((r) => r.room))];
  const widest = Math.max(1, ...rooms.map((r) => plan!.racks.filter((x) => x.room === r).length));
  const own = config.racks?.place !== undefined;
  const setRooms = (room: ServerRoom, list: { units: number; name: string }[]) =>
    update({ rooms: { ...config.racks?.rooms, [room]: list } });

  const removeRack = (room: ServerRoom, { index }: Rack) => {
    // Places are by rack number, which changes: those of the room start afresh.
    const here = new Set(plan!.racks.filter((r) => r.room === room).flatMap((r) => r.devices.map((d) => d.key))); // prettier-ignore
    const place = config.racks?.place;
    update({
      rooms: {
        ...config.racks?.rooms,
        [room]: racksOf(config, room)
          .map(({ units, name }) => ({ units, name }))
          .filter((_, k) => k !== index),
      },
      place: place && Object.fromEntries(Object.entries(place).filter(([k]) => !here.has(k))),
    });
  };

  return (
    <FormSection id="racks" title={g.titles.racks} question={g.questions.racks}>
      <Segmented
        field="racks.use"
        label={g.questions.racks}
        hideLabel
        variant="cards"
        columns={3}
        // None is chosen until someone says so.
        value={config.racks?.use ?? ('' as RacksConfig['use'])}
        onChange={(use) => update({ use })}
        options={(['none', 'existing', 'new'] as const).map((v) => ({
          value: v,
          ...s.options[v],
        }))}
      />
      {plan && (
        <SubPanel
          title={s.picture}
          field="racks.rooms"
          meta={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={muted}>{own ? s.byYou : s.byApp}</span>
              {own && (
                <Button
                  variant="ghost"
                  className="text-xs!"
                  onClick={() => update({ place: undefined })}
                >
                  {s.giveBack}
                </Button>
              )}
            </span>
          }
        >
          <div className="relative flex flex-col gap-5 px-4 py-3.5">
            <p className={muted}>{s.how}</p>
            {plan.homeless.length > 0 && (
              <div className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div className="flex flex-col gap-1">
                  <p>{s.noRoom}</p>
                  <ul className="flex flex-wrap gap-x-3">
                    {plan.homeless.map((d) => (
                      <li key={d.key}>
                        <button
                          type="button"
                          data-device={d.key}
                          className="underline underline-offset-2"
                          onClick={() => choose(d.key)}
                        >
                          {d.name} ({d.units} {t.wizard.racks.unitShort})
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            {/* What was clicked is changed in a card beside it. */}
            <div>
              <div
                className="flex max-w-full min-w-0 flex-col gap-8"
                // As wide as the racks of a room beside each other, as far as there is room.
                style={{ width: `${widest * 18 + (widest - 1) * 1.5}rem` }}
              >
                {rooms.map((room) => {
                  const racks = plan.racks.filter((r) => r.room === room);
                  const watts = roomWatts(config, room);
                  const list = racksOf(config, room).map((r) => ({ units: r.units, name: r.name }));
                  return (
                    <div key={room} className="flex flex-col gap-3">
                      {(rooms.length > 1 || watts !== null) && (
                        <div className="flex flex-wrap items-baseline gap-x-3">
                          {rooms.length > 1 && (
                            <h4 className="text-sm font-semibold">
                              {rackRoom(config, room, locale)}
                            </h4>
                          )}
                          {watts !== null && (
                            <p className={muted}>{s.watts(t.common.num(String(watts)))}</p>
                          )}
                        </div>
                      )}
                      <RackPicture
                        racks={racks}
                        chosen={chosen}
                        onChoose={choose}
                        onMoved={setMoved}
                        caption={(r) => (
                          <div className="flex flex-col items-start gap-2">
                            <Caption rack={r} />
                            <RackSettings
                              rack={r}
                              entry={list[r.index]!}
                              onChange={(patch) =>
                                setRooms(
                                  room,
                                  list.map((x, k) => (k === r.index ? { ...x, ...patch } : x)),
                                )
                              }
                              {...(list.length > 1 ? { onRemove: () => removeRack(room, r) } : {})}
                            />
                          </div>
                        )}
                      />
                      <Button
                        className="w-fit"
                        icon={<Plus className="h-4 w-4" aria-hidden />}
                        disabled={list.length >= MAX_RACKS}
                        onClick={() =>
                          setRooms(room, [
                            ...list,
                            { units: list.at(-1)?.units ?? RACK_UNITS, name: '' },
                          ])
                        }
                      >
                        {rooms.length > 1 ? s.addRackIn(rackRoom(config, room, locale)) : s.addRack}
                      </Button>
                    </div>
                  );
                })}
              </div>
              {chosen && (
                <RackDevicePanel
                  key={chosen}
                  plan={plan}
                  chosen={chosen}
                  onMoved={setMoved}
                  onClose={close}
                />
              )}
            </div>
            <p aria-live="polite" className="sr-only">
              {moved}
            </p>
          </div>
        </SubPanel>
      )}
      {plan && <OwnItems rooms={rooms} onAdded={setChosen} />}
    </FormSection>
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

function Caption({ rack }: { rack: Rack }) {
  const s = useT().wizard.racks;
  const { count, outlets } = powerStrips(rack);
  const free = freeUnits(rack);
  return (
    <p className={muted}>
      {s.usage(usedUnits(rack), rack.units)}
      <span className="block">{s.freeUnits(free.all, free.largest)}</span>
      {count > 0 && <span className="block">{s.strips(count, outlets)}</span>}
    </p>
  );
}

/** Patch panels, a router, whatever else takes room. */
function OwnItems({
  rooms,
  onAdded,
}: {
  rooms: ServerRoom[];
  /** With its key: it is in the picture above now. */
  onAdded: (key: string) => void;
}) {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateRacks);
  const locale = useLocale();
  const t = useT();
  const s = t.wizard.racks;
  const own = config.racks?.own ?? [];
  const set = (id: string, patch: Partial<(typeof own)[number]>) =>
    update({ own: own.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  const add = (more: Partial<(typeof own)[number]> = {}) => {
    const id = `rack.${Math.max(0, ...own.map((o) => Number(o.id.slice(5)))) + 1}`;
    update({
      own: [
        ...own,
        {
          id,
          name: '',
          room: rooms[0] ?? 'a',
          units: 1,
          feeds: 0,
          ...more,
        },
      ],
    });
    onAdded(id);
  };
  const remove = (id: string) => {
    const place = { ...config.racks?.place };
    delete place[id];
    update({ own: own.filter((o) => o.id !== id), place });
  };
  return (
    <SubPanel title={s.own}>
      <PanelRow cols={1} note={s.ownText}>
        <div className="flex flex-col gap-3">
          {own.map((o) => (
            <div key={o.id} className="flex flex-wrap items-end gap-3">
              <Field label={s.ownName} className="min-w-0 flex-1 basis-44">
                {(id) => (
                  <ValidatedInput
                    id={id}
                    value={o.name}
                    placeholder={rackItemName(o, locale)}
                    parse={parseItem}
                    onCommit={(name) => set(o.id, { name })}
                  />
                )}
              </Field>
              <Field label={s.units}>
                {(id) => (
                  <NumberStepper
                    id={id}
                    value={o.units}
                    min={1}
                    max={o.placeholder ? 60 : 20}
                    onChange={(units) => set(o.id, { units })}
                  />
                )}
              </Field>
              {!o.placeholder && (
                <Field label={s.feeds}>
                  {(id) => (
                    <NumberStepper
                      id={id}
                      value={o.feeds}
                      min={0}
                      max={2}
                      onChange={(feeds) => set(o.id, { feeds })}
                    />
                  )}
                </Field>
              )}
              {(rooms.length > 1 || o.room !== rooms[0]) && (
                <Segmented
                  label={s.room}
                  value={o.room}
                  options={(['a', 'b'] as const).map((r) => ({
                    value: r,
                    label: rackRoom(config, r, locale),
                  }))}
                  onChange={(room) => set(o.id, { room })}
                />
              )}
              <Button
                variant="ghost"
                aria-label={s.remove(rackItemName(o, locale))}
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                onClick={() => remove(o.id)}
              />
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<Plus className="h-4 w-4" aria-hidden />}
              disabled={own.length >= MAX_RACK_ITEMS}
              onClick={() => add()}
            >
              {s.addOwn}
            </Button>
            <Button
              icon={<Ban className="h-4 w-4" aria-hidden />}
              disabled={own.length >= MAX_RACK_ITEMS}
              onClick={() => add({ units: 4, placeholder: true })}
            >
              {s.addTaken}
            </Button>
          </div>
        </div>
      </PanelRow>
    </SubPanel>
  );
}
