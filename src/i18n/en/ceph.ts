// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "ceph" (components/operation/CephView.tsx). */
export const ceph = {
  title: 'Ceph',
  intro: 'Every disk and pool of Ceph in numbers, as of the last read, and how they change.',
  missing: {
    title: (host: string) => `Put the disks of ${host} into Ceph`,
    text: 'The design has more disks for Ceph on this server than are in it, as after it was replaced.',
  },
  none: 'This cluster has no Ceph',
  noneText: 'Its storages stand under Design → Storage, with how full they are.',
  outNow: 'A server is out for maintenance',
  outNowText:
    'Its disks and its monitor are missing for that time: warnings of Ceph about them belong to it and go when it is back.',
  noNumbers: 'The last read has no numbers of the disks',
  noNumbersText:
    'Read the servers again. If StrataProx says that its script on the server is too old, set the connection up again once.',
  at: 'How it is',
  asOf: (time: string) => `As of ${time}`,
  health: 'Health',
  healthOk: 'Ceph reports no problem.',
  space: 'Space in use',
  spaceLimit: (percent: string, heals: boolean) =>
    heals
      ? `Up to ${percent} % the data of a failed disk or server still fits on the others.`
      : `Up to ${percent} % the data of a failed disk still fits on the others. After a failed server Ceph waits for its replacement: with so few servers it has nowhere to make the missing copies.`,
  spaceOver: (percent: string, heals: boolean) =>
    `Too full: only below ${percent} % does the data of a failed disk${heals ? ' or server' : ''} still fit on the others.`,
  data: 'Copies of the data',
  dataState: {
    good: 'All copies are there',
    works: 'Copies are being made or moved',
    bad: 'Some data cannot be reached or is damaged',
  },
  parts: (n: string) => `${n} parts (PGs)`,
  degraded: (percent: string) => `${percent} % lacks a copy`,
  misplaced: (percent: string) => `${percent} % is moving to its place`,
  traffic: 'Traffic at that moment',
  reads: (mb: string, ops: string) => `Read ${mb} MB/s, ${ops} times a second`,
  writes: (mb: string, ops: string) => `Written ${mb} MB/s, ${ops} times a second`,
  repairs: (mb: string) => `Repairing with ${mb} MB/s`,
  disks: 'Disks (OSDs)',
  disksText:
    'All disks of one kind should be about equally full and equally fast. A single slow one holds up every VM.',
  uneven: (from: string, to: string) =>
    `The disks are filled unevenly, from ${from} to ${to} %. The fullest decides when Ceph stops. Its balancer evens this out: \`ceph balancer status\` says whether it is on.`,
  sort: 'Order',
  sorts: { server: 'By server', full: 'Fullest first', slow: 'Slowest first' },
  disk: 'Disk',
  server: 'Server',
  used: 'In use',
  time: 'Time for a write',
  pgs: 'PGs',
  state: 'State',
  marks: { down: 'does not run', out: 'taken out', full: 'too full', slow: 'much too slow' },
  well: 'in order',
  usual: (ms: string) => `the others take about ${ms} ms`,
  often: (slow: number, reads: number) => `slow in ${slow} of the last ${reads} reads`,
  slowTodo:
    'A disk that stays much slower than the others is often dying. Look at its health in Proxmox VE under the server → Disks.',
  replace: 'Replace a disk',
  pools: 'Pools',
  pool: 'Pool',
  copies: 'Copies',
  copiesOf: (size: number, min: number) => (min > 0 ? `${size}, works with ${min}` : String(size)),
  stored: 'Data in it',
  free: 'Still fits',
  trendFull: (when: string) => `If it goes on like this, it is full ${when}.`,
  point: (day: string, value: string) => `${day}: ${value}`,
};
