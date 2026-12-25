# Create VMs and containers

VMs that already run on VMware or Hyper-V: [Move VMs here](move-vms.md).

**“Plan a VM”** and **“Plan a container”** add a guest to the project only. From there, StrataProx can create it on
a running server, also in a cluster it did not set up but imported. It never removes a guest that is there, and changes
none: for those the page shows the commands, and you run them. The only exception is the [order in which they
start](services.md#let-proxmox-ve-start-them-in-this-order), when you press the button for it.

**You need:** StrataProx in deploy mode ([Docker](../DOCKER.md#change-a-setting),
[Debian container](../DEBIAN.md#allow-it-to-set-up-new-servers)) and the root password of the server. If
the server takes only keys over SSH, use the commands on the page instead.

## Steps

1. Open the planned guest, choose **“Create it now”** and enter the root password.
2. StrataProx checks the server and shows every command. Nothing has been changed yet.
3. Start it. If a step fails, it stops and shows what is left to do.

Afterwards the servers are read once, so the project knows the guest.

## The operating system

**A new container** can be Debian, Ubuntu, Alpine, AlmaLinux, Rocky Linux, Fedora, openSUSE or Arch Linux, or made from
a template that is already on your servers. A VM is made from a cloud image, a template or an installation ISO.

**Guests on the servers** show their system in the list, on their page and in the documentation. StrataProx sees the
exact one, such as “Debian 12”, of guests that run while the servers are read:

- a container always
- a VM only with the guest agent installed in it; switching it on in Proxmox VE alone is not enough, and the health of
  the cluster lists VMs whose agent does not answer

Of the others only the kind set in Proxmox VE is known, such as “Linux”. Proxmox VE does not record which template a
guest was made from; only a linked clone shows it. When a system gets no free security updates any more, the health of
the cluster says so.

## Compare all guests

**“All details in a table”**, above the list of guests, shows them side by side with everything StrataProx knows: size and
real use, network, backups, updates and more. Choose which columns you need, click a column to sort, and save it as CSV
for a spreadsheet. The table is only to look at. A click on a name opens the guest, where you change it and get the
commands for the server.

## Swap

A container has no swap of its own. Its value under **Swap (MB)** says how much of the server's swap it may use; `0`
keeps it out of it. When the value differs from the server, the page shows the command that changes it.

The health of the cluster says when

- the swap of a server is nearly full, and which containers and VMs use most of it
- the containers together may use more swap than there is, once some of it is in use
- Linux killed processes because memory ran out: which one, when, and in which container. It also says when that was not
  the limit of the container, but one inside of it, such as that of a Docker container. The page of the guest explains
  **why its memory ran out**: what filled it, who used most at that moment, whether it is always the same time of day,
  and what helps, also for Plex and Jellyfin
- the swap is on a ZFS volume, which can block the server

StrataProx is no live monitoring: it reads once a night, or when you ask for it. What happened in between it takes from the
figures Proxmox VE records every minute. So it also says when the swap was fullest and the RAM shortest in the last 24
hours and 30 days, under **Operation → Cluster status**. A swap that filled up within the last day is also in the
nightly email. To be told while it happens, use a monitoring tool beside it.

<details>
<summary>Technical details</summary>

- **Password:** used for these connections only, never stored. StrataProx keeps no key on the server.
- **Template of a container:** the newest one for 64-bit Intel and AMD processors, from the list of Proxmox VE.
- **What it checks:** the ID is free in the whole cluster, and storage, network, ISO, template and folders
  are there. It checks again right before it runs.
- **It runs only what was just shown,** at most 30 minutes ago.
- **When the connection breaks,** the script goes on. Its log is
  `/var/log/strataprox-create-<ID>.log`.
- **Confirmed fingerprints** are in `guests/hosts.json` in the data folder. Another one is reported.

</details>
