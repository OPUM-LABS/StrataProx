/**
 * Texts of the per-server setup script (src/engine/setupScript.ts). Runtime messages are
 * printf formats: `%s` is replaced by a value, so a literal percent sign must be `%%`.
 */
export const script = {
  title: (host: string, fqdn: string) => `StrataProx setup script for ${host} (${fqdn})`,
  project: (name: string, pve: number) => `Project: ${name} · Proxmox VE ${pve}`,
  intro: [
    'Without options this script only shows what would change; nothing is written.',
    'With --apply it writes the files (the old ones are kept as *.strataprox-<time>.bak)',
    'and asks before reloading the network.',
  ],
  usage: 'Usage',
  options: {
    apply: 'write the files and run the commands',
    upgrade: 'then install all updates (apt full-upgrade)',
    yes: 'do not ask (for automation)',
    force: 'skip the host checks (hostname, Proxmox VE version)',
  },
  sections: {
    checks: 'Checks',
    repos: 'Package repositories',
    hosts: 'Host names (/etc/hosts)',
    network: 'Network configuration',
    frr: 'Full mesh routing (FRR)',
    upgrade: 'Updates',
    done: 'Result',
  },
  /** Answers that count as yes, as a regular expression character class. */
  yes: 'yY',
  ask: '[y/N]',
  msg: {
    unknownOption: 'Unknown option: %s',
    needRoot: 'Run as root: --apply writes to /etc.',
    notPve: 'This is not a Proxmox VE host (pveversion not found). --force skips this check.',
    wrongHost: 'This script is for %s, but this host is %s. --force skips this check.',
    wrongVersion: 'Expected Proxmox VE %s, found: %s. --force skips this check.',
    modeDry: 'Dry run: nothing is written. Run again with --apply to make the changes.',
    modeApply: 'Applying the changes.',
    unchanged: '= %s: unchanged',
    wouldChange: '~ %s: would change',
    written: '+ %s: written',
    backup: '  backup: %s',
    wouldRun: '> would run: %s',
    running: '> %s',
    subscription:
      'Enterprise repository: enter the subscription key first (pvesubscription set <KEY>). The repositories stay as they are.',
    hostDiffers: '! %s is in /etc/hosts with another address. Check it by hand.',
    sshWarning:
      '! You are connected over SSH. Reloading the network can cut this session; the console or BMC is safer.',
    askReload: 'Apply the new network configuration now (ifreload -a)?',
    reloadLater: 'Not applied. Later, from the console: ifreload -a',
    upgradeHint: 'Next: apt update && apt full-upgrade, then reboot (or run again with --upgrade).',
    changed: 'Changed: %s',
    nothingChanged: 'Nothing needed to change.',
    tick: 'Tick the matching steps in the StrataProx plan.',
  },
};
