# Known vulnerabilities

On **Operation → Security**, StrataProx compares what is installed on your servers and in your containers with public
lists of known vulnerabilities. It is off until an administrator switches it on.

**You need:** a [connected server](read-servers.md), and internet access for StrataProx (about 25 to 60 MB a day, depending on your systems).

## What you see

- **Used in attacks:** vulnerabilities that are known to be used. Do these first.
- **To update:** a fixed version is there. The page has the command, or leads to the update round of the servers.
- **Restart:** the fixed version is installed, but the old one still runs, as with a kernel before a restart.
- **Updated, but the old version still runs:** services, containers and VMs that were started before the update. The page
  says what to restart.
- **The processors:** vulnerabilities of the processor itself, by what the kernel of each server says.
- **Without a fix:** the maker is still working on it. There is nothing to install yet.
- **What was not checked:** as important as the rest. Nothing is known about these; that does not make them safe.

## VMs

StrataProx looks into a VM only if you allow it, by the tag `strataprox-packages` on the VM in Proxmox VE. The page has
the command. The guest agent then hands out the name of the system, its kernel and the list of its packages. Nothing is
run in the VM, and without the tag nothing is read any more.

This works with Debian, Ubuntu and Alpine. RHEL, SLES and their relatives do not work that way: connect such a VM as
described below. There is no list for Windows.

## Other machines, NAS and devices

What stands beside the cluster counts too: the QDevice, a Raspberry Pi, a server of its own. It also works in a VM, and
then covers what the guest agent cannot: Docker in the VM, and systems such as RHEL, AlmaLinux, Fedora or SLES. Such
a VM counts once.

1. Under **Operation → Connections → Other machines, NAS and devices**, choose **“Add”** and enter its address.
2. Compare the fingerprint with the one on the console of the machine.
3. Enter an account and its password, then **“Connect and read”**. It has to be root or an account that may use `sudo`.

**Nobody may sign in with a password there?** Then unfold **“Or run a block on the machine yourself”** after step 2.

**“The SSH server there lets nobody sign in as root”?** StrataProx needs root to see what runs, but its key can start only
one script. Allow exactly that in `/etc/ssh/sshd_config`, then reload the SSH server:

```text
PermitRootLogin forced-commands-only
```

A Proxmox VE server or Proxmox Backup Server does not belong here: [connect it as a server](read-servers.md).

### A NAS

StrataProx compares the version of the system with the advisories of its maker, and with Synology and QNAP also those of
the apps. For that it gets a key that can show these versions and nothing else. No program is installed on the NAS.

| NAS         | How to connect it                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| Synology    | Switch on SSH. Take an account of the administrators, with the user home service on                          |
| QNAP        | Switch on SSH. Take an account of the administrators                                                         |
| TrueNAS     | Create an account just for this, put the line from StrataProx into its public SSH key, switch on SSH         |
| Any, no SSH | Choose **“NAS or firewall, no SSH”** and enter the version from the page of the NAS, again after each update |

SSH is a door of its own: with the firewall of the NAS, let only the address of StrataProx in. OpenMediaVault is Debian,
so connect it as a Linux machine. For Unraid there is no list.

Some advisories do not say which versions they are about. These are listed under **Advisories to read yourself**.

### Switches, firewalls, UPS cards and management controllers

StrataProx cannot look into these. You look after them, and StrataProx helps. It never says that such a device is up to
date, because it cannot know.

1. Choose **“Add”**, then **“Another device”**. The devices of your design are there already: choose **“Look after it”**.
2. Enter the maker, the model and the version, and how often you want to be reminded.
3. Follow the link to the security page of the maker, and compare your version.
4. Done? Choose **“I have looked”**. From that day on StrataProx counts anew.

- **What your servers know is filled in:** the BIOS of each server model, and with LLDP (`lldpd` on the servers) each
  switch at their ports. If the switch tells its version, StrataProx keeps it current.
- **When something of the maker is used in attacks,** it says so on the page and in the nightly email. That is about the
  maker and not about your version, so see for yourself whether yours is affected.
- **When the day has come,** the page says so, and the nightly email too. The reminder also works without the search for
  vulnerabilities, the warning does not.
- **A management controller** such as iDRAC, iLO or IPMI has a version of its own beside the BIOS. Look for both.

### OPNsense and pfSense

StrataProx compares the version with the advisories of the maker, and every package with the list of FreeBSD, the same
one the firewall uses for its own audit. With OPNsense it also checks the FreeBSD below. For that it gets a key that can
show these versions and nothing else. No program is installed on the firewall.

