// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { QuestionId } from '../../engine/confirm.ts';
import type { CountedFix, FixId } from '../../engine/fixes.ts';
import type { Consequence } from '../../engine/rules/consequence.ts';
import type { Severity } from '../../engine/rulesEngine.ts';

/** English texts — namespace "health". Keys are referenced as t.health.<key>. */
export const health = {
  title: 'Design check',
  all: 'All findings',
  withCount: (title: string, n: number) => `${title} (${n})`,
  counts: {
    critical: (n: number) => `${n} critical`,
    warning: (n: number) => (n === 1 ? '1 warning' : `${n} warnings`),
    recommendation: (n: number) => (n === 1 ? '1 recommendation' : `${n} recommendations`),
    accepted: (n: number) => `${n} accepted`,
    unknown: (n: number) => (n === 1 ? '1 question open' : `${n} questions open`),
  },
  /** What happens if it stays as it is. */
  consequence: {
    data: 'Data can be lost',
    outage: 'Something can stop',
    security: 'Open to others',
    blocked: 'Does not work like this',
    slow: 'Slow',
    effort: 'More work later',
  } satisfies Record<Consequence, string>,
  fix: {
    solve: 'Solve it',
    hide: 'Close',
    title: 'How to solve it',
    apply: 'Apply',
    plan: 'Plan this change',
    add: 'Add it to the open change',
    pending:
      'The design has edits of which StrataProx does not know whether the cluster already runs like that. Say so first; otherwise they would be missing from the plan of this change.',
    toPending: 'To the page “Change”',
    planText:
      'The cluster runs, so this is work on it. StrataProx starts a change with every step; nothing happens on the servers by itself.',
    score: (from: number, to: number) =>
      from === to ? `Solves this point; the score stays at ${to}` : `Design ${from} → ${to}`,
    left: {
      warning: 'A warning about it stays.',
      info: 'A recommendation about it stays.',
    },
    solves: 'Also solves',
    adds: 'Comes with it',
    buy: 'To buy',
    spare: 'No longer needed',
    more: (euro: string) => `${euro} more a year for Proxmox subscriptions`,
    once: (from: string, to: string, missing: number, before: number) =>
      `Paid once: ${from} → ${to}${missing + before > 0 ? `. Not to be compared yet: lines without a price, ${before} before and ${missing} after` : ''}`,
    noPrices: 'With prices on the order list, it also says here what each way costs',
    less: (euro: string) => `${euro} less a year for Proxmox subscriptions`,
    done: (what: string) => `Done: ${what}`,
    undo: 'Undo',
    titles: {
      pve9: 'Plan with Proxmox VE 9',
      haOff: 'Do without HA',
      threeServers: 'Plan three servers',
      fourthServer: 'Add a fourth server and a QDevice',
      qdevice: 'Add a QDevice',
      noQdevice: 'Remove the QDevice',
      qdeviceRoomC: 'Put the QDevice in a room of its own',
      firewallBoth: 'Connect the firewall to both switches',
      qdeviceBoth: 'Connect the QDevice to both switches',
      corosyncPorts: 'Add two 1 GbE ports to every server',
      rdma: 'Use network cards with RDMA',
      secondSwitch: 'Add a second switch',
      oobSwitch: 'Give remote maintenance a switch of its own',
      vlans: 'Use switches with VLANs',
      lacp: 'Let the switches act as one (LACP)',
      sdn: 'Define the guest networks with SDN',
      threeCopies: 'Keep three copies',
      enterpriseSsd: 'Use enterprise SSDs for the VMs',
      enterpriseBoot: 'Use enterprise SSDs as boot disks',
      ssdMedia: 'Use SSDs instead of hard disks',
      bootMirror: 'Mirror the boot disks',
      ownDisks: 'Give the VMs disks of their own',
      replication: 'Use ZFS with replication',
      twoPaths: 'Plan two paths',
      witness: 'Plan a witness in a third room',
      frr: 'Let FRR find the way (OpenFabric)',
      fasterPorts: 'Take 25 GbE ports instead of the 10 GbE ones',
      storageBoth: 'Connect the storage to both switches',
      pbs: 'Plan a Proxmox Backup Server',
      otherBackup: 'Another product makes the backups, such as Bacula',
      pbsOwn: 'Run the backup server on hardware of its own',
      offsite: 'Plan a copy at another place',
      offsiteOutside: 'Keep the copy outside the building',
      backupBoth: 'Connect the backup server to both switches',
      retention: 'Keep weekly and monthly backups too',
      encrypt: 'Encrypt the backups',
      mail: 'Report failures by email',
      sshKeys: 'Allow SSH with keys only',
      ups: 'Plan a UPS',
      subscription: 'Take Proxmox subscriptions (Community)',
      adActivation: 'Activate through Active Directory',
      adminNetwork: 'Allow only the management network',
      switchLink: 'Plug in a cable between the switches',
      pairSlower:
        'Two slower cables between the switches instead of the fast one: one may fail, but everything between them gets slower',
      pairCables: 'Plan two cables of one speed between the switches',
      oneWay: 'Take the cable out that makes the loop',
      rackLengths: 'Take the lengths out that are too long for a rack',
      fibre: 'Take fibre for the long cables',
      oneNetwork: 'Use one network for both paths',
      twoNetworks: 'Two networks for the SAN, one for each path',
      fastStorage: 'Give the storage the faster ports',
      freeVlans: 'Give each network a VLAN of its own',
      managementBoth: 'Connect the management network to both switches',
      fastManagement: 'Put management and backups on the fastest ports',
      autoPorts: 'Let StrataProx arrange the ports',
      directStorage: 'Cable the servers directly to each other for the storage',
      oneCable:
        'Leave out the second cable of the servers that find no port for it: they then hang on one switch',
      slowerPorts: 'Plug these devices into slower ports that are free: they work, with less speed',
      maintenanceHere: 'Use this switch for remote maintenance alone',
      countGuests: 'Count with the VMs in the list',
      switchSockets: 'Order the switch with the sockets of the servers',
      serverModules: 'RJ45 modules (10GBASE-T) into the SFP+ slots',
      modulesAndOut:
        'RJ45 modules (10GBASE-T) into the SFP+ slots; leave out the second cable where no module fits: that server then hangs on one switch',
      cablesBack: 'Plug the cables in again that were left out',
      shareNetworks: 'Use one network for both',
    } satisfies Record<Exclude<FixId, CountedFix>, string>,
    counted: {
      storagePorts: (from: number, to: number) =>
        `${to} ports with 25 GbE per server instead of ${from}, so the storage has a link of its own`,
      moreRam: (from: number, to: number) => `${to} GB of RAM per server instead of ${from}`,
      moreOsds: (from: number, to: number) => `${to} OSDs per server instead of ${from}`,
      moreDisks: (from: number, to: number) => `${to} disks per server instead of ${from}`,
      datastore: (from: number, to: number) => `A datastore of ${to} TB instead of ${from}`,
      battery: (from: number, to: number) => `A battery for ${to} minutes instead of ${from}`,
    } satisfies Record<CountedFix, (from: number, to: number) => string>,
    /** What the list of parts does not say. */
    notes: {
      fibre: 'Each end needs a transceiver; both are on the order list then.',
      rackLengths: 'Within a rack StrataProx reckons with 3 m.',
      twoNetworks:
        'The two ports of the storage leave their bond: one goes to each switch. The SAN needs an address in both networks.',
      fourthServer:
        'The QDevice is there because of the even number: four servers have four votes, and if the network splits in the middle, neither half may go on. Its vote is the fifth.',
      fasterPorts: 'The switches need ports of this speed too.',
      storagePorts: 'The switches need free ports of this speed too.',
      lacp: 'Two switches need MLAG or stacking for it.',
      vlans: 'Every managed switch can do this.',
      switchLink: 'It is on the order list then, and in the picture of both switches.',
      fastStorage: 'The VMs then run over the ports the storage has now.',
      freeVlans: 'The switches need these VLANs too.',
      mail: 'Enter the recipient afterwards in the Administration step.',
      sshKeys: 'Every admin needs a key first.',
      encrypt: 'Keep the key at a safe place: without it, no backup can be restored.',
      ups: 'Enter the watts of the servers afterwards; then its size shows.',
      pbs: 'Its size shows in the Backup step.',
      otherBackup: 'You set it up yourself; enter its name in the Backup step.',
      replication: 'If a server fails, the changes since the last replication are lost.',
    } as Partial<Record<FixId, string>>,
  },
  page: {
    parts: 'Parts of this page',
    intro: 'What the checks find in this project, the most important first.',
    introChange: (name: string) =>
      `The change “${name}” is open: this is about the cluster as it will be.`,
    now: 'Broken on the cluster at the last read',
    nowText:
      'This page is about the design. What is broken, and what to do about it, stands under Operation:',
    first: 'Begin here',
    firstText: 'Of all findings, this one has the worst consequences.',
    allClear: 'No critical findings and no warnings.',
    live: (n: number) => `On the running servers (${n})`,
    design: (n: number) => `In the design (${n})`,
    liveText: (day: string) =>
      `As read on ${day}. No setting in the design repairs these. They count in the score as well, except what is broken only right now. Once they are put right on the servers, the next read takes them away.`,
    accepted: 'Accepted risks',
    acceptedText:
      'You decided to live with these. They come back when the settings behind them change. On the day to look at them again, they are a task on the Operation page.',
    unknown: 'Questions',
    unknownText: (scored: boolean) =>
      `No server tells these${scored ? ', and until they are answered, each costs as much as its worst answer: answering never lowers the score' : ''}. Answer what you know; the documents use the answers too.`,
    recommendations: 'Recommendations',
    recommendationsText: (scored: boolean): string =>
      scored ? 'Worth knowing. They cost no points.' : 'Worth knowing.',
    hidden: 'Hidden recommendations',
    hiddenText:
      'They do not matter to you, so they are not in the documents either. They come back when what is behind them changes.',
    passed: 'In order',
    passedText: 'Checks that found nothing. What does not apply to this design is not listed.',
    unchecked: 'Not checked yet',
    uncheckedText: 'A value is missing for these. Nobody knows yet whether they are fine.',
  },
  /** The sign at the frame of a setting. */
  showWarning: (titles: string) => `Show the warning: ${titles}`,
  aboutSetting: 'About this setting',
  withChange: 'Design check, with the change',
  sidebar: {
    allClear: 'No critical findings and no warnings.',
    whole: (all: number, here: number) =>
      `${all === 1 ? '1 problem' : `${all} problems`} in the whole design, ${here === 0 ? 'none' : here} of ${all === 1 ? 'it' : 'them'} in this step.`,
    concerns: {
      step: 'In this step',
      guests: 'About the guests',
    },
    clear: {
      step: 'Nothing wrong in what is entered here so far.',
    },
    toSay: (n: number) =>
      n === 1 ? 'One question is still open:' : `${n} questions are still open:`,
    advice: (n: number) =>
      n === 1 ? '1 recommendation for this step' : `${n} recommendations for this step`,
    /** The ports of the servers, one line each. */
    portList: {
      title: 'Ports of each server',
      titleOne: 'Ports of the server',
      asList: 'The ports as a list',
      free: 'free',
      theSwitch: 'Switch',
      switches: (letters: string) => `Switch ${letters}`,
      server: 'to the other servers',
      router: 'internet router',
      oneSwitch: 'only on one switch',
      noCable: (ports: string) => `${ports} without a cable`,
      open: 'Opens this port under “Server ports”',
      down: 'down',
      lost: 'down in the simulated failure',
      part: (n: number, of: number) => `${n} of ${of} down in the simulated failure`,
      modules: (n: number) =>
        n === 1 ? 'one slot with an RJ45 module' : `${n} slots with an RJ45 module`,
      failure: (what: string) => `Simulated: ${what}`,
    },
  },
  card: {
    goToOperation: 'To Operation',
    goToDetails: 'Show the details',
    showAll: (n: number) => `Show all ${n}`,
    showLess: 'Show less',
    acceptedOn: (date: string, severity: Severity) => `Accepted ${date} · was ${severity}`,
    acceptanceVoided:
      'Your earlier risk acceptance no longer applies — the inputs behind this finding changed.',
    /** Not a risk but a contradiction: with it, nothing can be set up. */
    mustFix: 'Correct it in the design: it cannot work like this',
    goToSetting: 'Go to setting',
    goToGuests: 'Show the guests',
    goToBackups: 'Put them into a job',
    readAt: (date: string) => `As read from the servers on ${date}`,
    decideAgain: 'Decide again',
    hide: 'Hide',
    unhide: 'Show again',
    docs: 'Docs',
    acceptRisk: 'Accept risk',
    acceptCritical: 'Accept on my own responsibility',
    revoke: 'Revoke',
  },
  /** The questions about what no server tells, one after the other. */
  questions: {
    step: (n: number, total: number) => `Question ${n} of ${total}`,
    skip: 'I do not know',
    /** Answers that are entered in the design. */
    elsewhere: {
      accounts: 'Yes, enter the names',
      retention: 'No, change it in the design',
    } as Partial<Record<QuestionId, string>>,
    answered: 'Answered',
    fine: 'in order',
    change: 'Change',
    open: (n: number, scored: boolean) =>
      n === 1
        ? `1 question stays open.${scored ? ' In the score it costs as much as its worst answer.' : ''}`
        : `${n} questions stay open.${scored ? ' In the score each costs as much as its worst answer.' : ''}`,
    askAgain: 'Ask again',
    done: 'Every question is answered.',
    go: 'Answer the questions',
  },
  /** An accepted risk is looked at again on its day. */
  review: {
    task: (title: string) => `Accepted risk, decide again: ${title}`,
    by: (who: string) => `Decided by ${who}`,
    on: (day: string) => `To look at again on ${day}`,
    since: (day: string) => `To look at again since ${day}`,
    due: (n: number) =>
      n === 1 ? '1 accepted risk to look at again' : `${n} accepted risks to look at again`,
    dueText: 'Does the reason still hold? Decide again, or revoke it.',
    later: 'Accepted risks to look at again later',
    link: 'Show on the Design check page',
  },
  dialog: {
    again: (finding: string) => `Decide again: ${finding}`,
    by: 'Who decides',
    byHint: '(optional)',
    byCritical: 'Who takes the responsibility',
    byCriticalHint: '(required, appears in exported documentation)',
    review: 'Look at it again',
    reviews: {
      quarter: 'In 3 months',
      halfYear: 'In 6 months',
      year: 'In a year',
      day: 'On a day',
      never: 'Never',
    },
    day: 'Day',
    reviewOn: (day: string) => `On ${day} it is a task on the Operation page.`,
    reviewNever: 'It stays accepted until you revoke it or the settings behind it change.',
    keep: 'Keep accepting it',
    title: (finding: string) => `Accept risk: ${finding}`,
    titleCritical: (finding: string) => `Accept on own responsibility: ${finding}`,
    justification: 'Justification',
    justificationHint: '(required, appears in exported documentation)',
    placeholder: 'e.g. Homelab only — no production data; downtime acceptable.',
    understood:
      'I understand this configuration is not recommended and may cause data loss or downtime. The finding will reappear if the related settings change.',
    understoodCritical:
      'This is a critical finding, and I take the responsibility for it. I know that it can lead to data loss or downtime. It comes back if the related settings change.',
    cancel: 'Cancel',
    confirm: 'Accept risk',
    confirmCritical: 'I take the responsibility',
  },
  score: {
    notYet: 'Not rated yet: answer the first questions of the design.',
    ariaLabel: (score: number, verdict: string) => `Design ${score} of 100: ${verdict}`,
    caption: 'Design',
    of: (score: number) => `${score} of 100`,
    how: 'How the number comes about',
    start: 'To begin with',
    critical: (n: number, each: number) =>
      n === 1 ? '1 critical finding' : `${n} critical findings, ${each} each`,
    warning: (n: number, each: number) => (n === 1 ? '1 warning' : `${n} warnings, ${each} each`),
    accepted: (n: number) =>
      n === 1
        ? '1 accepted risk, at half its points'
        : `${n} accepted risks, each at half its points`,
    floor: 'It does not go below 0.',
    noRead: (n: number) =>
      `${n} more ${n === 1 ? 'warning was' : 'warnings were'} found on the servers and ${n === 1 ? 'does' : 'do'} not count: the number is about the design.`,
    noInfo: 'Recommendations cost nothing.',
    /** What open questions cost together. */
    questions: (n: number) =>
      n === 1
        ? '1 open question, as its worst answer'
        : `${n} open questions, each as its worst answer`,
    noUnknown: 'Answering a question never lowers the number.',
    verdict: {
      critical: 'Critical issues',
      questions: 'Questions open',
      healthy: 'Healthy',
      accepted: 'Nothing open, risks accepted',
      attention: 'Needs attention',
      atRisk: 'At risk',
    },
  },
  acceptedRisk: 'Accepted risk',
};
