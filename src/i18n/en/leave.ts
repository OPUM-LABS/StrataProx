// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The page on which a guest goes to another cluster of the same customer (engine/clusterMove.ts). */
export const leave = {
  button: 'Move to another cluster',
  title: (guest: string) => `Move ${guest} to another cluster`,
  back: (guest: string) => `Back to ${guest}`,
  paper: 'Both clusters are only planned',
  paperText: 'There is nothing to copy yet: the VM simply goes into the other plan.',
  paperGo: (name: string) => `Take it over into ${name}`,
  trust:
    'It is copied. The old one stays here, switched off, until you delete it yourself, so you can always go back.',
  none: 'This customer has no other cluster yet.',
  gone: (name: string) =>
    `The project ${name} is no longer there, or not for you to see. Choose another cluster.`,
  on: (name: string, step: number, of: number) => `Moves to ${name}: step ${step} of ${of}`,
  goOn: 'Go on',
  cancel: 'Do not move it',
  where: 'Where it goes',
  to: 'Cluster',
  way: 'How',
  ways: { direct: 'From server to server', backup: 'By a backup' },
  wayHint: {
    direct:
      'The servers copy it themselves. For this a server here has to reach one there on port 8006. Proxmox still marks it as experimental.',
    backup:
      'It is switched off, backed up here and restored there. That takes longer, but works without a connection between the clusters.',
  },
  online: 'It goes on running while it is copied',
  onlineHint:
    'Only when nothing about its network changes. It needs a CPU type that the servers there have too: with “host” it can crash.',
  notConnected:
    'The customer’s page says that these clusters are not connected, so only a backup works.',
  gets: 'What it gets there',
  id: 'ID',
  idHint: 'The suggestion is free there and lies in the range of that cluster.',
  storage: 'Storage',
  net: (old: string) => `Network, here ${old}`,
  address: 'New address',
  addressHint: (old: string) => `${old} is no address of the network there.`,
  choose: 'Choose …',
  before: 'Before the move',
  notes: {
    tooSmall:
      'Its disks are larger than the whole storage there. Choose another storage, or plan more space in that cluster.',
    noStorage: 'The other cluster has no storage for it. Plan one there first.',
    openNet: 'Choose a network for each of its network cards.',
    idTaken: 'This ID is taken there. Choose another one.',
    older:
      'The other cluster has an older Proxmox VE. Update it first: moving only works to the same or a newer version.',
    device:
      'It uses a card or USB device of its server. Take that out of its settings first; there it needs one of its own.',
    folders:
      'It uses folders of its server. They do not come along: copy what is in them, and take them out of its settings first.',
    ha: 'HA watches over it. It has to be taken out first, or HA starts it again here.',
    snapshots:
      'It has snapshots. They do not come along, and the way from server to server needs them deleted first.',
    replication: 'It is replicated to other servers here. End that first.',
    address:
      'It needs another address there. Change DNS and everything that knows the old address at the same time.',
    memory: 'It has more memory than a server there. Make it smaller first, or it does not start.',
    key: 'The backups here are encrypted. The other cluster needs the key once to read this one.',
    container: 'A container is always switched off for it.',
    offline: 'It is switched off while it is copied. Choose a time when nobody needs it.',
    experimental:
      'Proxmox marks this way as experimental. Have a backup of today, and begin with a VM nobody misses.',
    backups:
      'Its backups stay with this cluster. There it needs a new one: check that a backup job includes it.',
    size: (gb: string, storage: string) =>
      `${gb} GB have to be free on ${storage}. StrataProx does not know how full it is.`,
  },
  stop: 'This has to be solved first',
  toDo: 'Do this first',
  toKnow: 'Good to know',
  steps: {
    ready: 'Get it ready',
    open: 'Let the other cluster in on it',
    openDirect: 'Make a token there',
    copy: 'Copy it',
    look: 'Start it there and look',
    finish: 'Clean up',
  },
  next: (step: string) => `Done, next: ${step}`,
  undo: 'Do this step again',
  end: (name: string) => `Done: take it over into ${name}`,
  endText: (name: string) =>
    `StrataProx takes it off the list here and enters it in ${name}, with its new ID, storage and networks. Then that project opens.`,
  endOnly: 'Done: take it off the list here',
  endOnlyText: (name: string) =>
    `You may not change ${name}. Whoever may enters it there; it also shows up when that cluster is read.`,
  readyText: 'Look through the list above. What is to be typed for it stands here.',
  readyNone: 'There is nothing to type. Look through the list above, and go on.',
  openFile: 'The backup comes over as a file, so there is nothing to do here.',
  openNone:
    'Both clusters use the same place on the backup server, so there is nothing to do here.',
  lookText:
    'Look at it in the web interface there: does it start, does it reach the network, does its service work? Only then tell the others. If something is wrong, switch it off there and start the old one here again.',
  finishText:
    'Wait with the deleting until the new one has run for a few days and has a backup of its own.',
  manager: (address: string) =>
    `With the Datacenter Manager${address ? ` at ${address}` : ''} you can also click this step: choose the guest there and migrate it to the other cluster.`,
  sides: {
    here: (name: string) => `On a server of ${name}`,
    there: (name: string) => `On a server of ${name}`,
    node: (host: string, name: string) => `On ${host} (${name})`,
  },
  parts: {
    ha: 'Take it out of HA.',
    replication: 'End the replication. The first line shows which jobs there are.',
    token:
      'A token for this one move. It may do everything, and expires after two days. It shows its secret once: copy it.',
    print:
      'The fingerprint of this server, so that the old one knows whom it talks to. Copy what stands behind the “=”.',
    storage:
      'Make the backups of the old cluster visible there. It asks for the secret of the backup token of the old cluster.',
    key: 'Lend the key of the old backups. Without a connection, carry the file over by hand.',
    stop: 'Never start by itself here again, and switch it off.',
    stopOnline: 'Never start by itself here again.',
    send: 'Copy it over. It asks for the secret and the fingerprint first.',
    backup: 'Back it up one last time.',
    file: 'Carry the file over. Without a connection, use a disk.',
    restore: 'Restore the newest backup there.',
    nets: 'Put it into the right networks.',
    cloud: 'Give it the new address.',
    start: 'Start it.',
    again: 'What it had here before.',
    dropToken: 'Delete the token.',
    dropStorage: 'Take the way to the old backups away again. The backups themselves stay.',
    delete: 'Later: delete the old one. This cannot be undone.',
  },
};
