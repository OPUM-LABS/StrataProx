// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "app". Keys are referenced as t.app.<key>. */
export const app = {
  wizardSteps: 'Steps of the design',
  /** The way back in the design. */
  undo: {
    undo: 'Undo',
    /** The last edit was made on another page: it says so before anybody clicks. */
    undoIn: (step: string) => `Undo in ${step}`,
    redo: 'Redo',
    nothing: 'Nothing to undo since the project was opened here.',
    /** In place of the edits, while there are none. */
    versions: 'Older versions',
    saved: 'Every change is saved at once.',
    waits:
      'StrataProx does not answer. Your changes are kept in this browser and sent once it does.',
    undoOf: (step: string) => `Undo the last change under ${step}`,
    redoOf: (step: string) => `Make the change under ${step} again`,
    discard: (n: number) => (n === 1 ? 'Discard 1 change' : `Discard ${n} changes`),
    changes: (n: number) =>
      n === 0 ? 'What changed' : `What changed (${n} ${n === 1 ? 'edit' : 'edits'})`,
    changesHint: 'Shows what your edits made of the design. There you can also discard them all.',
    opened: 'Before',
    noDifference: 'Your edits cancel each other out: the design is as it was before them.',
    changesText:
      'The design before your edits here, and now. Only what differs is listed. After a change from another tab it counts from there.',
    settings: 'Settings that differ',
    order: 'To order',
    discardHint: 'Back to how the design was before these edits. Undo brings it all back.',
    undone: (step: string) => `Undone: a change under ${step}`,
    redone: (step: string) => `Made again: a change under ${step}`,
    discarded: 'All changes discarded',
  },
  /** A page that cannot be drawn: never an empty window (test round 10). */
  broken: {
    title: 'This page cannot be shown',
    text: 'StrataProx made a mistake while drawing it. Your project is saved, nothing is lost.',
    undoText: 'It most likely came with the last edit. Undo it, and the page is back.',
    undo: 'Undo the last edit',
    again: 'Try again',
    projects: 'Go to Projects',
    versions:
      'Self-hosted, an older state of the project is under Projects → Versions of this project.',
    detail: 'What went wrong',
  },
  openCount: (n: number) => (n === 1 ? '1 thing open' : `${n} things open`),
  stepAssumed: 'No server tells it: something here is only assumed',
  stepClear: 'nothing open',
  criticalCount: (n: number) => `${n} critical`,
  warningCount: (n: number) => `${n} warning${n === 1 ? '' : 's'}`,
  skipToContent: 'Skip to content',
  footer: {
    source: 'Source code',
    licence: 'Free software (AGPL-3.0)',
    coffee: 'Buy me a coffee',
    disclaimer:
      'StrataProx comes with no warranty. Check every generated command before you run it: you use the plans at your own risk.',
  },
  taken: (name: string, now: string) =>
    `“${name}” was deleted in another tab. This tab shows “${now}” now.`,
  changedElsewhere: (name: string) =>
    `“${name}” was changed in another tab. This page shows it as it is now, and “Undo” begins anew from here.`,
  disclaimer: {
    title: 'StrataProx is under heavy development. No warranty; use it at your own risk.',
    data: 'You may lose data: projects are stored only in this browser, and an update can change how. Export them as JSON regularly.',
    dataService:
      'StrataProx keeps your projects in its data folder, with older versions of each. Set up the backup of StrataProx: an update can still go wrong.',
    commands:
      'Generated commands, scripts and configs can contain mistakes. Read them, try them on a test system first, and have a working backup of your servers.',
    ok: 'Understood',
  },
  restoreErrorTitle: 'Saved project not restored',
  restoreErrorBody: (backupKey: string, reason: string) =>
    `The project that was open could not be read, so an empty one is open now. A copy of the text was kept under "${backupKey}" in localStorage. Reason: ${reason}`,
  restoredCopyBody: (at: string, backupKey: string, reason: string) =>
    `The project that was open could not be read, so an older copy of it is open now, last changed ${at}. The text that could not be read was kept under "${backupKey}" in localStorage. Reason: ${reason}`,
  saveFailedTitle: 'Your changes are not being saved',
  saveFailedBody:
    'This browser has no more room for StrataProx. Export the open project as a file now; then delete projects you no longer need. What you change until then is gone when you close the page.',
  saveFailedService:
    'This browser has no more room for StrataProx. Your changes are still sent to StrataProx while this page is open. Delete projects you no longer need.',
  importFailed: 'Import failed — the current project was not changed',
  topBar: {
    signedIn: 'Signed in:',
    signedInAs: (name: string) =>
      `Signed in as ${name}. What is done here is logged under this name.`,
    projectName: 'Project name',
    pveVersion: 'Proxmox VE version',
    wizard: 'Design',
    deploymentPlan: 'Deployment plan',
    documentation: 'Documentation',
    change: 'Change',
    samplesTitle: 'Start from a sample project',
    importTitle: 'Import a cluster',
    exportTitle: 'Export project (JSON)',
    lightTheme: 'Switch to light theme',
    darkTheme: 'Switch to dark theme',
    expert: 'Expert view',
    expertText:
      'For whoever knows Proxmox VE: commands are open, explanations and the score are away. Warnings stay.',
    expertUnsaved: 'It could not be saved, so it only counts until you reload the page.',
    expertOn: 'Switch on the expert view',
    expertOff: 'Switch off the expert view',
    menu: 'Language, appearance and settings',
    reset: 'Reset project',
    resetConfirm:
      'Reset the project to defaults? Its name stays. Your changes are lost — export first if needed.',
    resetConfirmKept:
      'Reset the project to defaults? Its name stays. What it is now stays among its versions on the Projects page, so you can restore it.',
  },
  samples: {
    /** Tags that are words and no names. */
    tags: {
      ...{ Replication: 'Replication', 'Full mesh': 'Full mesh', 'Two rooms': 'Two rooms' },
      Standalone: 'Standalone',
    } as Record<string, string>,
    /** By sample id; missing ones fall back to the data's text. */
    items: {
      'ceph-3-node': {
        title: '3-server Ceph cluster',
        description:
          'Hyper-converged HA cluster with 12 NVMe OSDs, redundant switches, LACP bonds and separate Ceph public and cluster networks.',
      },
      'zfs-3-node': {
        title: '3-server cluster with ZFS replication',
        description:
          'HA without shared storage: every server keeps its VMs on mirrored SSDs and replicates them to another one over a 10 GbE network of its own. A failover loses the changes since the last replication.',
      },
      'homelab-2-node': {
        title: '2-server homelab + QDevice',
        description:
          'Two small hosts with ZFS replication and mirrored boot disks, HA thanks to a QDevice on the backup server, a separate Corosync link, two switches and an offsite backup copy.',
      },
      'mesh-3-node': {
        title: '3-server Ceph full mesh (FRR)',
        description:
          'Switchless 25 GbE full mesh for Ceph with FRR OpenFabric; only the 1 GbE ports go to a switch.',
      },
      'san-4-node': {
        title: '4-server cluster with iSCSI SAN',
        description:
          'Existing dual-controller SAN via iSCSI multipath with shared LVM, QDevice for the even server count, PBS plus Veeam.',
      },
      'nas-3-node': {
        title: '3-server cluster with NFS NAS',
        description:
          'HA with the VMs on a NAS with two controllers, reached over a 10 GbE storage network of its own on two switches. Simple to run; the NAS is the one part everything depends on.',
      },
      'metro-4-node': {
        title: '4-server cluster across two rooms',
        description:
          'Two servers, a switch and a SAN array in each room; the arrays mirror each other and the QDevice stands in a third room. If either room fails, the other one carries on.',
      },
      standalone: {
        title: 'Single host',
        description:
          'One Proxmox VE host with a ZFS mirror and backups to a remote Proxmox Backup Server.',
      },
    } as Partial<Record<string, { title: string; description: string }>>,
  },
  ui: {
    dismiss: 'Dismiss',
    copy: 'Copy',
    copied: 'Copied',
    commandsLabel: 'Commands',
    copyCommands: 'Copy commands',
    download: 'Download',
    increase: 'Increase',
    decrease: 'Decrease',
  },
};
