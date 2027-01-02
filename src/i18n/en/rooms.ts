// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Design → Rooms & power: the rooms with their racks, devices and UPSs. */
export const rooms = {
  title: 'Rooms and racks',
  racks: 'Racks',
  rackUse: { none: 'None', existing: 'Already there', new: 'To be bought' },
  racksHint:
    'With racks, StrataProx looks whether there is room and arranges the devices. A new rack also goes on the order list. Heights are suggestions until you know the models.',
  how: 'Drag a device to another place or into the other room, or click it.',
  addRoom: 'Add a room',
  close: 'Remove this empty room',
  roomHint:
    'A room has its own power and fire protection: a server room, a rack room or a building. What stands in it fails with it. With servers in two rooms the cluster survives losing one; the QDevice then belongs in a third.',
  empty:
    'Nothing stands here yet. Drag a device here, click one and choose this room, or add a rack.',
  emptyPlain: 'Nothing stands here yet. Drag a device here, or click one and choose this room.',
  letter: (letter: string) => `room ${letter}`,
  rename: (room: string) => `Rename ${room}`,
  done: 'Done',
  inRoom: 'Room',
  fixed: {
    ups: 'The other room has two UPSs already.',
    fc: 'It stands with the switches of its path.',
    pair: 'It stands where the first one does not.',
    mirror: 'One array of the mirror stands in each room.',
  },
  moved: (name: string, room: string) => `${name} is now in ${room}`,
  watts: 'Watts under load',
  wattsServer: (watts: string) => `Empty: the number for every server (${watts} W).`,
  wattsServerOpen: 'Empty: the number for every server, which is not given yet.',
  wattsOther: 'Empty: it counts with the rest of the room.',
  sameWatts: 'The same watts for every server',
  third: 'Only for the QDevice: it decides when the other two rooms lose sight of each other.',
  thirdAlone: 'Only for the QDevice: away from the servers, so that nothing takes both along.',
  oneRoom: 'Everything into one room',
  cephApart:
    'Ceph over two rooms: losing one of them can stop it. For two rooms, copying the VMs with ZFS needs nothing more; a mirrored pair of SANs loses nothing and costs more.',
  cephTo: 'To the storage',
  offsite: 'The copy of the backups',
  offsiteServer: 'The backup server',
  offsiteWhere: { building: 'In this building', external: 'In another building' },
  offsiteTo: 'More about it under Backup',
  ups: {
    title: 'UPS',
    hint: 'One in a room: one power supply of every device hangs on it, the other on the mains. Two in a room: each power supply has its own UPS, and one of them can fail. With two rooms, each needs one of its own.',
    add: 'Add a UPS',
    addIn: (room: string) => `Add a UPS: ${room}`,
    remove: (name: string) => `Remove ${name}`,
    none: 'No UPS: a power failure stops everything hard.',
    noneIn: (room: string) => `${room} has no UPS: a power failure stops everything there hard.`,
    va: 'Size (VA)',
    vaHint:
      'Of this one. Empty: StrataProx reckons what is needed, with 20 % to spare. With two in a room, each one alone has to carry all of it.',
    runtime: 'Minutes on battery',
    runtimeHint: 'At full load. The servers need the last 10 to shut down.',
    outlets: 'Outlets',
    outletsHint:
      'Only those on battery; many UPSs have others beside them that are only protected against surges.',
    nothing: 'Nothing in this room is plugged into it yet.',
    plugsOpen: (plugs: number) =>
      `${plugs === 1 ? '1 plug goes' : `${plugs} plugs go`} into it. With the number of its outlets, StrataProx tells whether a power strip (PDU) is needed.`,
    plugsFit: (plugs: number, outlets: number) =>
      `${plugs} of ${outlets} outlets in use: no power strip (PDU) needed here.`,
    /** One UPS only, and a strip on the order list. */
    plugsOther:
      'The other power supply of each device hangs on the mains, over a power strip of its own.',
    plugsShort: (plugs: number, outlets: number) =>
      `${plugs} plugs, but only ${outlets} ${outlets === 1 ? 'outlet' : 'outlets'}: it needs a power strip (PDU) with at least ${plugs}.`,
    address: 'Address',
    addressHint:
      'Of its network card. It then stands in the files for the servers, in place of a placeholder.',
    load: (watts: string, max: string) => `The room draws ${watts} of ${max} W.`,
    small: (watts: string, max: string, va: string) =>
      `The room draws ${watts} W, this one carries ${max} W: about ${va} VA are right.`,
    /** `rest`: the other devices are counted as well. */
    needs: (watts: string, va: string, rest: boolean) =>
      `The room draws ${watts} W, so at least ${va} VA.${rest ? '' : ' Only the devices with a number of their own are counted: enter “Everything else” below.'}`,
    draws: (watts: string) => `draws ${watts} W`,
    open: 'How large it has to be shows once the watts per server are entered under Power.',
  },
  between: {
    distance: 'How far is it from one to the other? (m)',
    distanceHint:
      'The length of a cable from room to room, with its way through walls and trays. It counts for every cable that goes there, on the order list too.',
    title: 'Between the rooms',
    more: 'Which cables',
  },
  power: {
    title: 'Power',
    rest: 'Everything else (W per room)',
    restHint:
      'Switches, storage, firewall and what else hangs there, without the devices that have a number of their own.',
    own: (list: string) => `With a number of their own: ${list}`,
  },
};
