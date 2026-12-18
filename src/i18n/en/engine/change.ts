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
    prepareTitle: (host: string) => `Prepare ${host}`,
    prepareDetail: (host: string) =>
      `Cable ${host} as below (its rows of the switch port plan), install Proxmox VE with its answer file (Prepare stage) and apply its setup script (Per server stage). It joins the cluster empty: no guests on it.`,
    portsTitle: (host: string) => `Switch ports for ${host}`,
    title: (host: string) => `Join ${host} to the cluster`,
    detail: (host: string, first: string) =>
      `Run the join on ${host}. It asks for the root password of ${first} and copies the cluster configuration over; afterwards ${host} shows up in the GUI of every server.`,
    join: (first: string) => `# on the new server; asks for the root password of ${first}`,
  },
  cephAdd: {
    title: (hosts: string) => `Add ${hosts} to Ceph, gently`,
    detail:
      'Create every new OSD first, with rebalancing paused, then let Ceph move data once. While it moves, the guests’ disk traffic comes first (mClock profile high_client_ops); afterwards the default comes back. Moving the data can take hours; the cluster stays usable all the while.',
    pause: '# no data moves yet: create every new OSD first',
    onHost: (host: string) => `# on ${host}:`,
    mon: '# a monitor too, as the cluster has fewer than three',
    osd: (count: number, size: string) => `# once per OSD disk: ${count} × ${size}`,
    anyServer: '# then on any server:',
    clientsFirst: '# guests before recovery while data moves',
    resume: '# now Ceph moves data onto the new OSDs',
    watch: '# repeat until HEALTH_OK; ceph progress shows how far it is',
    reset: '# back to the default profile',
  },
  qdevice: {
    removeForNowTitle: 'Remove the QDevice for now',
    removeForNowDetail:
      'Servers join or leave the cluster. With a QDevice set up that is not supported: remove it first, and set it up again once the membership has changed (a step below).',
    removeTitle: 'Remove the QDevice',
    removeDetail:
      'The target has no QDevice: with an odd number of servers the cluster keeps its quorum without it. Shut down the witness host’s corosync-qnetd afterwards, or keep it for another cluster.',
    setupAgainTitle: 'Set the QDevice up again',
    setupTitle: 'Set up the QDevice',
    setupDetail: (witness: string) =>
      `The witness at ${witness} needs corosync-qnetd (see the QDevice guide). Every server, the new ones too, needs corosync-qdevice; then run the setup once, from any server.`,
    everyServer: '# on every server',
    once: '# once, on one server',
    statusComment: '# Votes and Qdevice as expected',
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
    downgrade:
      'Going back to an older Proxmox VE version is not possible: reinstall the servers instead.',
  },
};
