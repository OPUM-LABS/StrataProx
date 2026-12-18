/** Texts of the change plan for a running cluster (src/engine/changePlan.ts, v1.8 item 4). */
export const change = {
  before: {
    backup: {
      title: 'Make sure every guest has a fresh backup',
      detail:
        'A change to a running cluster can go wrong. Check that no guest is left without a backup job, and run the backup job once now (Datacenter → Backup → Run now), then check it finished without errors.',
      notBackedUp: '# guests that no backup job covers: should be none',
    },
    health: {
      title: 'Check the cluster is healthy before you start',
      detail:
        'Start only from a healthy cluster: every server in the quorum, Ceph without warnings, no HA service in an error state. Fix what is not, first.',
      quorum: '# Quorate: Yes, and every server listed',
      ceph: '# HEALTH_OK',
      ha: '# no service in “error”',
    },
  },
  after: {
    health: {
      title: 'Check the cluster is healthy after the change',
      detail: (servers: number) =>
        `The same checks as before the change, now with ${servers === 1 ? 'one server' : `${servers} servers`}. Ceph may need a while to rebalance after disks or servers changed: wait for HEALTH_OK.`,
      nodes: '# every planned server, and only those',
    },
    verify: {
      title: 'Check the cluster against the plan',
      detail:
        'Run the check from the Verify stage again and load its read there: it compares the servers with the target, link by link.',
    },
    finish: {
      title: 'Finish the change in StrataProx',
      detail:
        'Once the cluster runs as the target says, finish the change (button above): the target stays your project, and the project as it was before is kept as its own entry, to look back at or compare.',
    },
  },
  createCluster: {
    title: (cluster: string, host: string) => `Create the cluster ${cluster} on ${host}`,
    detail:
      'The single server becomes the first member of a cluster. Its guests stay where they are; the servers that join must have no guests.',
  },
  addServer: {
    title: (host: string) => `Add ${host}`,
    detail: (host: string, first: string, ceph: boolean) =>
      `Install Proxmox VE on ${host} (its answer file is in the Prepare stage) and apply its setup script (Per server stage). Then join it from ${host}: it asks for the root password of ${first}, and must not hold guests.${ceph ? ' Then install Ceph on it and create its OSDs; Ceph moves data onto them in the background.' : ''}`,
    join: (first: string) => `# on the new server; asks for the root password of ${first}`,
    osd: (count: number, size: string) => `# once per OSD disk: ${count} × ${size}`,
    mon: '# a monitor too, as the cluster has fewer than three',
  },
  removeServer: {
    title: (host: string) => `Remove ${host}`,
    detail: (host: string, ceph: boolean, ha: boolean) =>
      `${ha ? `Maintenance mode moves the HA guests off ${host}; migrate any other guests by hand.` : `Migrate every guest off ${host}.`}${ceph ? ' Take its OSDs out and wait until Ceph has copied their data elsewhere (HEALTH_OK) before destroying them.' : ''} Then shut it down for good and remove it from the cluster on another server. It must never come back online with its old configuration: reinstall it first.`,
    maintenance: '# HA guests move to the other servers',
    migrate: '# other guests: Bulk migrate in the GUI, or qm migrate <VMID> <target>',
    osdList: '# its OSD IDs',
    osdOut: '# Ceph copies their data elsewhere',
    waitHealthy: '# wait for HEALTH_OK before going on',
    osdDestroy: '# for each of its OSDs, on that server',
    monDestroy: '# it ran a monitor',
    shutdown: (host: string) => `# shut ${host} down, then on another server:`,
    cleanup: '# its leftover configuration, once it is out of the cluster',
  },
  osd: {
    title: (host: string) => `Change the Ceph disks of ${host}`,
    more: (host: string, count: number, size: string) =>
      `${host} gets ${count} more OSD${count === 1 ? '' : 's'} (${size} each). Create them one at a time; Ceph moves data onto them in the background.`,
    fewer: (host: string, count: number) =>
      `${host} loses ${count} OSD${count === 1 ? '' : 's'}. Take each out, wait until Ceph has copied its data elsewhere (HEALTH_OK), then destroy it.`,
    replace: (host: string) =>
      `The disks of ${host} change size or type. Replace them one at a time: create the new OSD, take an old one out, wait for HEALTH_OK, destroy it.`,
    create: '# once per new disk',
  },
  upgrade: {
    title: (from: number, to: number) => `Upgrade from Proxmox VE ${from} to ${to}`,
    detail:
      'Follow the official upgrade guide, one server at a time: move its guests off, upgrade it, reboot, check it rejoined, then the next. Run the checker on every server first and fix what it reports. With Ceph, Ceph must be on the release the guide asks for before the upgrade.',
    check: '# on every server, until it reports no failures',
  },
  update: {
    title: (title: string) => `Update: ${title}`,
    detail: (detail: string) =>
      `This step is different in the target. Only the difference is listed: the lines to run now, and the lines no longer planned as comments; a file is shown whole. Objects that exist already are changed (pvesh set, or in the GUI), not created a second time. The step as planned: ${detail}`,
    removed: (line: string) => `# no longer planned: ${line}`,
  },
  unplanned: {
    network:
      'Network (ports, bonds, VLANs, addresses, SDN): changing it on a running cluster can cut off access to the servers. StrataProx does not plan it yet; change it server by server with console access.',
    storage:
      'Storage (type, pools, replication, protocols): not planned by StrataProx yet; moving guests to new storage is done by hand (Move disk, storage migration).',
    clusterName:
      'The cluster name: a Proxmox VE cluster cannot be renamed. Keep the old name, or build a new cluster and move the guests.',
    qdevice: 'The QDevice: set it up or remove it by hand (see the QDevice guide).',
    downgrade:
      'Going back to an older Proxmox VE version is not possible: reinstall the servers instead.',
  },
};
