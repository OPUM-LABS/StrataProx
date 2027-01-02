// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Design → Administration. */
export const admin = {
  change: 'Change',
  done: 'Done',
  cancel: 'Cancel',
  changeAria: (of: string) => `Change ${of}`,
  removeAria: (of: string) => `Remove ${of}`,
  people: {
    none: 'Only root signs in. Then the log cannot tell who did what.',
    nobody: 'Nobody here has every right: only root could change the servers.',
    add: 'Add a person',
    goneNow: (name: string) => `Somebody else has removed or renamed ${name} just now.`,
    nameAria: 'Names of the new people',
    fullName: (name: string, short: string) =>
      `“${name}” has a space, and a name to sign in has none. One person: ${short}. Two people: a comma between them.`,
    badName: (name: string) => `“${name}” does not work: letters, digits, dots and dashes.`,
    there: (name: string) => `${name} is in the list already.`,
    full: (n: number) => `At most ${n} people. For more, use groups of your directory.`,
    may: 'May do',
    roles: {
      all: {
        label: 'Everything',
        description:
          'The role Administrator: servers, storage, network, people. With a second factor, please.',
      },
      vms: {
        label: 'VMs and containers',
        description:
          'Creates, changes and deletes all of them, with disks and network cards. Changes nothing about the servers.',
      },
      look: { label: 'Only look', description: 'Sees everything and changes nothing.' },
    },
    name: 'Name',
    signIn: 'Signs in with',
    signInHint:
      'An own password is kept by Proxmox VE. With a directory (LDAP, Active Directory), people use the one they have.',
    own: 'own password',
    directory: 'directory',
    from: (realm: string) => `from the directory ${realm}`,
    realmHint: 'What the directory is called in Proxmox VE: Datacenter → Permissions → Realms.',
    directoryFirst: (realms: string) =>
      `Set up the directory first (${realms}): Datacenter → Permissions → Realms. The script creates the accounts, not the directory.`,
  },
  sources: {
    title: 'From where',
    why: 'Only these networks reach the web interface and SSH once the firewall is on. Without a list it is the management network.',
    management: 'Management',
    noName: 'no name',
    add: 'Add a network',
    nameNew: 'Name of the new network',
    nameExample: 'e.g. VPN',
    addressNew: 'Address or subnet of the new network',
    nameAria: (cidr: string) => `Name of ${cidr}`,
    bad: 'An address or a subnet, such as 192.0.2.0/28.',
    notManagement: (cidr: string) =>
      `The management network ${cidr} is not in the list: from there, nobody reaches the servers once the firewall is on.`,
  },
  told: {
    none: 'Nobody is told.',
    noneText: 'A failed backup only goes to root on the server, and often never arrives.',
    noFailures: 'Nobody hears about failures: a failed backup would stay unnoticed.',
    add: 'Add a target',
    addQuestion: 'Where to?',
    why: 'Failures are failed backups and replications, a server that was fenced, and a dying disk. Updates is a note a day while packages wait.',
    kinds: { smtp: 'Email', gotify: 'Gotify', webhook: 'Webhook' },
    told: { both: 'failures and updates', failures: 'only failures', updates: 'only updates' },
    hears: 'Hears about',
    hearsHint:
      'Failures: failed backups and replications, a fenced server, a dying disk. Updates: a note a day while packages wait.',
    missing: 'address missing',
    webhook: 'address is entered in Proxmox VE',
    toHint: 'One or several, separated by commas. A team address outlives a person’s.',
    serverHint: 'Empty: the cluster script asks for it.',
    mode: 'Encryption',
    modeHint:
      'STARTTLS uses port 587, TLS port 465. Without encryption it is port 25 and no password is sent: only for a relay in your own network. Ceph sends its own mails over port 465 or 25.',
    modes: { starttls: 'STARTTLS', tls: 'TLS', insecure: 'none' },
    secrets:
      'The cluster script asks for passwords and tokens. They go straight to Proxmox VE and are not kept here.',
  },
  protect: {
    on: 'Switch on',
    keysOnly: 'Allow keys only',
    keysNot: 'Allow passwords too',
    encrypt: 'Encrypt',
    encryptNot: 'Do not encrypt',
    off: 'Switch off',
    names: {
      ssh: 'SSH',
      certificate: 'Certificate',
      disks: 'Ceph disks',
      disksOther: 'Disks',
      log: 'Log server',
    },
    sshKeys: 'keys only',
    sshPassword: 'passwords work too',
    certificateWhy:
      'Of the web interface. One that browsers trust makes a false server stand out: with the warning every day, nobody looks any more.',
    selfSigned: 'Proxmox’s own, the browser warns',
    notWith: (domain: string) => `Let’s Encrypt, but not possible with ${domain}`,
    email: 'Email for Let’s Encrypt',
    emailHint: 'Let’s Encrypt keeps it with the account.',
    dns: 'DNS provider',
    dnsHint:
      'The short name of the DNS plugin in Proxmox VE, such as cf for Cloudflare or ovh. The access to it is entered on the server and not kept here.',
    dnsExample: 'e.g. cf',
    privateDomain: (domain: string) =>
      `Let’s Encrypt gives no certificate for ${domain}: it needs a domain that is known on the internet.`,
    encrypted: 'encrypted',
    notEncrypted: 'not encrypted',
    notOffered: 'no encryption by Proxmox VE',
    atTheStorage: 'set on the SAN or NAS',
    logWhy:
      'Gets a copy of every server’s log, so that somebody who got in cannot erase the traces.',
    logTo: (address: string) => `copy to ${address}`,
    noLog: 'only on the servers themselves',
    logAddress: 'Address of the log server',
  },
  manager: {
    label: 'Where it runs',
    hint: 'The Proxmox Datacenter Manager is one web interface for several clusters and backup servers: their state, updates, and VMs that move from one cluster to another. It is free, and worth it from two clusters on. No cluster needs it to run.',
    options: {
      none: { label: 'None', text: 'Each cluster has its own web interface, as always.' },
      own: {
        label: 'Own machine',
        text: 'A small server here. It works whatever happens to a cluster.',
      },
      vm: {
        label: 'VM on this cluster',
        text: 'Nothing to buy. If this cluster stands still, the common view is gone too.',
      },
      elsewhere: {
        label: 'Somewhere else',
        text: 'It is there already or stands at another site. This cluster is only added to it.',
      },
    },
    use: (project: string, address: string) => `Use the one of ${project} (${address})`,
  },
  monitoring: { port: 'Port', organization: 'Organisation', bucket: 'Bucket' },
};
