# Install Proxmox VE by itself

For machines that are still empty. StrataProx builds one ISO for all of them; each machine you assign
installs itself with its final name and address.

**You need**

- [A started deployment](new-servers.md#steps). This comes right after its step 1.
- StrataProx on 64-bit Intel/AMD, as Proxmox's tool exists only for that.
- Free space: about 1.6 GB per Proxmox VE ISO, and as much again for each project's built one.
- A DHCP server in the network the machines start in, or [StrataProx's own](dhcp.md).
- A way from there to StrataProx. It may lead [through a router](customer-staging.md).

## Steps

1. **Set the root password** of the installed servers.
2. **Build the ISO:** choose a Proxmox VE ISO, 9.2 or newer. StrataProx downloads it from Proxmox and
   checks it. No internet? Upload the Proxmox VE ISO instead. It is kept for every project: if one is
   “Ready, nothing to download”, build right away.
3. **Download the built ISO** (it is for this project only, and has its [number](projects.md#numbers) in the name) and write it to a USB stick, or attach it over the remote
   maintenance of the servers (iDRAC, iLO, IPMI).
4. **Set its boot order: the disk first, then the ISO.** An empty disk is skipped, so the machine starts from
   the ISO now, and from its disk once it is installed. With an older system on the disk, put the ISO first
   and remove it after the installation.
5. **Start it.** It only appears in the list, with its serial number and ports. Until you assign it, it
   restarts now and then and asks again. Nothing is installed or erased.
6. **Assign it to a planned server,** with its management port and boot disks. Now it installs, at the
   latest after its next restart. You do not have to go back to it.

Were the servers [read for the design](read-empty-servers.md)? Then the ISO is here already, and the stick
you have works. StrataProx knows each machine again and fills in step 6; look at it before you assign.

It then connects by itself, a few minutes after its first start, while StrataProx is open. Go on with
[step 4 of the deployment](new-servers.md#steps).

> [!CAUTION]
> Keep the built ISO to yourself. Whoever has it can read the token in it.

## Questions

| What if …                                                        | Answer                                                                                                                                                                             |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| … I assign it hours later?                                       | A machine asks by itself for 2 hours, then it stands at “Installation aborted”. Assign it, then type `exit` there.                                                                 |
| … an assignment runs out?                                        | It is kept for 2 hours. Nothing is broken: take the machine back and assign it again. Once it got its answer, the time no longer matters.                                          |
| … its console says “Installation done”, but it does not connect? | Proxmox's installer writes that at every restart, also while the machine only waits. If an older system was on its disk, it started from there. Its card says how to go on.        |
| … a machine is silent after its restart?                         | It probably started from its disk. Put the ISO first in its boot order and restart it.                                                                                             |
| … it starts from the ISO again?                                  | StrataProx says so. Remove the ISO, or put the disk first in the boot order. The machine restarts by itself and then starts from its disk.                                         |
| … I want to install a server once more?                          | “Install again” on its machine, put the ISO first in its boot order, then go on from step 5. When it reports its new fingerprint, StrataProx forgets what was done on it before.   |
| … the machines boot from a port with a tagged VLAN?              | Give that VLAN when building. It needs a Proxmox VE ISO 9.3 or newer, and so does a management network with a VLAN.                                                                |
| … I do not know the names of the boot disks?                     | The page shows the disks of the machine with size, model and serial number. An ISO built before this came does not tell them: then use a pattern for their serial number or model. |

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
- **Boot disks** are found again by their serial numbers, as names such as `sda` can change with every start. If
  one is not there any more, the machine gets no answer and nothing is erased.
- **Without a login** answer only `/install/read`, `/install/answer`, `/install/done` and
  `/install/first-boot/…`, because the installer cannot sign in. Each needs its token, and at most 30 requests a minute from one address
  are taken.
- **At the end** the machine reports its SSH host key, which StrataProx pins for that server. At its first
  start from the disk it runs the block that lets StrataProx in. Both are taken up to a day after the
  answer, each with a token of its own server.
- **Connections to the internet:** only for the ISO and Proxmox's list, and only when you click.
- **Proxmox's tool:** the Docker image has it. `install.sh --deploy` installs it from Proxmox's
  repository, with a low priority, so it replaces no Debian package.

</details>
