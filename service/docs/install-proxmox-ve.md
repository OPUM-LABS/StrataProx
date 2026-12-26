# Install Proxmox VE by itself

For machines that are still empty. StrataProx builds one ISO for all of them; each machine you assign
installs itself with its final name and address.

**You need**

- [A started deployment](new-servers.md#steps). This comes right after its step 1.
- StrataProx on 64-bit Intel/AMD, as Proxmox's tool exists only for that.
- Free space: about 1.6 GB per Proxmox VE ISO, and as much again for each project's built one.
- A DHCP server in the network the machines start in, or [StrataProx's own](dhcp.md).

## Steps

1. **Set the root password** of the installed servers.
2. **Build the ISO:** choose a Proxmox VE ISO, 9.2 or newer. StrataProx downloads it from Proxmox and
   checks it. No internet? Upload the Proxmox VE ISO instead.
3. **Download the built ISO** and write it to a USB stick, or attach it over the remote
   maintenance of the servers (iDRAC, iLO, IPMI).
4. **Boot a machine from it.** It only appears in the list, with its serial number and ports. Nothing is
   installed yet.
5. **Assign it to a planned server,** with its management port and boot disks. Then restart it from the
   ISO within 2 hours. Now it installs.
6. **Remove the ISO** when it restarts. StrataProx notices its first start by itself while the page is
   open.

Then go on with [step 3 of the deployment](new-servers.md#steps): connect it.

> [!CAUTION]
> Keep the built ISO to yourself. Whoever has it can read the token in it.

## Questions

| What if …                                           | Answer                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| … the 2 hours run out?                              | Nothing is broken: take the machine back and assign it again. Once it got its answer, they no longer matter.                                |
| … it starts from the ISO again?                     | Its console says so. Remove the ISO and type `exit` there.                                                                                  |
| … I want to install a server once more?             | “Install again” on its machine, then go on from step 5. When it reports its new fingerprint, StrataProx forgets what was done on it before. |
| … the machines boot from a port with a tagged VLAN? | Give that VLAN when building. It needs a Proxmox VE ISO 9.3 or newer, and so does a management network with a VLAN.                         |
| … I do not know the names of the boot disks?        | Use a pattern for their serial number or model instead of names such as `sda sdb`.                                                          |

## Where the ISOs are kept

Proxmox VE ISOs stay for every project until you remove them on the page. The built ISO goes when the
deployment ends. To keep them on a disk of your own:

| Installed        | How                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker           | `STRATAPROX_ISOS=/srv/proxmox-isos` in `.env`, a folder writable by user 1000                                                                      |
| Debian container | A mount point at `/var/lib/strataprox/isos`, writable by the user `strataprox`. Or another folder: `STRATAPROX_ISOS=` in `/etc/default/strataprox` |

An ISO copied into that folder by hand shows up too, and is checked against Proxmox's list once.

## Technical details

<details>
<summary>The ISO, the tokens and the addresses without a login</summary>

- **Root password:** StrataProx keeps only its hash (SHA-512 crypt).
- **The ISO** is checked against Proxmox's SHA-256 list and built with Proxmox's tool. In it are
  StrataProx's address, the fingerprint of its certificate and a token. The network settings of each server
  are not in the ISO but in its answer.
- **The token** only lets a machine be listed, and an assigned one get its answer, once.
- **Without a login** answer only `/install/answer`, `/install/done` and `/install/first-boot/…`, because
  the installer cannot sign in. Each needs its token, and at most 30 requests a minute from one address
  are taken.
- **At the end** the machine reports its SSH host key, which StrataProx pins for that server. At its first
  start from the disk it runs the block that lets StrataProx in. Both are taken up to a day after the
  answer, each with a token of its own server.
- **Connections to the internet:** only for the ISO and Proxmox's list, and only when you click.
- **Proxmox's tool:** the Docker image has it. `install.sh --deploy` installs it from Proxmox's
  repository, with a low priority, so it replaces no Debian package.

</details>
