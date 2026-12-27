/** Devices that findings and the diagram point at, by the field they name. */
const FIELDS: Record<string, string> = {
  'switch-0': 'rooms.switches',
  oob: 'rooms.oob',
  qdevice: 'rooms.qdevice',
  router: 'rooms.router',
  pbs: 'rooms.backup',
  pdm: 'manager.place',
};
export const deviceField = (key: string): string | undefined => FIELDS[key];
