// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { placesOf, rackPlan, type RackDevice } from '../../engine/rackPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { roomName } from '../../model/derive.ts';
import { withDeviceRoom } from '../../model/roomEdit.ts';
import { upsRooms } from '../../model/ups.ts';
import type { QdeviceRoom, RackPlace } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * A device goes to another place in the racks, or to another room. After a move by hand the
 * others stay where they are; a room alone leaves the arranging to StrataProx.
 */
export function useMoveDevice(onMoved: (text: string) => void) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeRooms);
  const locale = useLocale();
  const t = useT();
  return (
    device: Pick<RackDevice, 'key' | 'name'> & { room: QdeviceRoom },
    to: { room: QdeviceRoom; place?: RackPlace },
  ) => {
    const plan = rackPlan(config, locale);
    const other = to.room !== device.room;
    if (!other && !to.place) return;
    // Where it stands in a room is nothing the servers know of, nor is what the design only lists.
    const quiet = !other || device.key.startsWith('rack.');
    change((c) => {
      const next = other ? withDeviceRoom(c, device.key, to.room) : c;
      if (!next.racks || !plan) return next;
      const { place, ...racks } = next.racks;
      // A UPS is called by its room and number: over there it is the last one.
      const key =
        device.key.startsWith('ups') && other
          ? (upsRooms(next)
              .find((r) => r.room === to.room)
              ?.names.at(-1) ?? device.key)
          : device.key;
      if (to.place)
        return {
          ...next,
          racks: { ...racks, place: { ...placesOf(plan), [key]: to.place } },
        };
      return place && Object.keys(place).length > 0 ? next : { ...next, racks };
    }, quiet);
    const rack =
      to.place && plan?.racks.find((r) => r.room === to.room && r.index === to.place!.rack);
    onMoved(
      rack
        ? t.wizard.racks.moved(device.name, rack.name, to.place!.at)
        : t.rooms.moved(device.name, t.wizard.cluster.sites.roomOption(roomName(config, to.room))),
    );
  };
}