1. Choose **“Add”**, then **“OPNsense or pfSense”**. The page has the steps for each.
2. Switch on SSH on the firewall and create an account just for this.
3. Put the line from StrataProx into the field for the keys of this account. Both firewalls write that file anew from their
   own settings, so it does not work anywhere else.
4. Enter the address, compare the fingerprint, and choose **“The key is there, connect”**.

**You don't want SSH there?** Choose **“NAS or firewall, no SSH”** and enter the version, again after each update. The
advisories of the maker are then compared, but not the packages.

| Checked                                              | Not checked                                           |
| ---------------------------------------------------- | ----------------------------------------------------- |
| OPNsense and pfSense themselves, by their advisories | Plugins, which nobody has a list for                  |
| The packages, such as Unbound, OpenVPN or PHP        | Patches you applied by hand, as with `System_Patches` |
| The FreeBSD below OPNsense, and whether it restarted | The FreeBSD below pfSense, as no list gives versions  |

### IPFire

IPFire publishes no list of its vulnerabilities, and only a few are known elsewhere. StrataProx compares those, and tells
you, on the page and in the nightly email, when a newer Core Update is out.

1. Choose **“Add”**, then **“IPFire”**.
2. On the firewall, switch on SSH under **System → SSH Access**, with public keys and, for the setup, with passwords.
3. Enter the address with the port 222, compare the fingerprint, and enter the password of root. StrataProx leaves only a
   key that shows the version. After that you can switch the login with a password off again.

### UniFi

Ubiquiti reports for each device and application which versions have a vulnerability. StrataProx compares yours every night
and tells you when a newer version is out. This covers Cloud Gateways, Dream Machines, Dream Routers, Express, UXG, Cloud
Keys, NVRs, NAS, UniFi OS Server, and the applications Network, Protect, Access and Talk.

1. Choose **“Add”**, then **“UniFi”**.
2. Choose what it is and enter its version, as UniFi shows it under **Settings → Control Plane → Updates**.
3. Enter the new version after each update. StrataProx has no lasting way into UniFi OS, so it cannot see an update.

The applications have versions of their own: enter each as a device. This also works for UniFi Network in a container or
VM of yours. For switches and access points choose **“Another device”**.

## Docker and Podman

What runs in Docker or Podman, in a container of Proxmox VE, on a server or on another Linux machine, is listed with its
image. StrataProx looks at
the packages of the system in the image. What the program itself brings along, such as packages of npm, pip or Go, is not
checked. Docker inside a VM is checked if you connect the VM as another Linux machine.

## Deciding and following up

- **Accept:** some vulnerabilities do no harm where they are. Write down why, and when StrataProx should ask again.
  Until then the vulnerability no longer counts. One without a fix comes back as soon as there is a fix.
