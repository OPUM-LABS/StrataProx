/** English texts — namespace "app". Keys are referenced as t.app.<key>. */
export const app = {
  wizardSteps: 'Steps of the design',
  openCount: (n: number) => (n === 1 ? '1 thing open' : `${n} things open`),
  stepClear: 'nothing open',
  criticalCount: (n: number) => `${n} critical`,
  warningCount: (n: number) => `${n} warning${n === 1 ? '' : 's'}`,
  skipToContent: 'Skip to content',
  footer: {
    madeBy: 'Made by',
    disclaimer:
      'StrataProx comes with no warranty. Check every generated command before you run it: you use the plans at your own risk.',
  },
  disclaimer: {
    title: 'StrataProx is under heavy development. No warranty; use it at your own risk.',
    data: 'You may lose data: projects are stored only in this browser, and an update can change how. Export them as JSON regularly.',
    commands:
      'Generated commands, scripts and configs can contain mistakes. Read them, try them on a test system first, and have a working backup of your servers.',
    ok: 'Understood',
  },
  welcome: {
    title: 'New here?',
    before: 'Adjust the defaults step by step, or',
    link: 'start from a sample project',
    after: '(3-node Ceph, 2-node homelab with QDevice, full mesh, SAN…).',
  },
  restoreErrorTitle: 'Saved project not restored',
  restoreErrorBody: (backupKey: string, reason: string) =>
    `Your saved project could not be restored, so StrataProx started with defaults. A copy was kept under "${backupKey}" in localStorage. Reason: ${reason}`,
  importFailed: 'Import failed — the current project was not changed',
  topBar: {
    projectName: 'Project name',
    pveVersion: 'Proxmox VE version',
    wizard: 'Design',
    deploymentPlan: 'Deployment plan',
    documentation: 'Documentation',
    change: 'Change',
    samplesTitle: 'Start from a sample project',
    importTitle: 'Import…',
    importWords: 'Project file or running cluster',
    exportTitle: 'Export project (JSON)',
    lightTheme: 'Switch to light theme',
    darkTheme: 'Switch to dark theme',
    toggleTheme: 'Toggle theme',
    reset: 'Reset project',
    resetConfirm: 'Reset the project to defaults? Your changes are lost — export first if needed.',
  },
  samples: {
    title: 'Start from a sample project',
    close: 'Close',
    footer: 'A sample opens as a new project; the current one stays in your projects.',
    /** Sample titles/descriptions by sample id; missing ids fall back to the data text. */
    items: {
      'ceph-3-node': {
        title: '3-node Ceph cluster',
        description:
          'Hyper-converged HA cluster with 12 NVMe OSDs, redundant switches, LACP bonds and separate Ceph public and cluster networks.',
      },
      'zfs-3-node': {
        title: '3-node cluster with ZFS replication',
        description:
          'HA without shared storage: every server keeps its VMs on mirrored SSDs and replicates them to another one over a 10 GbE network of its own. A failover loses the changes since the last replication.',
      },
      'homelab-2-node': {
        title: '2-node homelab + QDevice',
        description:
          'Two small hosts with ZFS replication and mirrored boot disks, HA thanks to a QDevice on the backup server, a separate Corosync link, two switches and an offsite backup copy.',
      },
      'mesh-3-node': {
        title: '3-node Ceph full mesh (FRR)',
        description:
          'Switchless 25 GbE full mesh for Ceph with FRR OpenFabric; only the 1 GbE ports go to a switch.',
      },
      'san-4-node': {
        title: '4-node cluster with iSCSI SAN',
        description:
          'Existing dual-controller SAN via iSCSI multipath with shared LVM, QDevice for the even node count, PBS plus Veeam.',
      },
      'nas-3-node': {
        title: '3-node cluster with NFS NAS',
        description:
          'HA with the VMs on a NAS with two controllers, reached over a 10 GbE storage network of its own on two switches. Simple to run; the NAS is the one part everything depends on.',
      },
      'metro-4-node': {
        title: '4-node cluster across two rooms',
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
