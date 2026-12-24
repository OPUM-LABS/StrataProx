# Known vulnerabilities

On **Operation → Security**, StrataProx compares what is installed on your servers and in your containers with public
lists of known vulnerabilities. It is off until an administrator switches it on.

**You need:** a [connected server](read-servers.md), and internet access for StrataProx (about 25 to 40 MB a day).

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

This works with Debian, Ubuntu and Alpine. AlmaLinux and Rocky Linux do not let their agent hand out files, and there is
no list for Windows.

## Docker and Podman

What runs in Docker or Podman, in a container of Proxmox VE or on a server, is listed with its image. StrataProx looks at
the packages of the system in the image. What the program itself brings along, such as packages of npm, pip or Go, is not
checked. Neither is Docker inside a VM.

## Deciding and following up

- **Accept:** some vulnerabilities do no harm where they are. Write down why, and when StrataProx should ask again.
  Until then the vulnerability no longer counts. One without a fix comes back as soon as there is a fix.
- **New:** what was found in the last seven days is marked. The numbers on top also show how it stood a month ago.
- **The email after the nightly read** names what is used in attacks, what is likely to be, and the advisories of
  Proxmox. It is sent once for each new one, not every night.
- **A table to save** has every vulnerability with its machine, for a report or an audit.

## What it can and cannot tell

| Checked                                                                         | Not checked                                                 |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Packages of Debian 12, 13 and 14 on servers and in containers                   | Programs installed by hand, and packages from other sources |
| Packages of Alpine, Ubuntu, AlmaLinux and Rocky Linux (from 9 on) in containers | Other systems, such as Fedora, openSUSE or Arch             |
| Packages of Proxmox, by its security advisories                                 | Mistakes in the configuration, web applications, firmware   |

A list can only hold what somebody has reported. No finding does not mean that nothing is wrong.

## Is that safe?

- **Nothing about your network goes out.** StrataProx downloads the lists whole and compares them itself. It never asks
  about a single package.
- **It only looks.** It installs nothing and tries nothing out against your servers.

<details>
<summary>Technical details</summary>

- **Where the answers come from:** the [security tracker of Debian](https://security-tracker.debian.org/) for its
  packages, and the [advisories of Proxmox](https://forum.proxmox.com/forums/security-advisories.26/) for those Proxmox
  builds. Neither is used for the packages of the other: both fix vulnerabilities without raising the version number
  the rest of the world goes by, so a general list would be wrong. The same goes for Alpine (secdb), Ubuntu (its
  security notices), AlmaLinux and Rocky Linux (the notices in their repositories, which `dnf` uses): each by its own
  maker. These four name only what has a fix, not what still waits for one.
- **How urgent it is:** the list of the American agency CISA of what is used in attacks, and
  [EPSS](https://www.first.org/epss/), an estimate of how likely an attack is in the next 30 days.
- **Minor vulnerabilities,** which Debian fixes with its next bigger update only, are counted but not listed.
- **When:** after every read. The lists are fetched once a day; when one cannot be had, the one before stays, and the
  page says so.
- **A slow or missing list** holds up only the machines that need it. The email says so when one could not be fetched
  for more than three days.
- **Limits,** so that no container can disturb the read: 20,000 packages for each machine and 300 containers of Docker
  on each server. What goes beyond is named as not checked.
- **Files:** `security/` in the data folder. Switching it off deletes them.
- **Compared with** the tools of the makers on ten systems: `debsecan` for Debian, `oscap` for Ubuntu, `dnf` for
  AlmaLinux and Rocky Linux, and Trivy for Alpine. Nothing was missing.

</details>
