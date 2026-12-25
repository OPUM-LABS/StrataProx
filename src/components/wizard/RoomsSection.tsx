import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { outsideExtras } from '../../engine/lostParts.ts';
import { switchCount } from '../../engine/switchFailure.ts';
import {
  backupRoom,
  derive,
  isMetro,
  ROOM_LETTER,
  roomName,
  type Room,
} from '../../model/derive.ts';
import { SiteNameSchema, type QdeviceRoom, type ServerRoom } from '../../model/schema.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../../model/router.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { RoomsBetween } from './RoomsBetween.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseName = zodParser(SiteNameSchema);
const ROOMS: { room: Room; key: 'a' | 'b' | 'c' | 'd' }[] = [
  { room: 'a', key: 'a' },
  { room: 'b', key: 'b' },
  { room: 'c', key: 'c' },
  { room: 'offsite', key: 'd' },
];

/**
 * Rooms (v1.14): A and B for the servers and what they need, C for the QDevice, D for the
 * offsite copy; each with its own name. Where every part stands is chosen below; a room
 * counts once something stands in it, and the diagram draws it as an area.
 */
export function RoomsSection() {
  const config = useProject((s) => s.config);
  const updateRooms = useProject((s) => s.updateRooms);
  const updateStorage = useProject((s) => s.updateStorage);
  const { rooms, storage, backup } = config;
  const t = useT();
  const c = t.wizard.cluster.sites;
  const d = derive(config);
  const label = (room: Room) => c.roomOption(roomName(config, room));

  const serverRooms: { value: ServerRoom; label: string }[] = [
    { value: 'a', label: label('a') },
    { value: 'b', label: label('b') },
  ];
  const qdeviceRooms: { value: QdeviceRoom; label: string }[] = [
    ...serverRooms,
    { value: 'c', label: label('c') },
  ];
  const showOffsite = d.hasBackup && backup.offsiteCopy;
  const shown = ROOMS.filter((r) => r.room !== 'offsite' || showOffsite);
  const hosts = allNodes(config).slice(0, d.nodeCount);
  const swCount = switchCount(config);
  const shared = storage.primary === 'shared-block' || storage.primary === 'shared-file';
  const backupHere = backupRoom(config);
  const router = routerOf(config);

  return (
    <FormSection id="rooms" title={c.title} description={c.description} terms={['room']}>
      <SubPanel title={c.namesTitle}>
        <PanelRow cols={2} note={c.namesHint}>
          {shown.map(({ room, key }, i) => {
            const letter = ROOM_LETTER[i]!;
            return (
              <Field
                key={room}
                field={`rooms.names.${i}`}
                label={c.name(letter)}
                hint={c.roomHint[key]}
              >
                {(id, hintId) => (
                  <ValidatedInput
                    id={id}
                    describedBy={hintId}
                    value={rooms.names[i] ?? ''}
                    parse={parseName}
                    placeholder={c.namePlaceholder(letter)}
                    onCommit={(n) => {
                      const names: [string, string, string, string] = [...rooms.names];
                      names[i] = n;
                      updateRooms({ names });
                    }}
                    className="max-w-xs"
                  />
                )}
              </Field>
            );
          })}
        </PanelRow>
      </SubPanel>

      <SubPanel title={c.placeTitle}>
        <div data-field="rooms.servers">
          <PanelRow cols={3} note={c.placeHint}>
            {hosts.map((h, i) => (
              <Segmented
                key={h.index}
                field={`rooms.servers.${i}`}
                label={h.hostname}
                value={rooms.servers[i] ?? 'a'}
                onChange={(room) => {
                  const servers = hosts.map((_, k) => rooms.servers[k] ?? 'a');
                  servers[i] = room;
                  updateRooms({ servers });
                }}
                options={serverRooms}
              />
            ))}
          </PanelRow>
        </div>
        <PanelRow cols={3}>
          {Array.from({ length: swCount }, (_, i) => (
            <Segmented
              key={`sw${i}`}
              field={`rooms.switches.${i}`}
              label={swCount === 1 ? c.parts.switch : c.parts.switchOf('AB'[i]!)}
              value={rooms.switches[i === 1 ? 1 : 0]}
              onChange={(room) => {
                const switches: [ServerRoom, ServerRoom] = [...rooms.switches];
                switches[i === 1 ? 1 : 0] = room;
                updateRooms({ switches });
              }}
              options={serverRooms}
            />
          ))}
          {shared && !isMetro(storage) && (
            <Segmented
              field="rooms.storage"
              label={storage.primary === 'shared-block' ? 'SAN' : 'NAS'}
              value={rooms.storage}
              onChange={(room) => updateRooms({ storage: room })}
              options={serverRooms}
            />
          )}
          {outsideExtras(config).map((p) => (
            <Segmented
              key={p.id}
              field={`storage.extra.${p.index!}.room`}
              label={p.id}
              value={storage.extra[p.index!]!.room}
              onChange={(room) =>
                updateStorage({
                  extra: storage.extra.map((e, k) => (k === p.index ? { ...e, room } : e)),
                })
              }
              options={serverRooms}
            />
          ))}
          {config.network.oob.placement === 'separate' && (
            <Segmented
              field="rooms.oob"
              label={c.parts.oob}
              value={rooms.oob}
              onChange={(room) => updateRooms({ oob: room })}
              options={serverRooms}
            />
          )}
          {router && isRouterDevice(router) && (
            <Segmented
              field="rooms.router"
              label={c.parts.router}
              value={rooms.router ?? 'a'}
              onChange={(room) => updateRooms({ router: room })}
              options={serverRooms}
              {...(isRouterPair(router) ? { hint: c.routerPair } : {})}
            />
          )}
          {backupHere !== null && backupHere !== 'offsite' && (
            <Segmented
              field="rooms.backup"
              label={c.parts.backup}
              value={rooms.backup}
              onChange={(room) => updateRooms({ backup: room })}
              options={serverRooms}
            />
          )}
          {d.hasQDevice && (
            <Segmented
              field="rooms.qdevice"
              label={c.parts.qdevice}
              value={rooms.qdevice}
              onChange={(room) => updateRooms({ qdevice: room })}
              options={qdeviceRooms}
            />
          )}
          {showOffsite && (
            <Segmented
              field="rooms.offsite"
              label={c.parts.offsite(label('offsite'))}
              value={rooms.offsite}
              onChange={(offsite) => updateRooms({ offsite })}
              options={[
                { value: 'building', label: c.offsiteBuilding },
                { value: 'external', label: c.offsiteExternal },
              ]}
            />
          )}
        </PanelRow>
      </SubPanel>

      <RoomsBetween />
    </FormSection>
  );
}
