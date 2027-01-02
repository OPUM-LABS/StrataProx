// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts produced by src/engine/answerFile.ts (comments in the answer file). */
export const install = {
  header: (host: string) => `# Proxmox VE automated installation for ${host}, made by StrataProx.`,
  prepare: (file: string) =>
    `# Fill in the marked places, then: proxmox-auto-install-assistant validate-answer ${file}`,
  password:
    '# TODO: set the root password. Create a hash with: mkpasswd --method=sha-512, then remove the # below.',
  portKnown: '# The port that carries the management network in the plan:',
  portUnknown:
    '# Pick the management port, e.g. by its MAC address (see: proxmox-auto-install-assistant device-info -t network):',
  vlan93: '# Management VLAN: needs a Proxmox VE 9.3 ISO or newer.',
  vlanPve8: (id: number) =>
    `# The management network uses VLAN ${id}: during the installation, the switch port must carry it untagged.`,
  disksMirror:
    '# TODO: choose the two boot disks (names or a filter, not both). Everything on them is erased: never old disks with guests on them.',
  diskSingle:
    '# TODO: choose the boot disk (name or a filter, not both). Everything on it is erased: never an old disk with guests on it.',
  diskRaid:
    '# TODO: choose the RAID volume of the controller (name or a filter, not both). Everything on it is erased.',
  wsl: '# Windows only, in PowerShell as administrator:',
  debianCheck: (version: number) => `# In Debian, as root (sudo -i). It must be Debian ${version}:`,
  addRepo: '# Add the Proxmox repository (skip this on a Proxmox VE server):',
  installTool: '# Install the tool, the ISO writer it needs, and mkpasswd:',
  hash: '# Creates the hash of the root password for the answer files:',
  build: '# In the folder with the ISO and the completed answer files (use the real ISO name):',
  diskFilter: '# Or by property (see: proxmox-auto-install-assistant device-info -t disk):',
  /** The installer's screens, for one server (installSheet.ts). */
  sheet: {
    title: (host: string) => `At ${host}: what to enter in the installer`,
    port: (name: string, place: string, speed: string, of: number) =>
      of === 1 ? `${name}: the ${speed} port` : `${name}: the ${place} ${speed} port (of ${of})`,
    boot: {
      'zfs-mirror': (size: string) =>
        `Options → ZFS (RAID1), then the 2 boot disks${size && ` of ${size}`} and no other.`,
      'hw-raid': (size: string) => `The volume of the RAID controller${size && `, ${size}`}.`,
      single: (size: string) => `The boot disk${size && `, ${size}`}.`,
    },
    leave: (disks: string) => `Leave the data disks alone: ${disks}.`,
    start: 'Start',
    startText: 'Boot from the stick (often F11 or F12), then “Install Proxmox VE (Graphical)”.',
    disk: 'Target Harddisk',
    country: 'Country, time zone, keyboard',
    password: 'Password, email',
    passwordText: 'Your root password and an address that somebody reads.',
    interface: 'Management Interface',
    anyPort: 'the port with the cable to the management network',
    vlan: 'VLAN',
    vlanText: (id: number) =>
      `The management network is VLAN ${id}: set it here, or have the switch port carry it untagged for now.`,
    vlanEmpty: (id: number) =>
      `Leave it empty: the switch port puts the management network into VLAN ${id}.`,
    hostname: 'Hostname (FQDN)',
    address: 'IP Address (CIDR)',
    gateway: 'Gateway',
    dns: 'DNS Server',
    end: 'Finished when',
    endText: (ip: string) =>
      `it has restarted without the stick and https://${ip}:8006 opens (with a warning about the certificate, which is normal now).`,
  },
};
