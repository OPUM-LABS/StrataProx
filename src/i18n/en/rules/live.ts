/** Texts of the rules in src/engine/rules/live.rules.ts: gaps on the running servers. */
const guests = (n: number) => (n === 1 ? '1 guest' : `${n} guests`);

export const live = {
  names: (names: string, more: number) => `${names}${more > 0 ? ` and ${more} more` : ''}.`,
  /** Note at a guest that does not run. */
  off: 'off',
  'live.guest-backup': {
    label: 'Every guest is in a backup job',
    title: (n: number) => `${guests(n)} without a backup job`,
    detail:
      'No active backup job of Proxmox VE includes them. If one is deleted, encrypted or damaged, it is gone. Add them to a job, or accept this for guests you can do without.',
  },
  'live.guest-disks': {
    label: 'Backups include all disks',
    title: (n: number) => `Backups leave out disks of ${guests(n)}`,
    detail:
      'The disks in brackets are not in the backup: a VM’s disk has its backup option off, and a container’s extra mount point is left out unless it is turned on there. Turn it on, or accept it if the data is kept elsewhere.',
  },
  'live.snapshots': {
    label: 'No forgotten snapshots',
    title: (n: number) => `Old snapshots on ${guests(n)}`,
    detail:
      'These have snapshots older than 30 days. A snapshot is no backup: it lies on the same storage, keeps growing with every change and can fill it or slow the guest down. Delete those you no longer need.',
  },
  'live.corosync-link': {
    label: 'Corosync has a second link',
    title: 'Corosync has only one link',
    detail:
      'If that network fails or is overloaded, the servers lose each other: the cluster can no longer be changed, and with HA the servers restart. Add a second link on another network, best on ports and switches of its own.',
  },
  'live.single-port': {
    label: 'The servers have more than one network path',
    title: (n: number) => `All networks on one port (${n === 1 ? '1 server' : `${n} servers`})`,
    detail: (ports: string) =>
      `${ports}. Management, cluster and guests share this port. If the port, its cable or the switch fails, the server is cut off and its guests with it; heavy traffic also disturbs Corosync. Bond a second port, or at least give Corosync a port of its own.`,
  },
  'live.ram': {
    label: 'The running guests fit into the RAM',
    server: (host: string, used: string, has: string) => `${host}: ${used} of ${has} GB`,
    title: (n: number) => `Little RAM left on ${n === 1 ? '1 server' : `${n} servers`}`,
    detail: (list: string) =>
      `${list}. That is what its running guests may use; Proxmox VE and the ZFS cache need some too. When the RAM runs out, the server stops a guest. Give guests less, or move one to another server.`,
  },
  'live.versions': {
    label: 'All servers have the same version',
    title: 'The servers have different versions',
    detail: (list: string) =>
      `${list}. This is fine during an update, but not for long: moving a guest to an older version can fail. Bring all servers to the same one.`,
  },
  'live.ceph-health': {
    label: 'Ceph is healthy',
    title: (status: string) => `Ceph reports ${status}`,
    detail:
      'Ceph was not healthy when the servers were read. `ceph health detail` on a server says why.',
  },
  'live.agent': {
    label: 'VMs use the guest agent',
    title: (n: number) => `Guest agent off on ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'With the agent, backups catch the file systems in a clean state, the VM shuts down properly and Proxmox VE shows its addresses. Install it in the VM and turn it on in its options.',
  },
  'live.autostart': {
    label: 'Running guests start with the server',
    title: (n: number) => `${guests(n)} will stay off after a restart`,
    detail:
      'They run now, but “Start at boot” is off and HA does not watch over them. After a power failure someone has to start them by hand.',
  },
  'live.cpu-type': {
    label: 'VMs have a current CPU type',
    title: (n: number) => `Very old CPU type on ${n === 1 ? '1 VM' : `${n} VMs`}`,
    detail:
      'These show the VM a CPU without newer instructions such as AES, so encryption is slow and some current systems do not start. x86-64-v2-AES runs on nearly every server; it applies after the VM is stopped and started.',
  },
};
