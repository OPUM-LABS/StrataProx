<div align="center">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="public/logo.svg">
  <img src="public/logo-dark.svg" width="88" alt="">
</picture>

# StrataProx

**Plan a Proxmox VE cluster, build it, look after it and find out what is wrong with it.**

[![Tests](https://github.com/OPUM-LABS/StrataProx/actions/workflows/deploy.yml/badge.svg)](https://github.com/OPUM-LABS/StrataProx/actions/workflows/deploy.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Proxmox VE 8 and 9](https://img.shields.io/badge/Proxmox%20VE-8%20%7C%209-e57000)](https://www.proxmox.com/en/products/proxmox-virtual-environment/overview)

**[Open StrataProx](https://opum-labs.github.io/StrataProx/)** · [Host it yourself](service/README.md) · [All features](#all-features)

<a href="https://buymeacoffee.com/opum_labs"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy me a coffee" height="45"></a>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/plan-light.webp">
  <img src="docs/images/plan.webp" width="900" alt="A running cluster of three servers with Ceph: its switches with their ports, the servers with their disks, the networks between them, a green light on each device, how full the storage is, and a design check with health 100">
</picture>

</div>

StrataProx turns your hardware and your requirements into a complete design. It says what is risky and
why, and writes the scripts, the order list and the documentation for it. Once the cluster runs, the
self-hosted edition reads your servers every night and tells you what needs your attention.

There are two editions with the same design tools:

|                                                      | [In your browser](https://opum-labs.github.io/StrataProx/) | [Self-hosted](service/README.md)                                           |
| ---------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| Made for                                             | trying it, and simple planning                             | real use                                                                   |
| Design, check, scripts, order, documents             | yes                                                        | yes                                                                        |
| Reads your servers                                   | with a script you run yourself                             | over SSH, also every night                                                 |
| Known vulnerabilities, emails and messages, activity | no                                                         | yes                                                                        |
| Sets up servers, creates VMs, installs updates       | with scripts and commands you run yourself                 | from the app, if you allow it                                              |
| Your projects                                        | stay in this browser                                       | in one place, for several people and customers, each with their own rights |
| You need                                             | nothing                                                    | Docker, or a Debian container on Proxmox                                   |

## What it does for you

| Step             | What StrataProx does                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Home**         | Every project opens with the one next step, what is still open, what there is at a glance, and what happened last.                                                  |
| **Design**       | Seven steps from the servers to the backup, for one server or many: Ceph, ZFS replication, SAN or NAS, networks, VLANs and SDN.                                     |
| **Check**        | More than 150 rules look for what goes wrong in practice, such as quorum, Corosync, Ceph and single points of failure. You can accept a risk with a written reason. |
| **Build**        | Ready network files and scripts for every server. They show each change before they make it.                                                                        |
| **Order**        | Every server, disk, cable and rack part as Excel or Word, for people without StrataProx.                                                                            |
| **Document**     | The plan as Word or PDF: an overview for a customer, a technical design, or an emergency sheet.                                                                     |
| **Operate**      | Import a running cluster, see what is wrong or due today, compare it with the design, install updates server by server, plan changes.                               |
| **Protect**      | Known vulnerabilities in servers, guests, Docker images, NAS and firewalls, and whether everything would come back after a loss.                                    |
| **Move**         | Bring VMs over from VMware or Hyper-V, evening by evening, with every step explained and a way back.                                                                |
| **Services**     | Says which VMs are “the ERP”: what stands still when a server is off, what starts first, and whom to call.                                                          |
| **Troubleshoot** | Finds out why something went wrong, for example which process filled the memory of a container and when, and says what helps.                                       |

In English and German. After the first visit, the edition in the browser also opens without a network, for
example in the server room.

## Why I made this

I run my own Proxmox infrastructure, and I know the evenings spent finding out why something stopped. The
answer is usually on the server already, spread over logs, graphs and settings. You only have to know where
to look.

Today, many people ask an AI for that. But not everyone can afford a good one, and not everyone wants to
paste the logs of their network into it. So StrataProx puts that knowledge into rules anyone can use: it
reads your servers, says what is wrong in plain words, explains why, and shows what helps. No subscription,
no AI, and nothing about your network leaves your hands.

It is built for more than a homelab: it plans clusters of many servers, sets them up step by step, and
writes the documentation a company needs.

## See it

| Seven steps, checked as you go                                                                                                                    | Scripts for every server                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![The step “Storage”: each storage with its disks and how much fits on it](docs/images/design.webp)](docs/images/design.webp)                    | [![The stage “Per server” with its setup script](docs/images/scripts.webp)](docs/images/scripts.webp)                                               |
| **What to order**                                                                                                                                 | **Documents for others**                                                                                                                            |
| [![The list of what to order](docs/images/order.webp)](docs/images/order.webp)                                                                    | [![The preview of a document, checked and approved by name](docs/images/documents.webp)](docs/images/documents.webp)                                |
| **Where a project stands**                                                                                                                        | **What needs you today**                                                                                                                            |
| [![The home of a project: the next step, what is still open, what there is and what happened last](docs/images/home.webp)](docs/images/home.webp) | [![The page “Today” of a running cluster: what is wrong, how urgent it is, and what is still open](docs/images/today.webp)](docs/images/today.webp) |
| **Known vulnerabilities**                                                                                                                         | **Move VMs from VMware or Hyper-V**                                                                                                                 |
| [![The page “Security”: what is used in attacks, what to update, by machine](docs/images/security.webp)](docs/images/security.webp)               | [![The guide for moving VMs: what is done and what comes next](docs/images/move.webp)](docs/images/move.webp)                                       |
| **Several customers, each with their own people**                                                                                                 | **Everything about one customer**                                                                                                                   |
| [![The page “Customers” with their logos and who needs you](docs/images/customers.webp)](docs/images/customers.webp)                              | [![The page of a customer: what needs you, their projects and what happened last](docs/images/customer.webp)](docs/images/customer.webp)            |

## Get started

**Just try it:** [open StrataProx](https://opum-labs.github.io/StrataProx/), choose “Nothing yet, just
looking” and take a sample. Your project does not leave your browser.

**In your own network,** behind a login. It then also keeps the projects for every browser, reads your
servers over SSH and, if you allow it, sets up new ones:

```bash
mkdir strataprox && cd strataprox
curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.yaml
echo 'STRATAPROX_NAMES=192.0.2.10' > .env   # the address of this computer
docker compose up -d
docker compose logs strataprox              # shows the setup code
```

[The guide](service/README.md) goes on from here, also for
[a Debian container without Docker](service/DEBIAN.md).

## Before you use it for real

> [!WARNING]
> StrataProx is under heavy development and comes without any warranty. Use it at your own risk.
>
> - **Check before you run:** generated commands, scripts and configs can contain mistakes. Read them, try
>   them on a test system first, and have a working backup of your servers. The
>   [Proxmox VE documentation](https://pve.proxmox.com/pve-docs/) has the last word.
> - **Keep copies:** an update can change how projects are stored, and clearing the browser's data deletes
>   them. Export your projects as JSON regularly.

## All features

<details>
<summary>Show the whole list</summary>

- **Home:** every project opens with the next step, what is still open, the cluster at a glance, and what happened last.
- **Design in seven steps:** servers, cluster & compute, storage, networking, backup, rooms & power,
  administration. A **live topology diagram** highlights what the current step changes: switches with the
  ports in use, servers with their disks, how full the storages are, and after a read a light on each device.
- **Search** (⌘K or Ctrl+K) over every page, setting, guest, plan step and action, in German and English
- **Import a running cluster:** a read-only script collects the setup of all servers into one file;
  the app makes a project of it, with networks, storage, backup and guests, and lists what it could
  not match and what no server can tell. The design check then finds gaps on it, such as guests
  without a backup, old snapshots or a single Corosync link.
- **SDN zone generator:** VLAN, VXLAN, EVPN or simple zones with VNets and subnets, rendered as
  `pvesh` commands and checked for tag, subnet and gateway conflicts.
- **Real interface names:** optionally map nic0 … nicN to the names on the hosts (`eno1`,
  `enp65s0f0np0`), for all servers or per server; they are used in every generated config.
- **What connects the networks:** the internet router, a firewall (one or a pair, as a device or as a VM on the cluster) or
  the switch, and which way each network goes. The diagram shows it, and you see what stops when it fails.
- **Ceph capacity calculator:** raw, usable and safely usable capacity from the OSD layout and
  pool size, per server if they differ, accounting for the nearfull ratio and for recovery
  after a disk or server failure.
- **Design check** with a page of its own: more than 150 Proxmox best-practice rules (quorum, Corosync, Ceph, single
  points of failure, backups) with a score. Risky but workable designs can be **accepted with a
  written reason**; the acceptance is voided when the relevant inputs change. It can carry who decided and a day to
  look at it again. What no server tells is asked in a few questions, and recommendations that do
  not matter can be hidden.
- **Deployment plan:** summary with HA readiness, network/VLAN matrix, `/etc/network/interfaces` for each server, FRR configs for switchless full-mesh Ceph (OpenFabric/OSPF) or PVE 9 SDN
  Fabrics, scripts for the servers, the cluster and the backup server that show every change before
  they make it, the steps left to do by hand, and a **guide for HA with two servers and a QDevice**.
- **Documentation:** the plan in four levels (summary on one page, overview for a customer, technical design, complete
  plan) as Word, PDF or Markdown, or copied with its formatting for OneNote. An optional security
  concept lists what is planned, what is open and what the organisation must settle, with references
  to ISO 27001, BSI IT-Grundschutz, NIS2 or the Swiss data protection law (no proof of compliance).
  For a running cluster they hold an inventory of the hardware and say what nobody confirmed. An
  emergency sheet on two pages tells what to do when something fails. Whoever has checked the plan can approve it with
  their name; the documents then say so, until the design changes.
- **Your own logo on the documents, self-hosted only:** with a [licence](service/docs/own-logo.md).
- **Windows Server licences:** core licences for every server a VM can move to, OEM/ROK, CALs and the
  activation by Active Directory, KMS or MAK.
- **What to order, for people without StrataProx:** every server as a whole configuration, disks, switches, each cable
  with its length and transceivers, rack parts and licences, as Excel and Word with columns for article number and price.
- **Racks:** each rack drawn with the devices of the design; drag them to their place. Counts height units, power strips
  and cables, and says when something does not fit. A placeholder stands for what does not belong to the project, so that
  you see how much room is left.
- **Switches**: up to eight, in the order of your rack, each drawn from the front with what is plugged into every port, by drag
  and drop, one or several at once, and with devices of your own. A frame around some ports sets their speed. Storage can have switches of its own. Where the switches say who they are (LLDP), the real ports are taken over.
- **Moving from VMware or Hyper-V:** a guide from the list of your VMs, which the self-hosted edition fetches from vCenter or
  Hyper-V itself, to the day you switch the old platform off. It suggests which VM moves on which evening and how long it
  stands still, leads through each one step by step with the right storage and network, and says what you should see. It knows
  what is special, such as a domain controller, a virtual TPM or a dongle, and always has the way back.
- **UPS, monitoring and handover:** the size of the UPS and a shutdown before its battery is empty, read access or figures
  for a monitoring system, and a handover record to fill in and sign.
- **After a loss:** from the last good night of a cluster that is gone, StrataProx makes a new project to set it up again,
  also on other hardware. It keeps old backups and their encryption key, restores every guest from its last
  backup before that night, and puts permissions and firewall rules back. A list shows today what would be missing.
- **Look after the cluster:** what is wrong and what is due today, how old the newest backup of each guest is and whether
  it was checked, room and jobs of the backup server, when a storage will be full, guests that are too big or too small,
  who may do what, and the firewall rules
- **Services:** say which VMs are “the ERP”. StrataProx then says what stands still when a server is off, in which order
  everything starts, and whom to call. It suggests them by what runs in the guests and which of them use each other.
- **Activity, self-hosted only:** a bell on every page rings when something needs you. Behind it you see what is running,
  what waits for your answer and what has finished, and you can have the servers read again from there.
- **A report every night, self-hosted only:** what is wrong or due, by email or to Gotify, ntfy, Apprise, Slack, Mattermost,
  Discord or a webhook. If you like, only how much, without any name.
- **Known vulnerabilities, self-hosted only:** which ones your servers, containers, Docker images, NAS, OPNsense, pfSense, UniFi, other Linux machines and (if you
  allow it) VMs have, which are used in attacks, what to update, and what could not be checked. Only by what the
  makers of the packages say, and nothing about your network goes out. For switches, firewalls and UPS cards it reminds
  you to look for new firmware, and warns you when something of the maker is used in attacks.
- **Guided work on the running cluster:** install updates server by server while the guests go on running, give the network
  cards fixed names that mean the same on every server, and test the restore of one guest after the other. The self-hosted
  edition does each step at the press of a button, checks the result, and you can always go a step back; the commands are
  there too, for whoever wants to run them.
- **VMs & containers:** whether a new guest should be a VM or a container, recommended settings,
  sharing a GPU, USB stick or folder, and commands that create the guest on the plan's storage and networks.
  All guests are in a list as in Proxmox VE and saved in the project, tagged on the servers, listed in
  the documentation and compared with the real servers; for an existing guest, the page gives the
  commands for a change. The self-hosted edition can also create a planned guest on a server: it
  checks, shows what it would run, and never touches a guest that is there.
- **Export:** all files as a ZIP, JSON project files and links.
- **One change after the other:** while one runs, the next ones can be prepared, by you or somebody else. What does not go on
  gets a line in the nightly report.
- **Several customers and people, self-hosted only:** projects belong to customers, and each person sees and changes only
  the customers and projects you choose. The rights of a colleague can be copied. Two people can work in one project at the
  same time. Each customer has a page with their logo, what needs you and what happened last, and can get a report by
  email of their own. It also says whether their clusters fit together: addresses, networks, VM IDs and one backup server for
  all of them.
- **Its own backup, self-hosted only:** StrataProx backs itself up every night into an encrypted file, with a copy on another
  computer, and brings back all of it or [only what you choose](service/docs/back-up-strataprox.md).
- **Log, self-hosted only:** who did what and when, for a year, also what somebody tried and may not do.
- **Expert view:** for whoever knows Proxmox VE well: commands open, no score, and explanations only when
  asked for
- **English and German:** follows the browser language, switchable in the menu at the top. Everything is
  translated, including the design checks, the checklist, the QDevice guide and the comments in
  generated configs (commands stay unchanged). Documents can have a language of their own.
- **Sample projects:** Ceph on three servers, ZFS replication, a homelab of two servers with QDevice, full mesh, iSCSI SAN,
  NFS NAS, a cluster across two rooms, single host.

</details>

## Take part

Something is wrong or missing? [Open an issue](https://github.com/OPUM-LABS/StrataProx/issues/new/choose). Please leave out names, addresses
and passwords of your own network. A security hole is better [reported privately](SECURITY.md).

StrataProx is made with React, TypeScript, Tailwind CSS, Vite, Zustand and Zod. How to run, test and
publish it: [DEVELOPMENT.md](DEVELOPMENT.md). Design and roadmap: [PLAN.md](PLAN.md).

## License

Copyright (C) 2026 Michel Perrin, [OPUM-Labs](https://github.com/OPUM-LABS)

StrataProx is free software: you can redistribute it and/or modify it under the terms of the GNU
Affero General Public License, version 3, as published by the Free Software Foundation. It is
distributed **without any warranty**. The full text is in [LICENSE](LICENSE), and what is added to it
in [NOTICE.md](NOTICE.md). In short:

- **What you create with it is yours:** plans, documents, configurations, commands and scripts, under
  any terms.
- **Build on it, and say so:** keep the credit, mark what you have changed, and share the source of
  your version, also when others only use it over a network.
- **Take a name of your own for it:** the code is free, the name and the logo are not.
  [What you may do with them](TRADEMARK.md).

**Every function is free and stays free.** The documents carry a small mark of StrataProx at their end. Companies that want
their own logo and colour there can get a [licence](service/docs/own-logo.md), which pays for the further development.

The bundled fonts (IBM Plex Sans, JetBrains Mono) are under the SIL Open Font License 1.1; the
packages keep their own licenses (MIT, ISC).

StrataProx is an independent project and not connected with Proxmox Server Solutions GmbH. Proxmox is
their registered trademark.
