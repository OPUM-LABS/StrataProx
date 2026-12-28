# Read servers without Proxmox VE

The servers are there, but empty, and you want to plan with what is really in them. Start each one once
from a USB stick: StrataProx takes its processors, memory, ports and disks into the design. Nothing on the
servers is changed, and the same stick installs Proxmox VE later.

**You need**

- StrataProx in deploy mode: [Docker](../DOCKER.md#change-a-setting) or
  [Debian container](../DEBIAN.md#allow-it-to-set-up-new-servers), on 64-bit Intel/AMD.
- Free space: about 3.2 GB, for the Proxmox VE ISO and the one built from it.
- A DHCP server in the network of the servers, or [StrataProx's own](dhcp.md).
- A USB stick, or the remote maintenance of the servers (iDRAC, iLO, IPMI).

No deployment and no passphrase are needed.

## Steps

In the design, under **Servers**, choose “There, without Proxmox VE” and then **“Read the servers”**.

1. **Addresses for the servers:** say who gives them out, StrataProx or a DHCP server that is there.
2. **The ISO:** if a Proxmox VE ISO is “Ready, nothing to download”, build right away. Otherwise download
   one first, 9.2 or newer.
3. **Start the servers,** one after the other, with one network cable in. After a few minutes a server
   appears in the list of the servers, in the row of the one it becomes, and switches itself off.
4. **Say which one is which.** They are filled in by the order they reported; the serial number stands
   beside each. In the same row you can give the server its name.
5. **Take them into the design.** “Undo” brings back what was there.
6. **Say where they will run.** If the design plans them in another network than the one they reported from,
   StrataProx asks. “Yes, plan them there” changes the addresses of the servers, the gateway and the DNS server.

The address beside “later” is the one a server gets when Proxmox VE is installed. The one it reported from
was only for reading.

Later, in the [deployment](new-servers.md), the same stick
[installs them](install-proxmox-ve.md). StrataProx knows each one again and fills in its name, its
management port and its boot disks.

> [!CAUTION]
> The ISO is for this project only. Its file name and the screen of the server show the [numbers](projects.md#numbers)
> of the customer and the project.
>
> Keep the ISO to yourself. Whoever has it can read the token in it.

## RAID controllers

ZFS and Ceph need each disk itself. If a RAID controller hands over bundles, StrataProx says “RAID instead
of HBA mode”. Switch the controller to HBA mode in the setup of the server (also called IT mode, JBOD or
non-RAID), then start the server from the stick again. **That erases the disks behind it.**

“RAID controller without disks” means that it shows none: either none are plugged in there, or nobody
has set it up yet.

StrataProx tells this from the driver and from what the disks call themselves. No warning is no proof:
look at the controller yourself if you are not sure.

## Questions

| What if …                                   | Answer                                                                                                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| … a server does not appear?                 | Look at its screen: what stands under “StrataProx” there says why. Most often the cable is in another network, or nothing gives it an address.                              |
| … it shows the installer?                   | It could not be read. Nothing is installed or erased without a deployment. Switch it off and enter it by hand.                                                              |
| … I changed something in a server?          | Start it from the stick again. It is recognized by its network cards.                                                                                                       |
| … there are more servers than planned?      | StrataProx plans the others too when you take them over.                                                                                                                    |
| … the certificate of StrataProx is renewed? | The ISO only talks to the StrataProx it was built by. Build a new one.                                                                                                      |
| … I am done?                                | Nothing to do. StrataProx's DHCP server stops by itself when no new server was read for 4 hours. “Stop reading” also deletes the ISO and forgets what the servers reported. |

<details>
<summary>Technical details</summary>

- **The ISO** is the one Proxmox's tool builds for the automated installation. StrataProx adds one small file
  and two words in its start menu. Proxmox's own files stay as they are, so Secure Boot keeps working.
- **On the server** the installer's system starts in memory and runs the script that
  [reads servers](read-servers.md) with Proxmox VE as well. It writes to no disk.
- **Sent** is what the script finds, over HTTPS and only if the certificate is the one the ISO was built for.
  StrataProx keeps the hardware alone: maker, model, serial number, processors, memory, network cards and
  disks.
- **Without a login** answers `/install/read`; it needs the token of the ISO.
- **A version of Proxmox VE that starts in another way** is not changed: that ISO only installs, and
  the page says so.

</details>
