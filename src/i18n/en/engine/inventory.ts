const mediaLabel = { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' } as const;

/** Texts produced by src/engine/inventory.ts. */
export const inventory = {
  osdLayout: (count: number, sizeTb: string, media: 'nvme' | 'ssd' | 'hdd') =>
    `${count} × ${sizeTb} TB ${mediaLabel[media]}`,
  hostDiffers: (host: string, planned: string) =>
    `The server calls itself “${host}”; the plan names this server “${planned}”.`,
  ports: (plan: string, server: string) => `Ports: ${plan} in the plan → ${server} on the server`,
  portsSame: (ports: string) => `Ports match the plan: ${ports}`,
  portLayoutReset: 'Your own port assignment starts over, because it refers to ports that change.',
  allServers: 'The plan uses the same ports on every server, so this applies to all of them.',
  names: (names: string) => `Port names: ${names}`,
  namesSame: 'Port names match the plan',
  badName: (name: string) =>
    `“${name}” is not a name StrataProx can use in the network config (1–15 letters, digits, - or _).`,
  unknownSpeed: (name: string) =>
    `The speed of ${name} is unknown (no link and no supported modes); it counts as 1 GbE.`,
  slowLink: (name: string, now: string, max: string) =>
    `${name} runs at ${now} but supports ${max}: check the cable or switch port.`,
  ceph: (plan: string, server: string) =>
    `Ceph disks: ${plan} in the plan → ${server} free on the server`,
  cephSame: (layout: string) => `Ceph disks match the plan: ${layout}`,
  noFreeDisks:
    'No free disks for Ceph: every disk has partitions, a file system or LVM. Ceph disks stay as planned.',
  mixedDisks: 'The free disks differ in size or type; the most common kind is used.',
  usedDisks: (names: string) => `In use, not counted for Ceph: ${names}`,
};
