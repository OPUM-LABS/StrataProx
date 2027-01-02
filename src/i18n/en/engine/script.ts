// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Texts of the per-server setup script (src/engine/setupScript.ts). Runtime messages are
 * printf formats: `%s` is replaced by a value, so a literal percent sign must be `%%`.
 */
export const script = {
  title: (host: string, fqdn: string) => `StrataProx setup script for ${host} (${fqdn})`,
  forWhom: (customer: string) => `For: ${customer}`,
  project: (name: string, pve: number) => `Project: ${name} · Proxmox VE ${pve}`,
  intro: [
    'Without options this script only shows what would change; nothing is written.',
    'With --apply it writes the files (the old ones are kept as *.strataprox-<time>.bak)',
    'and asks before installing updates, reloading the network and rebooting.',
    'Run it again after a reboot: it continues with what is left.',
  ],
  usage: 'Usage',
  options: {
    apply: 'write the files and run the commands',
    upgrade: 'install all updates without asking',
    yes: 'do not ask (for automation)',
    force: 'skip the host checks (hostname, Proxmox VE version)',
  },
  sections: {
    checks: 'Checks',
    dns: 'DNS server',
    time: 'Time server',
    repos: 'Package repositories',
    hosts: 'Host names (/etc/hosts)',
    tools: 'Helper programs',
    iommu: 'PCIe passthrough (vfio)',
    nics: 'Network cards',
    network: 'Network configuration',
    frr: 'Full mesh routing (FRR)',
    upgrade: 'Updates',
    done: 'Result',
  },
  /** Answers that count as yes, as a regular expression character class. */
  yes: 'yY',
  ask: '[y/N]',
  askKey: 'Subscription key of this server (empty = later):',
  msg: {
    subscriptionActive: '= The subscription is active.',
    updateFailed:
      '! The package lists could not be updated. Check the network and the repositories.',
    upToDate: '= No updates to install.',
    askUpgrade: 'Install %s updates now?',
    toolThere: '= %s is installed',
    toolFailed: '! %s could not be installed. Nothing depends on it; try it again later.',
    noController: '= No management controller here, so nothing asks for one',
    noIommu:
      '! No IOMMU groups: switch on VT-d or AMD-Vi in the BIOS (older Intel systems also need intel_iommu=on).',
    nicsFound: '= All %s planned network cards exist.',
    nicSpeed:
      '! %s supports %s Mb/s, planned are %s. The names do not match the plan: correct them in the Networking step.',
    nicsMissing: '! Not on this server: %s. These cards are:',
    nicMap:
      '%s The cards of this new server get the names of the plan, from the slowest to the fastest:',
    nicMapOrder:
      '%s The cards of this new server get the names of the plan, in their present order, as virtual cards state no speed. The MAC addresses show which is which:',
    askPin:
      'Give the network cards the names of the plan (%s)? They count after the restart, and the planned network needs them.',
    namesLater: 'i The network cards keep their names for now.',
    nicsDiffer:
      '! Number, speed or names of the cards differ from the plan. Enter the real names in the Networking step (or read the server there), then download this script again.',
    networkAfterReboot:
      'The network configuration follows after the reboot, once the cards have their names.',
    mgmtMoves:
      '! Management runs on %s now, but the plan has it on %s. If that cable does not lead to the management network, nobody reaches this server any more.',
    askMgmt: 'Are the cables connected as planned?',
    mgmtSkipped:
      '! Network configuration not written. Connect the cables as planned and run this script again, or change the ports in the Networking step and download it again.',
    networkSkipped:
      '! Network configuration not written: it would name cards that do not exist and cut this server off.',
    reboot: 'A reboot is needed.',
    runAgain: 'Run this script again afterwards: it continues with the network.',
    askReboot: 'Restart %s now? The new kernel or the new names of its cards only work after it.',
    unknownOption: 'Unknown option: %s',
    needRoot: 'Run as root: --apply writes to /etc.',
    notPve: 'This is not a Proxmox VE host (pveversion not found). --force skips this check.',
    wrongHost: 'This script is for %s, but this host is %s. --force skips this check.',
    wrongVersion: 'Expected Proxmox VE %s, found: %s. --force skips this check.',
    modeDry: 'Dry run: nothing is written. Run again with --apply to make the changes.',
    modeDryApp: 'Dry run: nothing was written.',
    modeApply: 'Applying the changes.',
    unchanged: '= %s: unchanged',
    wouldChange: '~ %s: would change',
    written: '+ %s: written',
    backup: '  backup: %s',
    wouldRun: '> would run: %s',
    running: '> %s',
    subscription:
      'No subscription key yet: the enterprise repository gives no updates without one. Later: run this script again, or pvesubscription set <KEY>.',
    hostDiffers: '! %s is in /etc/hosts with another address. Check it by hand.',
    sshWarning:
      'i You are connected over SSH. Reloading the network can cut this session; the console or BMC is safer.',
    networkRemarks: 'i The network tool has remarks. They do not keep it from loading the file:',
    networkMistake:
      '! The new /etc/network/interfaces has a mistake (see above). Nothing was loaded, and the old file is back.',
    noTimer:
      '! The way back could not be prepared (systemd-run), so the network was not touched. Run this script again.',
    wayBack:
      'i If the server does not come back, the old network returns by itself after %s minutes.',
    reloadErrors: '! ifreload reported problems (see above). Checking whether the network works.',
    networkWorks: '= The network works: the gateway %s answers.',
    noGateway: '! The gateway %s does not answer.',
    askKeep: 'Keep the new network all the same? Without an answer the old one comes back.',
    networkBack:
      '! The old network is back. Check the cables, the ports of the switch and the VLANs, then run this script again.',
    upgradeGuests:
      'i Guests run on this server, so --yes alone installs no updates. With them: --upgrade.',
    askReload:
      'Apply the new network configuration now? If the server does not come back, the old one returns by itself after a few minutes.',
    reloadLater: 'Not applied. Later: run this script again, it asks once more.',
    upgradeHint: 'Updates not installed. Later: run this script again.',
    changed: 'Changed: %s',
    nothingChanged: 'Nothing needed to change.',
    dnsRight: '= The DNS server %s is set',
    dnsManaged:
      '! The DNS server is not %s. Another program writes /etc/resolv.conf on this server: set it there.',
    timeRight: '= chrony asks these time servers already',
    timeLater: 'i chrony did not take it over now; it does at the next start.',
    settled: 'The settings are as planned.',
    stillOpen: 'i Still open: %s. To make up for it, run this script again.',
    open: { updates: 'the updates', network: 'the new network', restart: 'the restart' },
    networkNeedsNames:
      'i Network configuration not written: it needs the names of the cards above.',
    tick: 'Tick the matching steps in the StrataProx plan.',
  },
};
