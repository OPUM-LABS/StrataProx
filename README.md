# StrataProx

**Proxmox VE Infrastructure Planner & Deployment Assistant** — a local-first web app that turns your
hardware and infrastructure constraints into a validated Proxmox VE design: architecture health
warnings, a network/VLAN matrix, `/etc/network/interfaces` templates, and an implementation checklist.

Everything runs in your browser. No backend, no accounts: projects are stored in `localStorage` and
can be exported/imported as JSON. After the first visit it also opens without a network (on site, in
the server room) and can be installed as an app. An optional
[self-hosted edition](service/README.md) hands out the same app behind a login in your own network,
[with Docker](service/DOCKER.md) or [in a Debian container](service/DEBIAN.md).

> [!WARNING]
> **StrataProx is under heavy development.** It comes without any warranty; use it at your own risk.
>
> - **You may lose data:** an update can change how projects are stored, and clearing the browser's
>   data deletes them. Export your projects as JSON regularly.
> - **Check before you run:** generated commands, scripts and configs can contain mistakes. Read them,
>   try them on a test system first, and have a working backup of your servers.

**Live:** https://opum-labs.github.io/StrataProx/

## Features

- **Wizard** in four steps — cluster & quorum, networking, storage, backup & operations — with a
  **live topology diagram** that highlights what the current step changes.
- **Search** (⌘K or Ctrl+K) over every setting, guest, plan step and action, in German and English
- **Import a running cluster:** a read-only script collects the setup of all servers into one file;
  the app makes a project of it, with networks, storage, backup and guests, and lists what it could
  not match and what no server can tell. The health check then finds gaps on it, such as guests
  without a backup, old snapshots or a single Corosync link.
- **SDN zone generator:** VLAN, VXLAN, EVPN or simple zones with VNets and subnets, rendered as
  `pvesh` commands and checked for tag, subnet and gateway conflicts.
- **Real interface names:** optionally map nic0 … nicN to the names on the hosts (`eno1`,
  `enp65s0f0np0`), for all nodes or per node; they are used in every generated config.
- **Ceph capacity calculator:** raw, usable and safely usable capacity from the OSD layout and
  pool size — per node if the nodes differ — accounting for the nearfull ratio and for recovery
  after a disk or node failure.
- **Health check** with a page of its own: 130 Proxmox best-practice rules (quorum, Corosync, Ceph, single
  points of failure, backups) with a score. Risky but workable designs can be **accepted with a
  written reason**; the acceptance is voided when the relevant inputs change. It can carry who decided and a day to
  look at it again. What no server tells is asked in a few questions, and recommendations that do
  not matter can be hidden.
- **Deployment plan:** summary with HA readiness, network/VLAN matrix, per-node
  `/etc/network/interfaces`, FRR configs for switchless full-mesh Ceph (OpenFabric/OSPF) or PVE 9 SDN
  Fabrics, scripts for the servers, the cluster and the backup server that show every change before
  they make it, the steps left to do by hand, and a **QDevice & 2-node HA guide**.
- **Documentation:** the plan in three levels (overview for a customer, technical design, complete
  plan) as Word, PDF or Markdown, or copied with its formatting for OneNote. An optional security
  concept lists what is planned, what is open and what the organisation must settle, with references
  to ISO 27001, BSI IT-Grundschutz, NIS2 or the Swiss data protection law (no proof of compliance).
  For a running cluster they hold an inventory of the hardware and say what nobody confirmed. An
  emergency sheet on two pages tells what to do when something fails.
- **Windows Server licences:** core licences for every server a VM can move to, OEM/ROK, CALs and the
  activation by Active Directory, KMS or MAK.
- **What to order, for people without StrataProx:** every server as a whole configuration, disks, switches, each cable
  with its length and transceivers, rack parts and licences, as Excel and Word with columns for article number and price.
- **Racks:** each rack drawn with the devices of the design; drag them to their place. Counts height units, power strips
  and cables, and says when something does not fit.
