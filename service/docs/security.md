# Known vulnerabilities

On **Operation → Security**, StrataProx compares what is installed on your servers and in your containers with public
lists of known vulnerabilities. It is off until an administrator switches it on.

**You need:** a [connected server](read-servers.md), and internet access for StrataProx (about 25 MB a day).

## What you see

- **Used in attacks:** vulnerabilities that are known to be used. Do these first.
- **To update:** a fixed version is there. The page has the command, or leads to the update round of the servers.
- **Restart:** the fixed version is installed, but the old one still runs, as with a kernel before a restart.
- **Updated, but the old version still runs:** services, containers and VMs that were started before the update. The page
  says what to restart.
- **The processors:** vulnerabilities of the processor itself, by what the kernel of each server says.
- **Without a fix:** the maker is still working on it. There is nothing to install yet.
- **What was not checked:** as important as the rest. Nothing is known about these; that does not make them safe.

## What it can and cannot tell

| Checked                                                       | Not checked                                                 |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| Packages of Debian 12, 13 and 14 on servers and in containers | Programs installed by hand, and packages from other sources |
| Packages of Proxmox, by its security advisories               | Mistakes in the configuration, web applications, firmware   |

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
  the rest of the world goes by, so a general list would be wrong.
- **How urgent it is:** the list of the American agency CISA of what is used in attacks, and
  [EPSS](https://www.first.org/epss/), an estimate of how likely an attack is in the next 30 days.
- **Minor vulnerabilities,** which Debian fixes with its next bigger update only, are counted but not listed.
- **When:** after every read. The lists are fetched once a day; when one cannot be had, the one before stays, and the
  page says so.
- **Files:** `security/` in the data folder. Switching it off deletes them.
- **Compared with** `debsecan`, the tool of Debian, on three systems: nothing was missing.

</details>
