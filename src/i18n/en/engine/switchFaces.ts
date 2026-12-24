/** What is plugged in where on the switches (src/engine/switchFaces.ts). */
export const switchFaces = {
  other: 'Other device',
  port: (n: number) => `Port ${n}`,
  group: (count: number, speed: string, name: string) =>
    `${count} × ${speed}${name ? ` (${name}1 to ${name}${count})` : ''}`,
  kinds: {
    server: 'Servers',
    device: 'Devices of the project',
    mgmt: 'Management',
    peer: 'Other switch',
    own: 'Other devices',
  },
  free: 'free',
  usage: (used: number, all: number) => `${used} of ${all} ports in use`,
  picture: (name: string) => `Front of ${name} with what is plugged into each port`,
  columns: ['Port', 'Connected', 'Port there', 'Speed', 'LAG', 'Untagged', 'Tagged', 'Note'],
  slow: 'the port is slower',
  homeless: (names: string) => `No free port fits for: ${names}`,
};
