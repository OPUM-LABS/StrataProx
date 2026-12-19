/** Texts produced by src/engine/answerFile.ts (comments in the answer file). */
export const install = {
  header: (host: string) => `# Proxmox VE automated installation for ${host}, made by StrataProx.`,
  prepare: (file: string) =>
    `# Fill in the two marked places, then: proxmox-auto-install-assistant validate-answer ${file}`,
  password:
    '# TODO: set the root password. Create a hash with: mkpasswd --method=sha-512, then remove the # below.',
  portKnown: '# The port that carries the management network in the plan:',
  portUnknown:
    '# Pick the management port, e.g. by its MAC address (see: proxmox-auto-install-assistant device-info -t network):',
  vlan93: '# Management VLAN: needs a Proxmox VE 9.3 ISO or newer.',
  vlanPve8: (id: number) =>
    `# The management network uses VLAN ${id}: during the installation, the switch port must carry it untagged.`,
  disksMirror:
    '# TODO: choose the two boot disks (names or a filter, not both). Everything on them is erased.',
  diskSingle:
    '# TODO: choose the boot disk (name or a filter, not both). Everything on it is erased.',
  diskRaid:
    '# TODO: choose the RAID volume of the controller (name or a filter, not both). Everything on it is erased.',
  wsl: '# Windows only, in PowerShell as administrator:',
  debianCheck: (version: number) => `# In Debian, as root (sudo -i). It must be Debian ${version}:`,
  addRepo: '# Add the Proxmox repository (skip this on a Proxmox VE server):',
  installTool: '# Install the tool, the ISO writer it needs, and mkpasswd:',
  hash: '# Creates the hash of the root password for the answer files:',
  build: '# In the folder with the ISO and the completed answer files (use the real ISO name):',
  diskFilter: '# Or by property (see: proxmox-auto-install-assistant device-info -t disk):',
};