- **Moving from VMware or Hyper-V, UPS, monitoring and handover:** steps for moving existing VMs group by group,
  the size of the UPS and a shutdown before its battery is empty, read access or figures for a
  monitoring system, and a handover record to fill in and sign.
- **VMs & containers:** whether a new guest should be a VM or a container, recommended settings,
  sharing a GPU, USB stick or folder, and commands that create the guest on the plan's storage and networks.
  All guests are in a list as in Proxmox VE and saved in the project, tagged on the servers, listed in
  the documentation and compared with the real servers; for an existing guest, the page gives the
  commands for a change. The self-hosted edition can also create a planned guest on a server: it
  checks, shows what it would run, and never touches a guest that is there.
- **Export:** all files as a ZIP, JSON project files and links.
- **English and German:** follows the browser language, switchable in the top bar. Everything is
  translated, including health checks, the checklist, the QDevice guide and the comments in
  generated configs (commands stay unchanged). Documents can have a language of their own.
- **Sample projects:** 3-node Ceph, ZFS replication, 2-node homelab with QDevice, full mesh, iSCSI SAN,
  NFS NAS, a cluster across two rooms, single host.

See [PLAN.md](PLAN.md) for the design and roadmap.

## Tech stack

React · TypeScript · Tailwind CSS v4 · Vite · Zustand · Zod · Vitest

## Local development

Requires Node.js 20.19+ or 22.12+ (current LTS recommended).

```bash
npm install        # install dependencies
npm run dev        # start dev server at http://localhost:5173
npm test           # run unit tests (Vitest)
npm run lint       # ESLint
npm run build      # type-check and build to dist/
npm run preview    # serve the production build locally
npm run package:service  # pack the self-hosted edition (service/README.md)
```

## Deploy to GitHub Pages and the container registry

The workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) lints, tests, builds
and publishes `dist/` on every push to `main`. Assets use relative paths (`base: './'`) and the app
uses hash-based navigation, so it works under `https://<user>.github.io/<repo>/` without 404s on reload.

1. **Push** this project to a GitHub repository (default branch `main`).
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. **Push to `main`** (or run the workflow manually under **Actions**). After it finishes, the site is
   live at `https://<user>.github.io/<repo>/`.

The same run then builds the self-hosted edition as a container image, starts it once, and publishes
it as `ghcr.io/<owner>/<repo>` with the tags `latest` and `sha-<commit>`; a pushed Git tag such as
`v1.0.0` adds `1.0.0` and `1.0`. A new package is private at first: open it under **Packages**, then
**Package settings → Change visibility → Public**. That cannot be taken back.

It also packs the self-hosted edition for a Debian container, installs it once in a fresh Debian 13
(`service/try-package.sh`), and puts it beside the page as `strataprox-service.tar.gz`.

## Project layout

```
src/
  model/     schema, defaults, migrations        (M2)
  store/     Zustand store with persistence      (M2)
  engine/    rulesEngine, networkGenerator,
             checklistGenerator, markdownExporter (M4–M7)
  components/ wizard, output dashboard, UI kit    (M3+)
  i18n/      typed EN/DE catalogs (see src/i18n/README.md)
service/     the self-hosted edition: login, HTTPS, installer (v2.0)
```

## Disclaimer

StrataProx produces planning aids and templates. Always review generated configuration against the
official [Proxmox VE documentation](https://pve.proxmox.com/pve-docs/) before applying it to
production systems.

## License

Copyright (C) 2026 Michel Perrin, [@OPUM-Labs](https://github.com/OPUM-LABS)

StrataProx is free software: you can redistribute it and/or modify it under the terms of the GNU
General Public License, version 3, as published by the Free Software Foundation. It is distributed
**without any warranty**. The full text is in [LICENSE](LICENSE).

**What you create with it is yours.** As an additional permission under section 7 of the license,
the plans, documents, configurations, commands and scripts that StrataProx generates for you may be
used, changed and shared under any terms, even where they contain text from StrataProx.

The bundled fonts (IBM Plex Sans, JetBrains Mono) are under the SIL Open Font License 1.1; the
packages keep their own licenses (MIT, ISC).
