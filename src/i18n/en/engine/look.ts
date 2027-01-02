// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "engine.look" (engine/lookNow.ts). */
export const look = {
  offline: (hosts: string) => `Off or not reachable for the cluster: ${hosts}`,
  offlineTodo:
    'Look at its screen or its remote maintenance. The case “One server” says how to go on.',
  mute: (hosts: string) => `Gives no answer, though the cluster still sees it: ${hosts}`,
  muteTodo: 'It may be overloaded, or its storage hangs. Try to open its web interface.',
  allAnswer: (n: number) => (n === 1 ? 'The server answers.' : `All ${n} servers answer.`),
  quorate: 'The cluster has a majority.',
  notQuorate: 'The cluster has no majority: nothing can be started or changed.',
  notQuorateTodo: 'Bring the missing servers back, or look at the network between them.',
  ha: (n: number) =>
    n === 1
      ? 'High availability has trouble with 1 guest.'
      : `High availability has trouble with ${n} guests.`,
  haTodo: 'Look at the guest in Proxmox VE under Datacenter → HA.',
  task: {
    backup: (host: string, id: string, minutes: number | null) =>
      `A backup runs on ${host}${id ? ` (${id})` : ''}${ago(minutes)}.`,
    restore: (host: string, id: string, minutes: number | null) =>
      `A restore runs on ${host}${id ? ` (${id})` : ''}${ago(minutes)}.`,
    move: (host: string, id: string, minutes: number | null) =>
      `A guest or a disk is being moved on ${host}${id ? ` (${id})` : ''}${ago(minutes)}.`,
    copy: (host: string, id: string, minutes: number | null) =>
      `A disk is being copied on ${host}${id ? ` (${id})` : ''}${ago(minutes)}.`,
    updates: (host: string, _id: string, minutes: number | null) =>
      `${host} looks for updates${ago(minutes)}.`,
  },
  taskTodo: 'It makes everything slower and ends by itself.',
  cpu: (host: string, percent: string) => `${host}: the CPU is ${percent} % busy.`,
  cpuTodo: 'Look which guest needs so much, or move one to another server.',
  ram: (host: string, gb: string) => `${host}: only ${gb} GB of RAM are free.`,
  ramTodo:
    'Shut down a guest that can wait, or move one to another server. Later give guests less RAM.',
  swapping: (host: string, mb: string) =>
    `${host} moves ${mb} MB a second between RAM and swap, so it has too little RAM.`,
  loadGood: 'CPU and RAM are enough.',
  disk: (host: string, name: string, ms: string) =>
    `${host}: the disk ${name} takes ${ms} ms for each read or write.`,
  diskTodo:
    'It has too much to do, or it is dying. Its health stands in Proxmox VE under the server → Disks.',
  stuck: (host: string, names: string) => `${host}: these hang and wait for a disk: ${names}.`,
  stuckTodo: 'A storage does not answer them. Look which one, before you restart anything.',
  disksGood: 'The disks answer quickly, and nothing hangs.',
  storageOff: (host: string, name: string) => `${host}: the storage ${name} is not there.`,
  storageOffTodo: 'Look at the device behind it and at the network to it.',
  storagesMute: (hosts: string) => `The storages gave no answer in time: ${hosts}`,
  full: (name: string, percent: string) => `The storage ${name} is ${percent} % full.`,
  fullTodo: 'Delete what nobody needs, such as old backups and ISO files, or make it larger.',
  storagesGood: 'All storages are there, and none is almost full.',
  ceph: (status: string) => `Ceph reports ${status}.`,
  cephTodo: 'What it says stands below. Do not restart a server now.',
  cephRepairs: (percent: string) =>
    `Ceph repairs just now${percent ? `: ${percent} % of the data lacks a copy` : ''}.`,
  cephRepairsTodo:
    'Everything is slower until it is done. Do not pull a disk and do not restart a server.',
  osd: (id: number, host: string, ms: string, usual: string) =>
    `Disk osd.${id}${host ? ` on ${host}` : ''} takes ${ms} ms, the others about ${usual}.`,
  osdTodo: 'It is often a dying disk, and it holds up everything. Check its health and replace it.',
  cephGood: 'Ceph is healthy, and its disks are about equally fast.',
  zfs: (host: string, pool: string, state: string) =>
    `${host}: the ZFS pool ${pool} has a problem${state ? ` (${state})` : ''}.`,
  zfsTodo: 'Probably a disk is broken. The case “One data disk” says how to go on.',
  scrub: (host: string, pool: string) => `${host}: ZFS checks the pool ${pool} just now (scrub).`,
  resilver: (host: string, pool: string) =>
    `${host}: ZFS copies the data of the pool ${pool} to a new disk (resilver).`,
  log: (host: string) => `${host} reported errors of disks, links or memory in the last 2 hours.`,
  logTodo: 'A disk or cable that is named here is probably the cause.',
  hog: (name: string, host: string, used: string, all: string) =>
    `${name} uses ${used} of the ${all} CPU threads of ${host}.`,
  hogTodo: 'Ask whoever looks after it whether it may be stopped.',
};

function ago(minutes: number | null): string {
  if (minutes === null) return '';
  if (minutes < 1) return ', just started';
  return minutes < 120 ? `, for ${minutes} min` : `, for ${Math.round(minutes / 60)} hours`;
}
