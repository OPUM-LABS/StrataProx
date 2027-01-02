// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectState } from '../../lib/projectCard.ts';

/** English texts — namespace "home" (components/home): the first page of a project. */
export const home = {
  title: 'Home',
  purpose: { production: 'Production', homelab: 'Homelab' },
  next: {
    title: 'Next step',
    begin: {
      title: 'Say what you want to build',
      text: 'The first question is how many servers there will be. Everything else follows from the answers.',
      go: 'Begin with the servers',
    },
    /** The servers are not bought yet. */
    ordered: {
      title: 'The parts are ordered',
      text: 'Once the servers are there, say so in the design; then it goes on with setting them up. What stands under Prepare for the switches and addresses can be done meanwhile.',
      go: 'They are there',
    },
    sizeOpen:
      'No VMs are entered yet, so nothing says whether these servers are large enough for them.',
    toOrder: {
      title: 'The design is finished: order the parts',
      text: 'The list says what to buy, for the supplier as an Excel or Word file. Once the servers are there, say so under Design → Servers; then it goes on with setting them up.',
      go: 'To the order list',
    },
    toPlan: {
      title: 'The design is finished: set up the servers',
      text: 'The deployment plan says what to do, step by step.',
      go: 'To the deployment plan',
    },
    due: {
      text: 'Do it, then record it. StrataProx then knows when it is due again.',
      go: 'To the tasks',
    },
    read: {
      never: 'Read the servers',
      again: 'Read the servers again',
      failed:
        'The last attempt to read them did not work. What stands here is from the read before it.',
    },
    show: 'Show me',
    goOn: 'Go on',
    toDesign: 'Go to the setting',
    done: {
      planned: 'Nothing is open',
      building: 'Nothing is open',
      running: 'Nothing needs you now',
    } satisfies Record<ProjectState, string>,
    restText: 'What is open besides is listed below.',
    doneText: 'StrataProx says here when something does.',
  },
  open: {
    stands: 'Where the plan stands',
    title: 'Still open',
    none: 'Nothing else.',
    sizes: (n: number) =>
      n === 1
        ? '1 line of the order list has no size or kind yet'
        : `${n} lines of the order list have no size or kind yet`,
    asOf: (when: string) => `As of the last read, ${when}. It may have changed since.`,
    more: (n: number) => (n === 1 ? 'and 1 more' : `and ${n} more`),
    toDesign: 'All of the design check',
    toOperation: 'To Operation',
    plan: 'Next in the deployment plan',
    strays: (n: number, host: string) =>
      `${n === 1 ? '1 guest' : `${n} guests`} of ${host} ${n === 1 ? 'is' : 'are'} not back there`,
    straysText: (names: string) =>
      `Moved off or shut down for the work on it, before the round was given up: ${names}.`,
    strayOff: 'off',
    straysBack: 'Bring them back',
    straysStay: 'They stay where they are',
    left: (change: string, n: number) =>
      `“${change}” was cancelled, and ${n === 0 ? 'a Ceph disk is still out' : `${n === 1 ? '1 step of it is' : `${n} steps of it are`} still done on the servers`}`,
    leftText:
      'Take it back by hand, or leave it on purpose. Then say on the page “Change” that it is settled.',
    undone: (change: string, n: number) =>
      `“${change}” was finished, and ${n === 1 ? '1 step of it was' : `${n} steps of it were`} not ticked`,
    undoneText: (steps: string) =>
      `${steps}. Once it is done, or not needed, say on the page “Change” that it is settled.`,
    parcels: (left: number, of: number) => `${left} of ${of} ordered pieces have not arrived yet`,
    parcelsText: 'Enter what has come under “What to order”.',
    refile: (change: string) => `File the documentation again: “${change}” changed the cluster`,
    refileText:
      'What was filed describes the cluster before it, and so does the emergency sheet on paper.',
    once: 'Still to do once',
    waits: (name: string, until: string) => `The change “${name}” waits until ${until}`,
  },
  facts: {
    portsRead: (n: number) => `in the design; only ${n} ports per server were read`,
    byDesign: (what: string) => `As designed: ${what}`,
    title: 'At a glance',
    planned: 'As it is designed',
    read: (at: string) => `Read on ${at}`,
    unread: 'As it is designed. The servers were not read yet.',
    hardware: 'Each server',
    guests: 'VMs and containers',
    guestsPlanned: (n: number, memory: string) =>
      n === 0 ? 'none entered yet' : `${n} planned, ${memory} GB of memory`,
    guestsLive: (all: number, on: number) => `${all}, of which ${on} ${on === 1 ? 'runs' : 'run'}`,
    fullest: (id: string, percent: number) => `${id} is ${percent} % full`,
    services: (on: number, all: number) => `${on} of ${all} run`,
    backupWrong: (n: number) => (n === 1 ? '1 thing is wrong' : `${n} things are wrong`),
    backupNotYet: 'planned, not on the servers yet',
    backupLacks: (n: number) =>
      n === 1 ? '1 guest has no good backup' : `${n} guests have no good backup`,
    backupWell: 'in order',
  },
  events: {
    title: 'What happened last',
    today: 'Today',
    yesterday: 'Yesterday',
    created: 'The project was begun in StrataProx',
    handedOver: 'The installation was handed over: the record is signed',
    deployed: 'The servers were set up as planned',
    approved: 'The plan was checked and approved',
    changeBegun: (name: string) => `Change begun: ${name}`,
    changeHalf: (name: string) =>
      `First of two changes finished: ${name}. The old server still has to leave.`,
    serverBack: (host: string, at: string) => `${host} answered again at ${at}`,
    serverFailed: (host: string, from: string, until: string) =>
      from === until
        ? `${host} failed shortly before the read of ${until}`
        : `${host} failed, between the reads of ${from} and ${until}`,
    changeDone: (name: string) => `Change finished: ${name}`,
    changeWaits: (name: string) => `Change begun, waits for a repair: ${name}`,
    changeLeft: (name: string, steps: number) =>
      steps === 0
        ? `Change cancelled without a ticked step: ${name}`
        : `Change cancelled after ${steps === 1 ? '1 step' : `${steps} steps`}: ${name}`,
    task: (title: string, ok: boolean) => (ok ? `Done: ${title}` : `Went wrong: ${title}`),
    restore: (name: string, ok: boolean) =>
      ok ? `Restore of ${name} tested: it works` : `Restore of ${name} tested: it failed`,
    test: (title: string, ok: boolean) => (ok ? `Test passed: ${title}` : `Test failed: ${title}`),
    edited: (what: string) => `Changed in the project: ${what}`,
    by: (who: string) => `by ${who}`,
  },
};
