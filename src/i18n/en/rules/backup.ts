// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts of the rules in src/engine/rules/backup.rules.ts, keyed by rule id (see cluster.ts). */
export const backup = {
  'backup.same-storage': {
    label: 'Backups are kept apart from the disks',
    title: (ids: string) => `${ids} holds guest disks and their backups`,
    detail:
      'If that storage fails, is deleted or is encrypted by ransomware, the guests and their backups are gone together. Keep backups on another device, best a Proxmox Backup Server.',
  },
  'backup.none': {
    label: 'Backups are planned',
    title: 'No backup planned',
    titleJobs: 'Backups without a backup server',
    detailJobs:
      'The backup jobs write full copies to a storage. They work, but each one needs the whole space again, nothing checks them later, and whoever controls the servers can delete them. A Proxmox Backup Server stores only what changed, verifies it and keeps it apart.',
    detail:
      'HA, RAID, Ceph replication and snapshots protect against hardware failure — not against deletion, corruption, ransomware or a lost cluster. Add a target under Backup: a Proxmox Backup Server, a NAS, or the product that makes your backups.',
  },
  'backup.pbs-in-cluster': {
    label: 'Backup server independent of the cluster',
    title: 'PBS runs inside the cluster it backs up',
    detail:
      'If the cluster or its storage is lost, the backups go with it, exactly when you need them. Run PBS on separate hardware, or at least sync its datastore to a remote PBS.',
  },
  'backup.offsite-building': {
    label: 'The offsite copy is outside the building',
    title: 'Offsite copy in the same building',
    detail:
      'The offsite copy stands in another room of the same building: it survives a fire in the server room, but not one that takes the building, nor a flood or a break-in there. A copy outside the building (another site or a provider) covers that.',
  },
  'backup.guest-left-out': {
    label: 'Every VM still to be created is in a backup job',
    title: (n: number) => (n === 1 ? 'A VM is in no backup job' : `${n} VMs are in no backup job`),
    detail:
      'The backup jobs only save the guests they name. These are planned, but in none of them. Add them to a job, or let one job save all guests.',
  },
  'backup.vm-space': {
    label: 'The backup server as a VM has room for its backups',
    title: (size: string) => `No room for ${size} of backups on the storage of the VMs`,
    detail: (id: string, room: string) =>
      `The backup server runs as a VM, so its datastore lies on ${id} with all other guests. Plan at most ${room} there. Take a server of its own, or give it a storage outside the cluster.`,
  },
  'backup.no-offsite': {
    label: 'Offsite copy (3-2-1)',
    title: 'No offsite backup copy',
    detail:
      'All backups are in the same place as the cluster. Fire, theft or ransomware can destroy both. Follow 3-2-1: add a PBS sync job to a remote PBS (or a Veeam backup copy job) at another site.',
    detailOther:
      'All backups are in the same place as the cluster. Fire, theft or ransomware can destroy both. Follow 3-2-1: let your backup solution keep a second copy at another site.',
    detailStorage:
      'All backups are in the same place as the cluster. Fire, theft or ransomware can destroy both. Follow 3-2-1: let the NAS copy them to a second device at another site.',
  },
  'backup.single-uplink': {
    label: 'Backup server on both switches',
    title: 'The backup server hangs on one switch',
    detail:
      'If that switch fails, the backup server is cut off: backups pause and nothing can be restored until the switch is back. Give it a second NIC on the other switch (Backup → the backup server → Cabled to).',
  },
  'backup.slow-line': {
    label: 'Speed of the way to the backup server',
    title: (hours: number) => `Bringing everything back would take about ${hours} hours`,
    detail: (tb: number, gbps: number, hours: number) =>
      `Backups use the management network, and that hangs on a port with ${gbps} GbE. The nightly run copies only what has changed. But the first backup, and a restore after a loss, copy all ${tb} TB: about ${hours} hours. Put the management network on a faster port (Networking → Server ports), or accept that time.`,
  },
  'backup.veeam': {
    label: 'Veeam integration notes',
    title: 'Veeam needs its plug-in and workers',
    detail:
      'Veeam Backup & Replication 12.2 or later with the Proxmox VE plug-in. It deploys small worker VMs on the cluster that read guest disks; give them network access to the Veeam repository.',
  },
  'operations.no-subscription': {
    label: 'Repository suits production',
    title: 'No-subscription repository on an HA cluster',
    detail:
      'Updates from pve-no-subscription are tested less thoroughly than the enterprise repository, and there is no vendor support. For production HA clusters a subscription is recommended.',
  },
  'operations.gpu-ha': {
    label: 'Passthrough guests and HA',
    title: 'GPU passthrough guests normally cannot live-migrate',
    detail:
      'A VM with a physical PCIe device has to be shut down to move it (exception, still experimental: some NVIDIA GPUs whose mapping is marked live-migration-capable). With a PCI resource mapping, it can start on every server that has an equivalent device, also by HA — define the mapping for every candidate server.',
  },
  'operations.gpu-iommu': {
    label: 'Passthrough prerequisites',
    title: 'Passthrough needs IOMMU and vfio',
    detail:
      'Enable VT-d / AMD-Vi in the BIOS, verify IOMMU groups (`pvesh get /nodes/<node>/hardware/pci --pci-class-blacklist ""`), load the vfio modules and keep host drivers off the GPU.',
  },
  'operations.nested-virt': {
    label: 'Nested virtualization and migration',
    title: 'Nested virtualization requires CPU type host',
    detail:
      'Nested guests need CPU type `host`, which exposes the exact host CPU. Live migration then only works between servers with identical CPUs.',
  },
  'operations.only-root': {
    label: 'Named admin accounts',
    title: 'Only root is planned',
    detail:
      'Everyone signing in as root@pam shares one password, and the task log cannot say who changed what. Plan one admin account per person, each with a second factor, and keep root for the console.',
  },
  'backup.short-retention': {
    label: 'Retention reaches back far enough',
    title: 'Backups are kept for less than a month',
    detail: (days: number) =>
      `The oldest backup can be only ${days} days old. Ransomware, deleted files and silent corruption are often noticed only after weeks; keep weekly and monthly backups as well.`,
    keepAllTitle: 'Nothing is ever pruned',
    keepAllDetail:
      'With every keep option at 0, PBS keeps every backup and the datastore grows until it is full. Set a retention.',
  },
  'backup.datastore-size': {
    label: 'Datastore size fits the backups',
    title: 'The datastore is tight',
    fullTitle: 'The backups do not fit on the datastore',
    maybeTitle: 'The datastore could become tight',
    detail: (disk: string, usual: string, most: string) =>
      `The datastore has ${disk} TB. The kept backups usually need about ${usual} TB; with ${most} TB you are on the safe side. Both leave 20 % free for garbage collection. Add disk space, shorten the retention, or check the change rate.`,
  },
  'backup.storage-size': {
    label: 'Backups fit on the storage and in the copy',
    title: (ids: string) => `The backups do not fit: ${ids}`,
    offsite: 'offsite copy',
    needs: (id: string, has: string, usual: string) =>
      `${id}: ${has} TB for backups, usually about ${usual} TB needed.`,
    full: 'Straight to a storage, every backup is a full copy, only compressed.',
    what: 'Add disk space, keep fewer backups, or back up fewer guests there. 20 % are to stay free.',
  },
  'backup.night': {
    label: 'The work of the night is in a good order',
    title: {
      order: 'The night runs in the wrong order',
      close: 'Two jobs of the night run at the same time',
    },
    detail: {
      order: (first: string, at: string, second: string, then: string) =>
        `In this order, ${first} (${at}) works on the state of the day before: ${second} comes only at ${then}. The order is: back up, delete the old ones, free their space, copy.`,
      close: (first: string, at: string, second: string, then: string) =>
        `Less than an hour apart: ${first} (${at}) and ${second} (${then}). They slow each other down, and the later one may miss what the first has not finished.`,
    },
    steps: {
      backup: 'the backup',
      prune: 'deleting the old ones',
      gc: 'freeing the space',
      sync: 'the offsite copy',
    },
  },
  'operations.no-alerts': {
    label: 'Failures are reported',
    title: 'Nobody hears about a failed backup',
    detail:
      'Without a notification target, a failed backup or a fenced server only goes to root by the server’s own mail, which most mail servers reject. Failures then stay unnoticed until something is missing. Choose mail, Gotify or a webhook.',
  },
  'operations.ceph-alerts': {
    label: 'Ceph health is reported',
    title: 'Ceph’s health warnings are not sent',
    detail:
      'The Proxmox VE notifications do not cover Ceph’s health, and Ceph’s alerts module can only mail. With Gotify or a webhook, check Ceph weekly (page “Operation”) or give Ceph an SMTP server as well.',
  },
  'backup.unencrypted': {
    label: 'Backups are encrypted',
    title: 'The backups are not encrypted',
    detail:
      'Whoever gets at the backup server or its disks can read the data of every guest. Encryption happens on the servers and costs little; the key belongs in the vault.',
    detailOffsite:
      'The backups also leave the building unencrypted. Whoever gets at either copy can read the data of every guest. Encryption happens on the servers and costs little; the key belongs in the vault.',
  },
  'security.wide-sources': {
    label: 'Few networks reach the GUI and SSH',
    title: (nets: string) => `Very wide admin sources: ${nets}`,
    detail:
      'The firewall lets more than 65,000 addresses reach the GUI and SSH, so it hardly protects them. Name the management network, a VPN or single admin computers.',
  },
  'security.acme-domain': {
    label: 'Let’s Encrypt can check the domain',
    title: (domain: string) => `No Let’s Encrypt certificate for ${domain}`,
    detail:
      'Let’s Encrypt only issues certificates for public domains it can check. Use a domain you own for the server names (Servers → Names), or a certificate of your own CA.',
  },
  'migration.vsan': {
    label: 'The importer can read the VMware disks',
    title: 'VMs on vSAN cannot be imported directly',
    detail:
      'The importer of Proxmox VE cannot read vSAN. The disks must first move to another datastore (NFS or local VMFS), which needs space for them and time. Accept this once that space is there.',
  },
  'rooms.rack-full': {
    label: 'Every device has a place in a rack',
    title: 'Not everything fits into the racks',
    detail:
      'These devices have no free place high enough in the racks of their room. Add a rack, choose a higher one, or move the others together.',
    units: (n: number) => `${n} unit${n === 1 ? '' : 's'}`,
  },
  'power.no-ups': {
    label: 'A UPS is planned',
    title: 'No UPS planned',
    detail:
      'In a power failure all servers stop hard at the same moment; no redundancy in the cluster helps. Data written last can be lost. A UPS gives them time to shut down.',
  },
  'power.ups-small': {
    label: 'The UPS is large enough',
    title: 'The UPS is too small',
    tight: 'The UPS has nothing to spare',
    needs: (ups: string, va: number, watts: number, need: number) =>
      `${ups}: ${watts} W hang on ${va} VA; about ${need} VA are right.`,
    what: 'A UPS that carries too much switches off when the power fails, and everything on it stops hard. Plan a larger one, or take devices off it.',
  },
  'power.room-without-ups': {
    label: 'Every room has a UPS',
    title: (room: string) => `${/^[AB]$/.test(room) ? `Room ${room}` : room} has no UPS`,
    detail:
      'The other room has one. When the power fails, these stop hard at once, and the servers on battery lose what they need from here:',
  },
  'power.ups-idle': {
    label: 'Something is plugged into every UPS',
    title: (room: string) =>
      `Nothing is left in ${/^[AB]$/.test(room) ? `Room ${room}` : room} but the UPS`,
    detail:
      'It stays in the design until you say where it goes: move it to the other room, or remove it. As long as it is here, it is on the order list and in the documents.',
  },
  'power.short-runtime': {
    label: 'The battery lasts long enough',
    title: (minutes: number) => `A battery for ${minutes} minutes is short`,
    detail: (needed: number) =>
      `The servers start to shut down with ${needed} minutes left. With this battery that is at once or too late, even in a short power failure. Plan at least ${needed + 5} minutes.`,
  },
  'security.ssh-passwords': {
    label: 'SSH with keys only',
    title: 'SSH accepts passwords',
    detail:
      'Proxmox VE lets root sign in over SSH with a password, which can be guessed or stolen. With keys only, that is no longer possible; the cluster keeps working.',
  },
};
