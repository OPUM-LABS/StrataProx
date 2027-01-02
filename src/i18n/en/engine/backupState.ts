// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "engine.backupState" (src/engine/backupState.ts). */
export const backupState = {
  withDay: (guest: string, day: string) => `${guest}: ${day}`,
  none: (guests: string) => `In a backup job, but no backup is there: ${guests}`,
  noneOff: (guests: string) =>
    `On a server that is off, and without any backup: ${guests}. Their disks in it are all there is.`,
  soon: (guests: string) =>
    `In a backup job since a short while, the first backup comes with its next run: ${guests}`,
  old: (guests: string) => `The newest backup is too old: ${guests}`,
  many: {
    none: (n: number) => `In a backup job, but no backup is there: ${n} guests`,
    soon: (n: number) =>
      `In a backup job since a short while, the first backup comes with its next run: ${n} guests`,
    old: (n: number) => `The newest backup is too old: ${n} guests`,
    late: (n: number) =>
      `The backup job runs every day, but the newest backup is older: ${n} guests`,
  },
  late: (guests: string) =>
    `The backup job runs every day, but here the newest backup is older: ${guests}. Look whether the job leaves something out.`,
  /** `others`: guests in no job, as far as anybody knows. */
  fresh: (n: number, days: number, others: number) =>
    others === 0
      ? `The newest backup of ${n === 1 ? 'the guest' : `all ${n} guests`} is younger than ${days} days.`
      : `The newest backup of the ${n === 1 ? 'guest' : `${n} guests`} known to be in a job is younger than ${days} days. Of ${others} more, no job is known.`,
  nowhere: (names: string) => `No backup of ${names} was found, and no job for them is known.`,
  testCopy: (name: string, host: string) =>
    `${host}: the copy of a restore test is still there: ${name}`,
  damaged: (guests: string) =>
    `The backup server found damage in the newest backup of: ${guests}. Make a new one now.`,
  checkComes: (guests: string) =>
    `The first backup is new, the backup server checks it with its next run: ${guests}`,
  checked: (n: number, of: number) =>
    `The backup server has checked a backup of ${n < of ? `${n} of ${of} guests` : n === 1 ? 'the guest' : `all ${n} guests that have one`} and found it sound.`,
  unchecked: (guests: string) =>
    `The backup server has not checked a backup lately of: ${guests}. Is there a verify job?`,
  storeGone: (host: string, store: string) => `${host}: the datastore ${store} does not answer.`,
  storeFull: (host: string, store: string, percent: string) =>
    `${host}: the datastore ${store} is ${percent} % full.`,
  storeRoom: (host: string, store: string, percent: string) =>
    `${host}: the datastore ${store} has room (${percent} % used).`,
  storeSoonFull: (host: string, store: string, when: string) =>
    `${host}: the datastore ${store} will be full ${when} if it goes on like this.`,
  noGc: (host: string, store: string) =>
    `${host}: no garbage collection is scheduled for ${store}, so deleted backups go on taking space.`,
  jobs: {
    sync: (store: string) => `the copy job of the datastore ${store}`,
    verify: (store: string) => `the check of the backups in ${store}`,
    prune: (store: string) => `clearing out old backups in ${store}`,
    gc: (store: string) => `freeing the space in ${store}`,
  },
  jobFailed: (host: string, job: string) => `${host}: ${job} failed the last time.`,
  jobNever: (host: string, job: string) => `${host}: ${job} has never run.`,
  jobsWell: (host: string, n: number) =>
    `${host}: ${n === 1 ? 'its job' : `all ${n} jobs`} ended well.`,
  noVerify: (host: string) =>
    `${host}: no job checks the stored backups. Damage would only show when you restore.`,
  offsite: (host: string) => `${host}: the copy to another server is up to date.`,
};