- **New:** what was found in the last seven days is marked. The numbers on top also show how it stood a month ago.
- **The nightly report,** by email or [another way](projects.md#messages-by-another-way), names what is used in attacks, what is likely to be, and the advisories of
  Proxmox. It is sent once for each new one, not every night.
- **A table to save** has every vulnerability with its machine, for a report or an audit.

## What it can and cannot tell

| Checked                                                                                                         | Not checked                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Packages of Debian 12, 13 and 14                                                                                | Programs installed by hand, and packages from other sources                        |
| Packages of Alpine, Ubuntu, Fedora, openSUSE, SLES from 15 on, and of RHEL, AlmaLinux and Rocky Linux from 8 on | Other systems, such as Arch, CentOS Stream or Debian before 12                     |
| DSM, QTS, QuTS hero and TrueNAS, and the apps of Synology and QNAP                                              | Unraid, containers on a NAS, apps of other makers                                  |
| Packages of Proxmox, by its security advisories                                                                 | Mistakes in the configuration, web applications, firmware (StrataProx reminds you) |
| OPNsense and pfSense with their packages, UniFi by version                                                      | Most of IPFire, and other firewalls                                                |

A list can only hold what somebody has reported. No finding does not mean that nothing is wrong.

## Is that safe?

- **Nothing about your network goes out.** StrataProx downloads the lists whole and compares them itself. It never asks
  about a single package.
- **It only looks.** It installs nothing and tries nothing out against your servers.
- **On another Linux machine** it leaves a small script and a key that can start only this script. The script hands out
  the name of the system, the kernel, the list of packages, the hardware addresses of the network cards, which services
  still run old files, and the name, image and packages of each container. The password is used for one connection and
  kept nowhere. **Remove** takes both away again.

<details>
<summary>Technical details</summary>

- **Where the answers come from:** the [security tracker of Debian](https://security-tracker.debian.org/) for its
  packages, and the [advisories of Proxmox](https://forum.proxmox.com/forums/security-advisories.26/) for those Proxmox
  builds. Neither is used for the packages of the other: both fix vulnerabilities without raising the version number
  the rest of the world goes by, so a general list would be wrong. The same goes for Alpine (secdb), Ubuntu (its
  security notices), AlmaLinux, Rocky Linux and Fedora (the notices in their repositories, which `dnf` uses), RHEL
  ([Red Hat’s interface for its notices](https://docs.redhat.com/en/documentation/red_hat_security_data_api/)), SLES and
  openSUSE (the [OVAL of SUSE](https://www.suse.com/support/security/oval/)): each by its own maker. These name only what
  has a fix, not what still waits for one.
- **RHEL** is looked after in several minor versions side by side. What Red Hat makes only for those who stay on an older
  one, such as 9.6, raises no alarm on a newer one, and counts as a repair where it is installed.
- **How urgent it is:** the list of the American agency CISA of what is used in attacks, and
  [EPSS](https://www.first.org/epss/), an estimate of how likely an attack is in the next 30 days.
- **Minor vulnerabilities,** which Debian fixes with its next bigger update only, are counted but not listed.
- **When:** after every read. The lists are fetched once a day; when one cannot be had, the one before stays, and the
  page says so.
- **A slow or missing list** holds up only the machines that need it. The email says so when one could not be fetched
  for more than three days.
- **The kernel** counts as it runs, not as it is installed. One that nobody has a list for, such as that of a Raspberry Pi,
  from backports or built by hand, is named as not checked.
- **Another Linux machine** gets `/usr/local/lib/strataprox/machine.sh` and a line in root's `authorized_keys`. By hand it
  goes away with `sh /root/strataprox-machine.sh --remove`. Docker and Podman are asked with `ps`, `inspect` and `cp`;
  nothing is run in a container. Those of Kubernetes, or of Podman without root, are only counted.
- **On a NAS** the key is a line in `~/.ssh/authorized_keys` of the account, which ends with `strataprox-nas`. It is bound
  to one command that shows the version files. Delete the line, and the key is gone.
- **Advisories of the NAS makers:** the [list of TrueNAS](https://security.truenas.com/), which has every version by
  itself; the [advisories of Synology](https://www.synology.com/en-global/security/advisory) since 2021, each with a
  table of what is repaired; and the [list of QNAP](https://www.qnap.com/en/security-advisories). The list of a maker
  is fetched once such a NAS is connected, and always as a whole: the maker can tell at most that somebody has one,
  not which version. A line of versions that its maker has not named for a year and a half is shown as such.
- **OPNsense and pfSense:** the [list of FreeBSD](https://vuxml.freebsd.org/freebsd/) for packages and for FreeBSD itself,
  the [advisories of OPNsense](https://github.com/opnsense/core/security/advisories), and those of
  [Netgate](https://docs.netgate.com/advisories/index.html). Whether a repaired package can be had yet is seen from what
  OPNsense offers for your line of versions; for its business edition and for pfSense it is not known, so there a newer
  version of the firewall counts. Compared with the rules of `pkg audit` on seven releases of OPNsense: the same result.
- **IPFire and UniFi:** the [vulnerability database of the European Union](https://euvd.enisa.europa.eu/), where Ubiquiti
  itself reports the affected versions, on the day of its bulletin. For UniFi, what is older than 2022 is not complete
  there. The newest versions come from the download page of IPFire and from Ubiquiti's list of all its firmware. The makers
  can tell at most that somebody has something of theirs.
- **On a firewall** the line binds the key to one command that shows the version files and `pkg query`. Delete the account,
  and the key is gone.
- **Warnings for devices** go by the maker in the list of CISA, without its products that are no devices. An entry counts
  as new until you choose “I have looked”, also one that reached the list some days late.
- **Limits,** so that no container can disturb the read: 20,000 packages for each machine and 300 containers of Docker
  on each server. What goes beyond is named as not checked.
- **Files:** `security/` in the data folder. Switching it off deletes them.
- **Compared with** the tools of the makers on about twenty systems: `debsecan` for Debian, `oscap` with the
  rules of the makers for Ubuntu, RHEL 9, SLES and openSUSE, `dnf` for AlmaLinux, Rocky Linux and Fedora, and Trivy for
  Alpine. Nothing was missing.
- **Not readable from outside:** the packages of RHEL 8 and its relatives in containers, and those of all systems with
  `rpm` in images on a machine beside the cluster. They are named as not checked.

</details>
