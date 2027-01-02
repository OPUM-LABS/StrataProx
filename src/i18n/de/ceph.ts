// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ceph as en } from '../en/ceph.ts';
import type { Translation } from '../types.ts';

/** Deutsche Texte — Namensraum "ceph" (components/operation/CephView.tsx). */
export const ceph: Translation<typeof en> = {
  title: 'Ceph',
  intro:
    'Jede Disk und jeder Pool von Ceph in Zahlen, Stand letztes Lesen, und wie sie sich ändern.',
  missing: {
    title: (host) => `Die Disks von ${host} in Ceph einsetzen`,
    text: 'Die Planung hat auf diesem Server mehr Disks für Ceph, als darin sind, etwa nach einem Ersatz.',
  },
  none: 'Dieser Cluster hat kein Ceph',
  noneText: 'Seine Speicher stehen unter „Planung → Storage“, mit ihrer Belegung.',
  outNow: 'Ein Server ist in Wartung',
  outNowText:
    'Seine Disks und sein Monitor fehlen so lange: Warnungen von Ceph dazu gehören dazu und verschwinden, wenn er zurück ist.',
  noNumbers: 'Beim letzten Lesen fehlen die Zahlen der Disks',
  noNumbersText:
    'Lies die Server neu. Sagt StrataProx, dass sein Skript auf dem Server zu alt ist, richte die Verbindung einmal neu ein.',
  at: 'Wie es Ceph geht',
  asOf: (time) => `Stand ${time}`,
  health: 'Gesundheit',
  healthOk: 'Ceph meldet kein Problem.',
  space: 'Belegter Platz',
  spaceLimit: (percent, heals) =>
    heals
      ? `Bis ${percent} % passen die Daten einer ausgefallenen Disk oder eines Servers noch auf die anderen.`
      : `Bis ${percent} % passen die Daten einer ausgefallenen Disk noch auf die anderen. Nach dem Ausfall eines Servers wartet Ceph auf seinen Ersatz: Bei so wenigen Servern kann es die fehlenden Kopien nirgends neu anlegen.`,
  spaceOver: (percent, heals) =>
    `Zu voll: Nur unter ${percent} % passen die Daten einer ausgefallenen Disk${heals ? ' oder eines Servers' : ''} noch auf die anderen.`,
  data: 'Kopien der Daten',
  dataState: {
    good: 'Alle Kopien sind da',
    works: 'Kopien werden erstellt oder verschoben',
    bad: 'Ein Teil der Daten ist nicht erreichbar oder beschädigt',
  },
  parts: (n) => `${n} Teile (PGs)`,
  degraded: (percent) => `${percent} % fehlt eine Kopie`,
  misplaced: (percent) => `${percent} % ziehen an ihren Platz um`,
  traffic: 'Verkehr in diesem Moment',
  reads: (mb, ops) => `Gelesen ${mb} MB/s, ${ops}-mal pro Sekunde`,
  writes: (mb, ops) => `Geschrieben ${mb} MB/s, ${ops}-mal pro Sekunde`,
  repairs: (mb) => `Repariert mit ${mb} MB/s`,
  disks: 'Disks (OSDs)',
  disksText:
    'Alle Disks einer Art sollten etwa gleich voll und gleich schnell sein. Eine einzige langsame hält jede VM auf.',
  uneven: (from, to) =>
    `Die Disks sind ungleich voll, von ${from} bis ${to} %. Die vollste entscheidet, wann Ceph anhält. Sein Balancer gleicht das aus: \`ceph balancer status\` sagt, ob er an ist.`,
  sort: 'Reihenfolge',
  sorts: { server: 'Nach Server', full: 'Vollste zuerst', slow: 'Langsamste zuerst' },
  disk: 'Disk',
  server: 'Server',
  used: 'Belegt',
  time: 'Zeit pro Schreibzugriff',
  pgs: 'PGs',
  state: 'Zustand',
  marks: { down: 'läuft nicht', out: 'herausgenommen', full: 'zu voll', slow: 'viel zu langsam' },
  well: 'in Ordnung',
  usual: (ms) => `die anderen brauchen etwa ${ms} ms`,
  often: (slow, reads) => `langsam bei ${slow} der letzten ${reads} Male`,
  slowTodo:
    'Eine Disk, die viel langsamer bleibt als die anderen, stirbt oft. Schau ihren Zustand in Proxmox VE an, unter dem Server → Disks.',
  replace: 'Eine Disk ersetzen',
  pools: 'Pools',
  pool: 'Pool',
  copies: 'Kopien',
  copiesOf: (size, min) => (min > 0 ? `${size}, läuft mit ${min}` : String(size)),
  stored: 'Daten darin',
  free: 'Passt noch hinein',
  trendFull: (when) => `Geht es so weiter, ist ${when} alles voll.`,
  point: (day, value) => `${day}: ${value}`,
};
