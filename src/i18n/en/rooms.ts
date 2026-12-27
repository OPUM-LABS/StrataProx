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
  empty: 'Nothing stands here yet. Drag a device here, or click one and choose this room.',
  letter: (letter: string) => `room ${letter}`,
  rename: (room: string) => `Rename ${room}`,
  done: 'Done',
  inRoom: 'Room',
  fixed: {
    ups: 'It stands in the room whose power it holds.',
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
  offsite: 'The copy of the backups',
  offsiteServer: 'The backup server',
  offsiteWhere: { building: 'In this building', external: 'In another building' },
  offsiteTo: 'More about it under Backup',
  ups: {
    title: 'UPS',
    kinds: { none: 'None', one: 'One', two: 'Two' },
    hint: 'One: one power supply of every device hangs on the UPS, the other on the mains. Two: each power supply has its own UPS, and one of them can fail.',
    missing: 'The other room has a UPS, this one has none.',
    va: 'Size (VA)',
    vaHint:
      'Of the one you have. Empty: StrataProx reckons what is needed, with 20 % to spare. With two, each one can carry the whole room.',
    runtime: 'Minutes on battery',
    runtimeHint: 'At full load. The servers need the last 10 to shut down.',
    address: (n: number, only: boolean) =>
      only ? 'Address of its network card' : `Address of UPS ${n}`,
    addressHint: 'It then stands in the files for the servers, in place of a placeholder.',
    load: (watts: string, max: string) => `draws ${watts} of ${max} W`,
    needs: (watts: string, va: string) => `draws ${watts} W, so at least ${va} VA`,
    draws: (watts: string) => `draws ${watts} W`,
    open: 'How large it has to be shows once the watts per server are entered.',
  },
  between: {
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
