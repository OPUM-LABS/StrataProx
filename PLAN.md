# StrataProx — Implementation Plan

> Proxmox VE Infrastructure Planner & Deployment Assistant
> Local-first SPA · React + TypeScript + Tailwind (Vite) · deployed to GitHub Pages

---

## 1. Goals & Non-Goals

**Goals**

- Guided 4-step wizard that captures hardware and infrastructure constraints.
- A pure, testable rule engine that validates the design against Proxmox VE best practices in real time.
- Deterministic generators for: network role/VLAN matrix, `/etc/network/interfaces`, implementation checklist, Markdown report.
- 100 % client-side: `localStorage` persistence, JSON import/export, print/PDF stylesheet.
- Zero-config deployment to GitHub Pages.

**Non-Goals (v1)**

- No backend, no accounts, no telemetry.
- No direct API calls to a real Proxmox host.
- No per-node heterogeneous hardware (all nodes assumed identical in v1 — see §11). v1.1 adds per-node Ceph disks and interface names; NIC count and speed stay identical across nodes because bonds, the mesh and Corosync links need matching ports.

**Target platform:** Proxmox VE 9.x (Debian 13 "Trixie", Ceph Squid, deb822 `.sources` repo format). A `pveVersion` field (`8` | `9`) is kept in the model so generators can emit PVE 8 / Bookworm syntax too (see open question Q1).

---

## 2. Tech Stack

| Concern                    | Choice                                                        | Why                                                                     |
| -------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Build                      | Vite + React 19 + TypeScript (strict)                         | Fast, static output for Pages                                           |
| Styling                    | Tailwind CSS v4 (`@tailwindcss/vite`)                         | Dark-first via `class` strategy, `print:` variant                       |
| State                      | Zustand + `persist` middleware                                | Tiny, selector-based, built-in `localStorage` with versioned migrations |
| Schema / import validation | Zod                                                           | One schema → TS types + safe JSON import                                |
| Icons                      | `lucide-react`                                                | Clean infra-dashboard look                                              |
| Code highlighting          | Small custom tokenizer for `interfaces` syntax (no heavy dep) | Keeps bundle small; syntax is simple                                    |
| Tests                      | Vitest                                                        | Rule engine + generators are pure functions → snapshot & unit tests     |
| Lint/format                | ESLint (flat config) + Prettier                               |                                                                         |

No router library. Navigation = React state, mirrored to `location.hash` (`#/wizard/2`, `#/output/network`) so reload/deep-link works on GitHub Pages without 404s.

---

## 3. Project Structure

```
strataprox/
├─ .github/workflows/deploy.yml
├─ index.html
├─ vite.config.ts                # base: './'
├─ README.md
├─ src/
│  ├─ main.tsx / App.tsx
│  ├─ model/
│  │  ├─ schema.ts               # Zod schema + inferred ProjectConfig type
│  │  ├─ defaults.ts             # default project + VLAN/IP defaults
│  │  └─ migrations.ts           # schemaVersion upgrades for persisted/imported data
│  ├─ store/
│  │  └─ projectStore.ts         # Zustand store (config, checklist state, ui state)
│  ├─ engine/
│  │  ├─ rules/
│  │  │  ├─ types.ts             # Rule, Finding, Severity
│  │  │  ├─ cluster.rules.ts     # quorum, QDevice, HA
│  │  │  ├─ network.rules.ts     # corosync, bonding, SPOF, switch
│  │  │  ├─ storage.rules.ts     # ceph, zfs, shared storage
│  │  │  ├─ backup.rules.ts      # PBS/Veeam, repos
│  │  │  └─ features.rules.ts    # GPU, nested virt
│  │  ├─ rulesEngine.ts          # registry + evaluate()
│  │  ├─ networkGenerator.ts     # NIC → role/bond/bridge/VLAN plan + interfaces text
│  │  ├─ checklistGenerator.ts   # conditional, ordered checklist
│  │  └─ markdownExporter.ts     # full plan → Markdown
│  ├─ components/
│  │  ├─ layout/ (AppShell, TopBar, HealthSidebar)
│  │  ├─ wizard/ (WizardNav, StepCluster, StepNetwork, StepStorage, StepBackup)
│  │  ├─ output/ (Summary, NetworkMatrix, ConfigPreview, Checklist, ExportPanel)
│  │  └─ ui/ (Card, Toggle, Segmented, NumberStepper, Badge, CodeBlock, Tooltip)
│  ├─ lib/ (download.ts, hashNav.ts, clipboard.ts)
│  └─ styles/ (index.css, print.css)
└─ tests/ (rules.*.test.ts, networkGenerator.test.ts, checklist.test.ts)
```

---

## 4. Data Model (`ProjectConfig`)

> **Implemented in M2.** The authoritative model is [`src/model/schema.ts`](src/model/schema.ts) (Zod). It differs from the sketch below in a few places: fields such as `sharedBlockProtocol`, `pbsPlacement` and `meshMode` are always present with defaults instead of optional; `storageTopology`, `meshMode` and `multipathPaths` live under `storage`; addressing has `gateway`, `dnsServer`, `domain`, `nodeNamePrefix`, `firstHostId`, and the management subnet is `vlans.management` (VLAN `id: null` = untagged).

```ts
type NicSpeed = '1G' | '2.5G' | '10G' | '25G' | '40G' | '100G';

interface ProjectConfig {
  schemaVersion: 1;
  meta: { name: string; pveVersion: 8 | 9; createdAt: string; updatedAt: string };

  cluster: {
    deployment: 'standalone' | 'cluster';
    nodeCount: number; // 1..32 (UI: 1–16 stepper + "16+" free entry)
    haRequired: boolean;
    qdevice: 'none' | 'available'; // only prompted when nodeCount is even
    clusterName: string; // default 'pve-cluster'
  };

  network: {
    nicGroups: { count: number; speed: NicSpeed }[]; // e.g. [{2,'1G'},{2,'10G'}]
    switch: {
      vlan8021q: boolean;
      lacp8023ad: boolean;
      redundantSwitches: boolean; /* MLAG/stack */
    };
    stack: 'linux' | 'sdn';
    jumboFramesStorage: boolean;
    storageTopology: 'switched' | 'full-mesh'; // full-mesh = nodes directly cabled (no storage switch)
    meshMode?: 'frr-openfabric' | 'frr-ospf' | 'routed-simple' | 'broadcast-bond';
    addressing: {
      // editable defaults, used by the generator
      mgmtSubnet: string; // 10.10.10.0/24
      gateway: string;
      nodeNamePrefix: string; // pve
      vlans: Record<TrafficRole, { id: number; subnet: string }>;
    };
  };

  storage: {
    primary: 'zfs-replication' | 'ceph' | 'shared-block' | 'shared-file';
    sharedBlockProtocol?: 'iscsi' | 'fc';
    sharedFileProtocol?: 'nfs' | 'smb';
    bootDisk: 'single' | 'zfs-mirror';
    dedicatedStorageNetwork: boolean;
  };

  backup: {
    solution: 'none' | 'pbs' | 'veeam' | 'pbs+veeam';
    pbsPlacement?: 'dedicated' | 'vm' | 'remote';
    offsiteCopy: boolean;
    repository: 'enterprise' | 'no-subscription';
    features: { gpuPassthrough: boolean; nestedVirt: boolean; vlanAwareBridges: boolean };
  };
}

type TrafficRole =
  | 'management'
  | 'corosync0'
  | 'corosync1'
  | 'vm'
  | 'storage'
  | 'cephPublic'
  | 'cephCluster'
  | 'migration'
  | 'backup';
```

- Risk acceptances live next to the config (see §6.1):
  `riskAcceptances: Record<ruleId, { reason: string; acceptedAt: string; fingerprint: string }>`.
- Store persists `{ config, riskAcceptances, checklistState: Record<stepId, boolean>, ui: { step, tab } }` under key `strataprox:v1`.
- JSON export = `{ app: 'strataprox', schemaVersion, config, riskAcceptances, checklistState }`. Import runs `migrations.ts` → Zod `safeParse` → shows a readable error list on failure (never partially applies).
- Derived values (`isCluster`, `isEvenNodeCount`, `totalNics`, `fastestSpeed`, `hasRedundantNics`) live in one `derive(config)` helper so rules and generators share logic.

---

## 5. UI / UX

**Layout (desktop ≥ 1280 px)** — three zones, dark-first (slate/zinc base, one accent colour, mono font for technical values):

```
┌──────────── TopBar: project name · Wizard | Output tabs · Import · Export · theme ─────────────┐
│ Step rail │          Active step form / output view          │  Architecture Health sidebar   │
│ 1 Cluster │                                                    │  Score ring (e.g. 72/100)      │
│ 2 Network │                                                    │  ● 2 Critical  ● 3 Warnings     │
│ 3 Storage │                                                    │  ● 4 Passed                     │
│ 4 Backup  │                                                    │  [finding cards, grouped]       │
└───────────┴────────────────────────────────────────────────────┴────────────────────────────────┘
```

- Tablet/mobile: step rail becomes top stepper; health sidebar becomes a collapsible bottom drawer with a severity badge.
- Each step shows a per-step badge (red/yellow/green) based on findings whose `step` matches.
- Conditional fields: QDevice question appears only when `deployment=cluster && nodeCount % 2 === 0`; node count locked to 1 for standalone; Ceph-specific hints appear only when Ceph is chosen.
- NIC builder: rows of `[count] × [speed]` with add/remove; live total ("4 NICs: 2×1 GbE + 2×10 GbE").
- Finding cards: severity icon, title, 1–2 line explanation, "Why it matters" expandable, a **"Fix" link** that jumps to the relevant step/field, and a docs link to the Proxmox wiki/admin guide.
- Output view is available at any time ("live preview"); a banner shows if criticals remain.
- Accessibility: keyboard-navigable controls, visible focus rings, colour + icon (not colour alone) for severity.

---

## 6. Rule Engine (`rulesEngine.ts`)

```ts
type Severity = 'critical' | 'warning' | 'info';
interface Finding {
  ruleId: string; severity: Severity; title: string; detail: string;
  step: 1 | 2 | 3 | 4; field?: string; docs?: string;
}
interface Rule {
  id: string; category: 'quorum' | 'network' | 'storage' | 'spof' | 'backup' | 'features';
  appliesTo?: (c: ProjectConfig) => boolean;
  evaluate: (c: ProjectConfig, d: Derived) => Finding[];
}
export const registry: Rule[] = [...clusterRules, ...networkRules, ...];
export function evaluate(c): { findings: Finding[]; passed: string[]; score: number };
```

Adding a rule = add an object to a category file; it auto-registers. Score = 100 − (25 × critical) − (8 × warning), floored at 0. Evaluation is memoised on config identity (cheap anyway — dozens of rules).

### Initial rule set

> **Implemented in M4** — 41 rules in [`src/engine/rules/`](src/engine/rules/), each covered by tests in [`tests/rules.test.ts`](tests/rules.test.ts). Deviations from the table below after review: 3-node Ceph and Ceph on exactly 10 GbE are _info_ (3 nodes is the documented minimum; disk type is unknown), a single boot disk is a _warning_ regardless of HA (HA already covers node loss), and the fingerprint includes the severity, so an escalation voids an earlier acceptance.

| ID                               | Sev.                                         | Condition                                | Message (gist)                                                                                |
| -------------------------------- | -------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `quorum.even-no-qdevice`         | ⚠ / 🔴 if 2 nodes + HA                       | cluster, even nodes, HA, no QDevice      | Losing half the votes loses quorum; add a QDevice (`corosync-qnetd` on an external host).     |
| `quorum.two-node-ha`             | 🔴                                           | 2 nodes, HA, no QDevice                  | HA needs a majority; with 2 votes one failure stops HA entirely.                              |
| `quorum.qdevice-odd`             | ⚠                                            | QDevice with odd node count              | Not recommended on odd clusters — adds no tie-break value and can reduce availability.        |
| `quorum.ha-standalone`           | 🔴                                           | HA required + standalone/1 node          | HA requires ≥ 3 votes (3 nodes, or 2 + QDevice).                                              |
| `quorum.large-cluster`           | ℹ / ⚠ >20                                    | nodes > 16                               | Corosync scale: dedicated redundant links mandatory, tune `token` timeouts.                   |
| `ceph.min-nodes`                 | 🔴 <3, ⚠ =3                                  | Ceph                                     | Needs ≥ 3 nodes for `size=3/min_size=2`; 4+ allows self-healing after a node loss.            |
| `ceph.network-speed`             | 🔴 <10G, ⚠ =10G with NVMe-style expectations | Ceph                                     | ≥ 10 GbE required; 25 GbE+ recommended.                                                       |
| `ceph.dedicated-network`         | ⚠                                            | Ceph without dedicated storage net       | Ceph traffic sharing with VM/Corosync causes latency and fencing risk.                        |
| `ceph.hw-raid`                   | ℹ                                            | Ceph                                     | Use HBA/IT-mode, no HW RAID; enterprise SSDs with PLP.                                        |
| `corosync.no-dedicated-link`     | ⚠ (🔴 with HA + Ceph/ZFS on same link)       | cluster, no NIC dedicated to corosync    | Corosync needs low, stable latency (< 5 ms); storage/migration bursts cause HA self-fencing.  |
| `corosync.no-redundant-link`     | ⚠                                            | cluster, only one corosync link possible | Configure link0 + link1 (knet) on separate physical NICs/switches.                            |
| `corosync.on-bond-lacp`          | ℹ                                            | corosync only via LACP bond              | Prefer separate knet links over a bond; if bonded, use active-backup.                         |
| `spof.single-nic`                | 🔴 with HA, ⚠ otherwise                      | total NICs = 1                           | Single NIC = network SPOF; also forces all traffic on one link.                               |
| `spof.single-switch`             | ⚠                                            | cluster + HA, no redundant switches      | Switch failure takes down the whole cluster.                                                  |
| `spof.boot-disk`                 | ⚠ (🔴 with HA)                               | bootDisk = single                        | Use ZFS RAID1 mirror for the OS.                                                              |
| `spof.no-shared-storage-ha`      | 🔴                                           | HA + no shared/replicated storage path   | HA needs Ceph, shared storage, or ZFS replication.                                            |
| `spof.shared-file-nas`           | ⚠                                            | NFS/SMB primary                          | The NAS itself is a SPOF unless it is HA.                                                     |
| `storage.zfs-replication-rpo`    | ℹ                                            | zfs-replication + HA                     | Async: failover loses data since the last sync (min. interval 1 min).                         |
| `storage.zfs-replication-nodes`  | ⚠                                            | zfs-replication on > 3–4 nodes           | Replication is pairwise; scales poorly — consider Ceph.                                       |
| `storage.shared-block-multipath` | ⚠                                            | iSCSI/FC with < 2 paths                  | Configure `multipath-tools` with ≥ 2 paths; LVM (thick) on top, not LVM-thin.                 |
| `storage.shared-block-snapshots` | ℹ                                            | shared-block                             | Shared LVM snapshots are limited (PVE 9: volume-chain snapshots tech preview).                |
| `network.lacp-unsupported`       | ⚠                                            | bonds planned, switch lacks LACP         | Generator falls back to `active-backup`.                                                      |
| `network.no-vlan`                | ⚠                                            | no 802.1Q                                | Traffic separation requires one NIC per role.                                                 |
| `network.mtu-storage`            | ℹ                                            | dedicated storage net                    | Consider MTU 9000 end-to-end (switch + all nodes).                                            |
| `network.sdn-prereqs`            | ℹ                                            | SDN                                      | SDN still needs underlying `interfaces`; EVPN needs FRR; VLAN zones need a VLAN-aware bridge. |
| `backup.none`                    | 🔴                                           | no backup solution                       | No backup = no recovery.                                                                      |
| `backup.pbs-vm-on-cluster`       | ⚠                                            | PBS as VM inside same cluster            | Cluster loss also loses backups; add sync to remote PBS.                                      |
| `backup.no-offsite`              | ⚠                                            | no offsite copy                          | 3-2-1 rule.                                                                                   |
| `backup.veeam-info`              | ℹ                                            | Veeam                                    | Requires Veeam B&R 12.2+ with Proxmox VE plugin; workers deployed as VMs on PVE.              |
| `repo.no-subscription-prod`      | ℹ                                            | no-subscription + HA/production-size     | No-sub repo is less tested; enterprise recommended for production.                            |
| `features.gpu-ha`                | ⚠                                            | GPU passthrough + HA                     | PCI passthrough VMs cannot live-migrate; use resource mappings and plan relocation.           |
| `features.gpu-iommu`             | ℹ                                            | GPU passthrough                          | Enable VT-d/AMD-Vi in BIOS, IOMMU groups, vfio modules.                                       |
| `features.nested-migration`      | ℹ                                            | nested virt                              | Requires CPU type `host` → live migration needs identical CPUs.                               |

| `mesh.node-count` | ⚠ >3, 🔴 >5 | full-mesh | Each node needs (n−1) storage ports; mesh is the documented pattern for 3 nodes and does not scale — use switches. |
| `mesh.port-count` | 🔴 | full-mesh, not enough NICs for (n−1) mesh ports + other roles | Not enough ports for a full mesh. |
| `mesh.frr-recommended` | ℹ | full-mesh, mode ≠ FRR | Routed via FRR (OpenFabric/OSPF) survives a broken cable by rerouting via the third node; `routed-simple` and `broadcast-bond` do not. |
| `mesh.expandability` | ℹ | full-mesh | Adding a 4th node later requires re-cabling and a switched storage network. |

Every rule has unit tests for: fires / does not fire / severity escalation.

### 6.1 Risk override ("I understand the risk")

Not-recommended setups (2-node Ceph, Ceph on 1 GbE, no QDevice, single boot disk…) may still work for labs, so **the wizard never blocks input**. Instead, each finding can be **accepted**:

- Finding card → "Accept risk" → dialog showing the full risk explanation, a mandatory free-text justification, and a confirm checkbox ("I understand this configuration is not supported/recommended and may cause data loss or downtime").
- Rule metadata: `overridable: boolean` (default `true`). Findings that are physically impossible rather than risky (e.g. HA on a single node, mesh without enough ports) are `overridable: false` — they can't be accepted, only fixed.
- An acceptance stores a **fingerprint** of the inputs that triggered it (e.g. `nodes=2,speed=1G`). If those inputs change, the acceptance is invalidated and the finding reappears — so accepting "Ceph on 2 nodes" doesn't silently cover "Ceph on 1 node".
- Accepted findings move to an **"Accepted risks"** section in the sidebar (amber outline, not hidden), count half towards the score penalty, and are **listed prominently in the Summary, Markdown export and PDF** with the user's justification — the generated docs always show that the design deviates from best practice.
- Generators still produce output for overridden configs (e.g. Ceph pool with `size=2/min_size=2` comment explaining why `min_size=1` is never generated).

### 6.2 Direct-connected hyper-converged (full-mesh) networking

For small hyper-converged clusters (typically 3 nodes, Ceph) the storage network is often cabled **directly node-to-node without a switch**. The Storage step offers "Storage network topology: Switched / Full mesh (direct-attached)", and the generator supports the methods from the Proxmox "Full Mesh Network for Ceph Server" guide:

| Mode                             | How                                                                                                        | Notes                                                                                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FRR OpenFabric** (recommended) | `frr` + `fabricd`, IPv4/IPv6 loopback per node (`/32`), mesh ports as point-to-point, `frr.conf` generated | Reroutes over the third node on link failure; PVE 9 offers this natively as an **SDN Fabric** (OpenFabric/OSPF) — generator emits GUI steps for PVE 9 and an `frr.conf` for PVE 8 |
| **FRR OSPF**                     | `ospfd`, point-to-point interfaces                                                                         | Same resilience, more familiar to network engineers                                                                                                                               |
| Routed (simple)                  | static `/32` routes per peer in `interfaces`                                                               | No failover if a cable breaks                                                                                                                                                     |
| Broadcast bond                   | `bond-mode broadcast` over mesh ports                                                                      | Simple, but wastes bandwidth and no rerouting                                                                                                                                     |

Generator output for mesh mode: per-node `interfaces` stanzas for the mesh ports (MTU 9000), loopback address, `/etc/frr/daemons` change (`fabricd=yes` / `ospfd=yes`), `/etc/frr/frr.conf`, `pveceph init --network <mesh subnet>`, and checklist steps (install/enable `frr`, `vtysh -c 'show openfabric topology'`, cable-pull test). Corosync must **not** run solely over the mesh; the rule engine flags this.

---

## 7. Network Generator (`networkGenerator.ts`)

> **Implemented in M5.** Planning lives in [`src/engine/networkGenerator.ts`](src/engine/networkGenerator.ts); rendering of `interfaces`, FRR, `/etc/hosts`, `pvecm`, `datacenter.cfg` and `pveceph init` in [`src/engine/networkRenderer.ts`](src/engine/networkRenderer.ts). Tests: 10 snapshot profiles, layout-decision tests and 300 generated configs checked for invariants ([`tests/networkGenerator.test.ts`](tests/networkGenerator.test.ts)). Differences from the sketch below: FC traffic is not placed on Ethernet; ZFS replication rides on the migration network (as Proxmox does); jumbo frames are skipped (with a note) on links where untagged management shares the storage traffic; guest NICs stay at MTU 1500.

Two stages, both pure:

1. **`planNetwork(config) → NetworkPlan`** — role assignment
2. **`renderInterfaces(plan, nodeIndex) → string`** — `/etc/network/interfaces` text (ifupdown2 syntax)

### 7.1 NIC naming

NICs are named `nic0 … nicN` (ordered fastest-last from the user's groups). PVE 9 can pin names to exactly this scheme (`pve-network-interface-pinning generate`); for PVE 8 the preview notes "replace with your actual names (`ip link`)". A mapping table in the UI lets users rename them (e.g. `eno1`, `enp65s0f0np0`) — optional, v1.1 (done: names are stored per NIC group in `nicGroups[].names`, so they follow their group when other groups change; [`src/model/nicNames.ts`](src/model/nicNames.ts) resolves them and the `network.nic-names` rule blocks duplicates and clashes with `bondN`/`vmbrN`/`lo`).

### 7.2 Role-assignment algorithm (deterministic)

1. Group NICs by speed; pair identical-speed NICs into bond candidates.
2. Decide bond mode: `802.3ad` if switch LACP (+ `redundantSwitches` for cross-switch MLAG), else `active-backup`.
3. Assign roles by priority:
   - **Corosync link0** → slowest dedicated NIC if ≥ 3 NICs, else VLAN on mgmt.
   - **Corosync link1** → a different physical path from link0 (other NIC/bond).
   - **Storage / Ceph** → fastest bond (or fastest NIC); Ceph public + cluster on separate VLANs/bonds when enough NICs.
   - **VM traffic + Management** → `vmbr0` on remaining bond (VLAN-aware if enabled).
   - **Migration** → fastest non-storage path (or VLAN on storage bond), set via `datacenter.cfg`.
4. Without 802.1Q, every role needs its own interface; unmet roles produce findings fed back to the rule engine.

Pre-built profiles cover the common cases and are covered by snapshot tests:

| NICs                | Layout                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1×any               | `vmbr0` on nic0, VLAN-aware; mgmt untagged, corosync/storage as VLANs (🔴 SPOF)                                      |
| 2× same             | `bond0` (nic0+nic1) → `vmbr0` VLAN-aware; corosync link0 on VLAN, link1 on mgmt                                      |
| 2×1G + 2×10G        | nic0 → corosync link0 (dedicated); nic1 → mgmt + corosync link1; `bond0`(10G) → `vmbr0` VM + storage/migration VLANs |
| 4×10G+              | `bond0` → `vmbr0` (mgmt+VM); `bond1` → storage/Ceph + migration; corosync link0/1 as VLANs on both bonds             |
| 2×1G + 4×25G (Ceph) | nic0/nic1 → corosync link0/link1; `bond0` → `vmbr0`; `bond1` → Ceph public+cluster (MTU 9000)                        |

### 7.3 Output template (example for 2×1G + 2×10G, LACP, VLAN-aware)

```
auto lo
iface lo inet loopback

iface nic0 inet manual
iface nic1 inet manual
iface nic2 inet manual
iface nic3 inet manual

# Corosync link0 – dedicated
auto nic0
iface nic0 inet static
        address 10.10.20.11/24

auto bond0
iface bond0 inet manual
        bond-slaves nic2 nic3
        bond-miimon 100
        bond-mode 802.3ad
        bond-xmit-hash-policy layer3+4

auto vmbr0
iface vmbr0 inet static
        address 10.10.10.11/24
        gateway 10.10.10.1
        bridge-ports bond0
        bridge-stp off
        bridge-fd 0
        bridge-vlan-aware yes
        bridge-vids 2-4094

# Storage VLAN 30
auto vmbr0.30
iface vmbr0.30 inet static
        address 10.10.30.11/24
        mtu 9000
```

The preview has a node selector (pve1…pveN, IPs increment), copy button, download-as-file, and inline comments explaining each block. Also generated: `datacenter.cfg` migration line, `pvecm create/add` commands with `--link0/--link1`, and (SDN) zone/VNet suggestions.

### 7.4 VLAN / addressing defaults (editable)

| Role                  | VLAN          | Subnet        |
| --------------------- | ------------- | ------------- |
| Management            | untagged / 10 | 10.10.10.0/24 |
| Corosync link0        | 20            | 10.10.20.0/24 |
| Corosync link1        | 21            | 10.10.21.0/24 |
| Storage / Ceph public | 30            | 10.10.30.0/24 |
| Ceph cluster          | 31            | 10.10.31.0/24 |
| Migration             | 40            | 10.10.40.0/24 |
| Backup                | 50            | 10.10.50.0/24 |
| VM networks           | 100+          | user-defined  |

---

## 8. Checklist Generator (`checklistGenerator.ts`)

> **Implemented in M6.** [`src/engine/checklistGenerator.ts`](src/engine/checklistGenerator.ts) declares ~45 steps in 10 phases with stable ids and `when` conditions; commands use the project's real hostnames and IPs. PVE 9 gets deb822 repo files and HA rules, PVE 8 one-line repos and HA groups. Ticks live in `checklistState`; progress counts only steps that currently apply. The Summary tab adds an HA-readiness verdict ([`src/engine/haReadiness.ts`](src/engine/haReadiness.ts)).

```ts
interface ChecklistStep {
  id: string; // stable → persisted checked state survives regeneration
  phase: 'prep' | 'install' | 'network' | 'cluster' | 'storage' | 'ha' | 'backup' | 'validate';
  title: string;
  detail: string;
  commands?: string[];
  when?: (c: ProjectConfig, d: Derived) => boolean;
}
```

Phases & sample steps (filtered by `when`):

1. **Prep** — firmware/BIOS updates; VT-x/AMD-V (+VT-d/IOMMU for GPU); HBA in IT mode (ZFS/Ceph); verify enterprise SSDs with PLP; cabling & switch port config (LACP/MLAG, VLAN trunks, MTU).
2. **Install** — Proxmox VE ISO, ZFS RAID1 boot (if chosen), hostname/FQDN, static IP.
3. **Repos & updates** — enterprise key _or_ disable enterprise + add `pve-no-subscription` (deb822 `.sources` on PVE 9), same for Ceph repo; `apt update && apt full-upgrade`.
4. **Network** — NIC pinning, deploy generated `interfaces`, `ifreload -a`, verify with `ip -br a`, MTU ping test (`ping -M do -s 8972`).
5. **Cluster** — NTP/chrony check, `pvecm create <name> --link0 … --link1 …`, `pvecm add`, `pvecm status`; QDevice: install `corosync-qnetd` on witness, `corosync-qdevice` on nodes, `pvecm qdevice setup <ip>`.
6. **Storage** — ZFS pools + replication jobs / `pveceph install`, `pveceph init --network`, MONs ×3, MGRs, OSDs, pools (`size 3/min_size 2`) / iSCSI + `multipath-tools` + shared LVM / NFS-SMB storage add.
7. **HA** — migration network in `datacenter.cfg`, HA rules/groups, test fencing by pulling a node.
8. **Backup** — PBS install, datastore, add PBS storage (fingerprint), backup jobs, prune/GC/verify jobs, remote sync; or Veeam PVE plugin + workers.
9. **Features** — GPU: IOMMU, `vfio` modules, resource mapping; nested: `options kvm_intel nested=1` / `kvm_amd nested=1`.
10. **Validate** — failover test, restore test, document.

UI: grouped by phase, progress bar, checkbox state persisted, copy-able commands, "reset progress".

---

## 9. Output Dashboard & Export

> **Implemented in M7.** Markdown export in [`src/engine/markdownExport.ts`](src/engine/markdownExport.ts) (deterministic, optional per-node configs); print/PDF via a print-only document ([`PrintDocument.tsx`](src/components/output/PrintDocument.tsx)) mounted on `beforeprint`, with an A4 `@page` stylesheet and light colours in print. Added in M7 on request: a **QDevice & 2-node HA guide** ([`src/engine/qdeviceGuide.ts`](src/engine/qdeviceGuide.ts), tab `#/output/qdevice`) and an optional `cluster.qdeviceAddress` field (defaults to empty, so older project files still load).

Tabs: **Summary · Network Matrix · Config Preview · Checklist · Export**

- **Summary** — cluster topology card (nodes, votes, quorum math e.g. "3 votes, tolerates 1 failure"), HA readiness verdict, storage/backup summary, findings list incl. "resolved" items (rules that passed).
- **Network Matrix** — table: Node NIC · Speed · Bond · Bridge · VLAN · Subnet · Traffic role · MTU. Plus a small SVG diagram (NICs → bonds → bridges → VLANs) — v1.1 if time is short.
- **Config Preview** — per node, syntax highlighted, copy/download.
- **Checklist** — interactive (§8).
- **Export**
  - Markdown (`markdownExporter.ts` reuses all generators → one `.md` with tables + fenced code).
  - JSON export/import (§4).
  - Print / Save as PDF: `print.css` hides nav/sidebar, forces light theme, expands all tabs into one long document, `break-inside: avoid` on tables and code blocks.

Downloads via `Blob` + `URL.createObjectURL` — works offline and on Pages.

---

## 10. GitHub Pages Deployment

- `vite.config.ts`: `base: './'`.
- Hash-based navigation only (§2) → no 404 on reload.
- `.github/workflows/deploy.yml`: trigger `push` to `main` + `workflow_dispatch`; `permissions: { contents: read, pages: write, id-token: write }`; `concurrency: pages`; jobs `build` (`actions/checkout`, `actions/setup-node` with Node LTS + npm cache, `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` with `path: dist`) → `deploy` (`actions/deploy-pages`, environment `github-pages`). Action major versions are pinned to the latest at implementation time.
- `README.md`: local dev (`npm i`, `npm run dev`, `npm test`, `npm run build`), and the 3-step Pages guide (push to GitHub → Settings → Pages → Source: **GitHub Actions** → push to `main`).

---

## 11. Milestones

| #   | Milestone           | Contents                                                                                                  | Done when                                                                   |
| --- | ------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| M1  | Scaffold            | Vite/TS/Tailwind, ESLint/Prettier, Vitest, `deploy.yml`, README, `git init`                               | `npm run build` + empty app deploys                                         |
| M2  | Model & store       | Zod schema, defaults, Zustand persist, migrations, JSON import/export                                     | Reload keeps state; bad JSON rejected with message                          |
| M3  | Wizard UI           | AppShell, step rail, 4 steps with conditional fields, hash nav                                            | All inputs editable on desktop & mobile                                     |
| M4  | Rule engine         | Registry, ~35 rules, health sidebar with score, "Fix" jump links, risk acceptance dialog + fingerprinting | Rule unit tests green; accepted risks invalidate on input change            |
| M5  | Network generator   | Planner, profiles, interfaces renderer, full-mesh/FRR output, matrix + preview tabs                       | Snapshot tests for 5 profiles + 3-node FRR mesh; output reviewed for syntax |
| M6  | Checklist & summary | Generator, interactive checklist, summary tab                                                             | Steps change with config; state persists                                    |
| M7  | Export & print      | Markdown export, print stylesheet                                                                         | `.md` renders cleanly; PDF looks tidy                                       |
| M8  | Polish              | Empty/edge states, a11y pass, sample projects ("3-node Ceph", "2-node + QDevice homelab")                 | Lighthouse a11y ≥ 95                                                        |

> **Done.** M1–M8 are implemented. M8 added sample projects ([`src/model/samples.ts`](src/model/samples.ts), snapshot-tested), a first-visit hint, a skip link, and an axe-core WCAG 2 AA pass with no violations in dark and light themes. Also pulled forward from v1.1: the **live SVG topology diagram** ([`src/engine/topology.ts`](src/engine/topology.ts) + [`TopologyDiagram.tsx`](src/components/topology/TopologyDiagram.tsx)), shown on every wizard step and in the summary.

Suggested later (v1.1+): ~~per-node heterogeneous hardware~~ (disks and NIC names), ~~custom NIC names~~, ~~SDN zone generator~~, ~~Ceph capacity calculator~~, ~~i18n (DE/EN)~~.

**v1.2 backlog** (requested 2026-12-18):

1. ~~**NIC role assignment per NIC**~~ (done; `network.portLayout`, Networking → Port assignment: per port a link, ports on one link form a bond with LACP or active-backup, traffic toggles per link, full-mesh ports; the `network.port-layout` rule reports missing ports, no VM bridge, mixed-speed bonds, LACP without switch support and a wrong mesh port count) — let the user choose which physical NIC (group/port) carries which traffic, overriding the automatic role assignment of §7.2.
2. ~~**Boot disks: "Hardware RAID / boot kit"**~~ (done) — a third boot-disk option for servers with a preconfigured RAID 1 boot device (e.g. BOSS cards); rules must treat it as redundant, but not as ZFS.
3. ~~**Samples show only recommended settings**~~ (done; SAN sample records its accepted risk) — every sample project should pass its own rules where possible (e.g. redundant switches enabled); any deliberate deviation must be explained in the sample description.
4. ~~**Redundant switches on by default**~~ (done) — `network.switch.redundant` defaults to `true`.
5. ~~**Identify interfaces on a freshly installed host**~~ (done; `lspci`, `/sys/class/net/*/device`, `ethtool -p` instead of `lshw`, which is not installed by default) — in the Networking step, show the commands to map physical ports to names on a base installation (`ip -br link`, `ethtool -P <if>` / `ethtool -p <if>` to blink the LED, `lshw -c network -businfo`, link state while plugging cables).
6. ~~**Runnable scripts in the config preview**~~ (done as a setup script per server in the plan's “Per server” stage, [`src/engine/setupScript.ts`](src/engine/setupScript.ts): repositories, /etc/hosts, /etc/network/interfaces and FRR on PVE 8; dry run with diffs by default, `--apply` with backups and a question before `ifreload -a`, `--upgrade`, `--yes`, `--force`; covered steps are marked; tests run it in a sandbox) — optionally offer per-node shell scripts that write the generated files and run the commands (with a dry-run/confirm step and backups of replaced files), instead of copy/paste only.
7. ~~**Usability for first-time Proxmox users**~~ (wizard done; mockup: claude.ai design canvas "StrataProx usability redesign". Questions as section titles, outcome chips from `components/wizard/outcomes.ts`, glossary tips via `ui/Term.tsx` / `t.common.glossary`, expert settings in `ui/Advanced.tsx` with a summary line, step rail shows results, health sidebar shows the current step first) (no long help texts):
   - Each step leads with 3–5 plain-language questions (how many servers, is HA needed, which switches exist); expert settings (interface names, SDN, per-node disks, mesh routing, bond modes) collapse under "Advanced" with a one-line summary of what is set.
   - Show consequences next to the control instead of explanations: short outcome chips such as "survives 1 node failure", "4.2 TB usable", "Corosync shares a link".
   - Terms like QDevice, Corosync, OSD, bond get a one-sentence tooltip (glossary), not paragraphs.
   - The health sidebar shows the issues of the current step first; everything else collapses.
8. ~~**Clearer deployment plan:**~~ (done; [`src/engine/deploymentPlan.ts`](src/engine/deploymentPlan.ts) splits the checklist into the stages, attaches each node's files, keeps ticks per node as `<step>@<node>` with the old node-less tick as fallback; old `#/output/<tab>` links map to the matching stage; Markdown/PDF export unchanged) replace the tabs by artefact type (summary, network, configs, checklist, guide) with one ordered path — Overview (diagram, key numbers, open issues) → Prepare (hardware, switches, cabling) → Per node (that node's files and commands in order, one node selector) → Cluster & storage → Verify. Checklist steps embed the files and commands they need; long files collapse to name + copy/download; fewer nested cards.
9. ~~**Precise Proxmox links:**~~ (done; anchors checked against PVE 9.3 / PBS 4.2, `tests/docsLinks.test.ts`) every rule, guide and checklist link points to the exact section (anchor) of the admin guide or wiki, not a chapter start or the docs home page (today: `chapter-pvecm.html`, `chapter-pveceph.html`, `chapter-pvesm.html`, `chapter-ha-manager.html`, `chapter-pvesr.html`, `chapter-vzdump.html`, `chapter-pvesdn.html`, `pbs.proxmox.com/docs/`). Verify each anchor against the live docs, and add a test that rejects docs links without an anchor.

> **v1.1 — i18n phase 3 (engine texts).** Every text-producing engine function takes a last `locale: Locale = 'en'` parameter and reads `MESSAGES[locale].engine.<ns>` (`checklist`, `qdevice`, `summary`, `topology`, `network`), importing from `i18n/messages.ts` (no React in the engine). The Markdown export calls the defaults and stays byte-identical (snapshots); the print document renders under `LocaleOverride` 'en'. Screens pass `useLocale()`; `useNetworkPlan` localises plan notes. Config files translate only `#` comment prose. Ids (checklist steps, phases, guide sections, topology elements) are language-independent; `localizedPhases(locale)` gives phase titles. The store keeps only the technical restore-failure reason; the UI words the message.

> **v1.1 — i18n phase 2 (rule texts).** Rule texts live in `src/i18n/{en,de}/rules/<file>.ts`, keyed by rule id (`label`, `title`, `detail`, branch keys); `Rule.label` is gone. `RuleContext.t` carries the texts of the evaluated language; `evaluate(config, acceptances, rules, locale = 'en')`, and `useEvaluation` passes the UI language. Fingerprints come from `severity` + `inputs` only, so an acceptance survives a language switch (tested). SDN problems carry a code and values (`SdnProblemText`) and are worded by `t.rules.network.sdnProblem`; their English sentence stays in the fingerprint. NIC name conflicts reuse `t.common.validationError`.

> **v1.1 — i18n DE/EN (done).** No dependency: typed catalogs in `src/i18n/{en,de}/*.ts`; German is typed `Translation<typeof en>`, so missing keys or wrong function signatures fail `tsc`, and `tests/i18n.test.ts` also catches empty or untranslated English prose. `useT()` reads the active language from a small external store (saved as `strataprox:locale`, default from `navigator.languages`) and `<html lang>` follows it. Schema/parser validation messages stay English (they also validate imports) and are translated for display by `t.common.validationError`. `t.common.num` gives German decimal commas outside code. Print/PDF renders under `LocaleOverride` 'en'; Markdown is English. Phase 1: wizard, sidebar chrome, dialogs, deployment-plan screens. Phase 2: health-check rule texts. Phase 3: checklist, QDevice guide, summary facts, topology labels, plan notes and config comments (the user wants generated configs translated too). Glossary in `src/i18n/README.md` follows the German Proxmox GUI.

> **v1.1 — Per-node hardware (done, scoped).** Nodes may differ in Ceph disks (`storage.ceph.nodes`, keyed by node number) and interface names (`network.nodeNicNames`, `[group][position]`); NIC count and speed stay shared. Capacity uses `maxData` = min over k < size of (sum of all but the k largest hosts) / (size − k): each host holds at most one copy per object, so uneven hosts strand raw capacity. Node loss is evaluated per node (largest first); OSD loss per node when nodes = copies. Per-node names flow into that node's interfaces, FRR config, SDN fabric steps and the mesh cabling plan. Rules: `ceph.uneven` (stranded capacity ≥ 5 % → warning; uneven sizes or mixed media → info); OSD-count, media and NIC-name rules now evaluate per node.

> **v1.1 — SDN zone generator (done).** With the Proxmox SDN stack selected, `network.sdn` describes one zone (VLAN on the VM bridge, VXLAN or EVPN over the management network with MTU − 50, or simple) and its VNets (ID, alias, VLAN tag/VNI, optional subnet, gateway, SNAT); older projects get a default VLAN zone. [`src/engine/sdnGenerator.ts`](src/engine/sdnGenerator.ts) renders `pvesh` commands (EVPN: frr-pythontools, controller, VRF VNI, exit nodes) shown in the Config preview, checklist and exports. Rules: `sdn.config` (duplicate IDs/tags, VLAN tag > 4094, gateway outside the subnet, overlapping VNet subnets — not overridable), `sdn.overlap` (VNet tag or subnet collides with host networks; routed zones without a gateway), `sdn.vlan-switch`, and a zone-specific `network.sdn` note.

> **v1.1 — Ceph capacity calculator (done).** `storage.ceph` (OSDs per node, disk size in TB, media, pool size 2/3, planned data) is added with a schema default, so older projects load unchanged without a version bump. [`src/engine/cephCapacity.ts`](src/engine/cephCapacity.ts) computes raw → usable (÷ copies) → safe capacity, the strictest of: the 80 % planning target; `0.85 × (n−1)/n` when more nodes than copies exist (re-creating a lost node's copies must stay below nearfull); `0.85 × (k−1)/k` when nodes = copies (a failed disk's data can only move to the other k−1 OSDs of the same host). New rules: `ceph.capacity` (warning above the safe value, critical above nearfull), `ceph.replicas` (size=2), `ceph.osd-count` (1 OSD per node), `ceph.media` (HDD); `ceph.network-speed` escalates NVMe on 10 GbE to a warning. Shown in the Storage step, Summary/exports, checklist (`--size/--min_size`) and topology.

**v1.3 plan** (proposed 2026-12-18, not started). Theme: from a plan on paper to a cluster that is known to work: check that it fits, read the real hardware, carry out and verify more of the plan by script. Proposed order:

1. **Test the setup scripts on a real host (QA, first).** Run a setup script on a Proxmox VE 9 test VM: dry run, `--apply`, run again (nothing changes), and the network question over SSH and console; repeat once on PVE 8. Fix what turns up before more scripts build on it. _Done when:_ findings are fixed and the run is noted here.
2. ~~**Does it fit? Compute sizing and HA headroom.**~~ (done; totals only, decision (c); `cluster.compute` with 0 = not specified, [`src/engine/computeSizing.ts`](src/engine/computeSizing.ts): reserves 4 GB for Proxmox VE, the ZFS ARC (10 %, max 16 GiB) and 4 GB per Ceph OSD + 2 GB MON/MGR on the first three nodes; the failure case removes the server with the most guest RAM; rules `compute.ram-fit`, `compute.ha-headroom` (warning above 90 %, critical above 100 %), `compute.vcpu-ratio` (info above 4 : 1, warning above 8 : 1, counted with one server down when HA is on); Ceph and homelab samples carry example numbers) One new question in Cluster & Compute: cores and RAM per server and the planned load (total vCPU and RAM, or a few VM groups). Outcome chips: "fits with 1 server down", "RAM 78 % after a failure", "vCPU 3 : 1". Host RAM reserved for Proxmox VE, ZFS ARC and Ceph OSDs (about 4–8 GB per OSD) is counted. Rules: `compute.ha-headroom` (load does not fit on n − 1 servers when HA is on → critical), `compute.ram-overcommit`, `compute.vcpu-ratio` (info above 4 : 1). Optional section, so older projects load unchanged. _Done when:_ the numbers show in the Cluster step, the overview and the exports, with rule tests.
3. ~~**Read the hardware from the server.**~~ (done as “Read from server…” in the ports question and the Ceph disks section, [`src/engine/inventory.ts`](src/engine/inventory.ts): one read-only command prints `nic`/`disk` lines from /sys, `ethtool` and `lsblk`; the dialog picks the server by host name, lists changes, matches and notes, and applies on request; ports follow the fastest supported speed and apply to all servers; node 1 sets default names and the default Ceph layout, other nodes get their own where they differ; free disks = no partitions, file system, LVM or mount; tests rebuild every sample from its servers’ output; still to do: run the command on a real host (item 1) and show it as a step in the plan) A read-only inventory command in Prepare (`ip -j link`, `ethtool` speeds, `lsblk -J`) whose output you paste back per server. It fills interface names, port count and speed, and Ceph disks per node, and lists differences from the plan instead of overwriting silently. _Done when:_ pasting the output of each sample's servers reproduces the sample, and bad input gives a clear message.
4. **Verify script.** A read-only check per server for the Verify stage: links up at the planned speed, bond members, jumbo-frame pings to the other servers, Corosync links, quorum, Ceph health, time sync, backup storage reachable. It prints pass/fail per line; the result can be pasted back to tick the matching Verify steps. _Done when:_ it runs in the sandbox test like the setup script and passes `bash -n` for every sample.
5. **Cluster & storage script.** The same dry-run/`--apply` model for the one-time cluster work, run on the first server: create the cluster, migration network, Ceph init/monitors/managers/pool (OSDs per disk with confirmation), HA rules, PBS storage. Joining stays a command per server (it asks for the root password). _Done when:_ dry run and sandboxed apply are tested; destructive steps (OSD create, zap) always ask, even with `--yes`.
6. **Exports follow the plan.** Markdown and PDF in the order Overview → Prepare → Per server → Cluster & storage → Verify, with each server's files and scripts. Plus "Download all files" as one ZIP (own small ZIP writer, no dependency). _Done when:_ snapshots are updated on purpose and the ZIP opens on macOS/Windows/Linux.
7. **Several projects and variants.** A project list in local storage (new, duplicate, rename, delete) and a side-by-side view of two variants' key numbers (e.g. Ceph vs ZFS replication: usable space, failures survived, warnings). _Done when:_ switching projects never loses data and the existing single project migrates into the list.
8. **Share as a link.** The project compressed into the URL hash (`CompressionStream`, base64url), so nothing is sent to a server; opening it asks before replacing anything ("Open as copy"). Risk acceptances included; checklist ticks left out. _Done when:_ the largest sample fits in a link that common chat tools accept, and a malformed link gives a clear message.

Open decisions for v1.3: (a) keep exports English-only or follow the UI language from item 6 on; (b) whether item 7 replaces the single-project top bar or adds a project menu; (c) ~~whether item 2 asks for a VM list or only totals~~ (totals only).

**v1.4 plan: existing servers** (decided 2026-12-18). Two modes, chosen at the start: _new infrastructure_ (planning or quoting hardware that does not exist yet; the wizard as it is) and _existing servers_ (the physical servers are there). Scope: fresh installs only, no running guests, so the plan may rewrite network and storage freely; a cluster in production (changing it step by step without downtime) is out of scope, but the collector already reads what that would need. Order:

1. ~~**Collector script.**~~ (done: [`src/engine/collectorScript.ts`](src/engine/collectorScript.ts) writes `/root/strataprox-<host>.json` or prints it with `--stdout`; [`collector.ts`](src/engine/collector.ts) reads it into `ServerFacts` ([`src/model/serverFacts.ts`](src/model/serverFacts.ts)), kept per server in the project as `servers`; [`serverImport.ts`](src/engine/serverImport.ts) matches the planned server by host name or number and compares and applies host names, domain, Proxmox VE version, management network, first address, gateway, DNS, CPU and RAM (smallest server), boot disks, ports, names and Ceph disks; it notes guests, an existing cluster or Ceph, and CPU virtualization that is off; the “Read from servers…” dialog takes files or a paste; not yet run on a real host) One read-only script per server that collects as much as possible into one JSON file (`strataprox-<host>.json`): vendor, model and serial number of server, board and disks; Proxmox VE version, CPU, RAM, UEFI, IOMMU; ports (speed, driver, MAC, firmware), bonds, bridges, VLANs, addresses, routes, `/etc/network/interfaces`, DNS, LLDP neighbours; disks, ZFS, LVM, `storage.cfg`, multipath, Ceph; cluster, Corosync, QDevice, HA; guests; repositories, subscription, time sync. It uses only what a Proxmox VE host has (bash, perl `JSON::PP`, `ip -j`, `lsblk -J`, `pvesh`), skips what is missing and times out slow commands. Replaces the “Read from server…” dialog (v1.3 item 3), keeping its comparison: load the files (drop or paste, several at once), see per server what changes, matches or is only a note, then apply. The collected facts per server are kept in the project. _Done when:_ a sandbox test runs the script with stubbed commands and the app reads its output; every sample can be rebuilt from its servers' files.
2. ~~**Mode choice and pre-filled wizard.**~~ (done: `meta.mode` 'new' | 'existing', default 'new' for older projects; the welcome banner offers both, and “Are the servers already there?” opens the Cluster step (new) and the Servers step (existing); the Servers step comes first only for existing servers and holds the collector panel, offers to plan as many servers as were read, and the rail shows “n of m read”; [`serverMarks`](src/engine/serverImport.ts) marks fields whose value came from the servers (“from server”) and shows what the servers report where the plan now differs; marks sit on fields and sections with a `field` id; not yet on segmented choices such as Ceph media) Start screen with the two modes; in _existing servers_ the collect step comes first, answers that came from a server are marked “from server”, and differences between plan and server stay visible.
3. ~~**Base installation step (skippable)**~~ (done: the Servers step asks whether Proxmox VE is installed; if not, it lists the installer values per server and writes an `answer-<host>.toml` per server for the automated installer ([`src/engine/answerFile.ts`](src/engine/answerFile.ts)) with the commands to build one ISO each; the root password hash and the boot disks are left for the user to fill in, so the file does not validate until a person chose the disks; keyboard, country, time zone and root mail are kept as `install`; the plan leaves out the installation when it is done or a read server has Proxmox VE, the repository step per server that already uses the planned repository, and cluster formation when every read server is in the planned cluster, and says so in each stage; not yet tried with a real installer ISO) Base installation step for servers without Proxmox VE yet (ISO, boot disks, host names, management addresses), and a deployment plan that leaves out what is already done (installation, repositories, cluster when it exists).

**v1.5 plan** (decided 2026-12-18, not started). Theme: from servers read once to a cluster that is set up and checked from the same place. It takes over the open v1.3 items (1, 4–8) and fixes the weak spot of v1.4: every server is read on its own and its file copied back by hand. Proposed order:

1. **Try it on real hardware (QA, first).** Run the collector on a Proxmox VE 9 host and a plain Debian/installer environment, build an ISO from an answer file and install a test VM with it, then run the setup script (dry run, `--apply`, again with no changes); once on PVE 8. Fix what turns up. _Done when:_ findings are fixed and the runs are noted here (takes over v1.3 item 1).
2. ~~**Read all servers in one run.**~~ (done: `--cluster` takes the other members and their addresses from `pvesh get /cluster/status`, `--hosts` takes names, addresses or user@host; the script sends itself with `ssh … bash -s -- --stdout` and writes `/root/strataprox-<cluster or host>-all.json`; an unreachable server is listed with the last line ssh printed and shows as its own card in the app; the sandbox runs both modes with a fake ssh; not yet run on real servers) `strataprox-collect.sh --hosts pve2,pve3` (or `--cluster`, which takes the members from `pvecm`) reads the local server and then each listed one over SSH, sending the same script over `ssh root@host bash -s` and nothing else; one file `strataprox-<cluster or first host>.json` holds all of them (`{strataprox:'collector-bundle', servers:[…]}`). A host that cannot be reached is listed with its error and does not stop the rest. Uses the SSH keys that are there (a cluster has them; before clustering it asks once per host, or the user uses an agent); never stores a password. The app reads a bundle like several files. _Done when:_ the sandbox runs a bundle with one host failing, and the app loads it into three cards.
3. ~~**Check by reading again (verify).**~~ (done: `--peers addr[:mtu],…` pings each address unfragmented from every server, skipping its own, and passes on to the servers read over SSH; the read now keeps interfaces, quorum, online members, Corosync links, Ceph health, time sync and storage status as `live` ([`src/model/serverFacts.ts`](src/model/serverFacts.ts)); [`verifyServers.ts`](src/engine/verifyServers.ts) checks addresses on the planned interfaces, ports and bonds at the planned speed, jumbo MTU and pings, time, repository, PBS storage, cluster and Ceph; the Verify stage builds the command with every planned address, loads the read without changing the plan, lists what passes and fails, and ticks the steps it proves (network per server, time, repository, cluster, PBS); jumbo frames count only with pings; tests check every sample set up as planned; not yet run on real servers) The collector gets read-only checks the plan needs: `--peers` pings each planned address with the planned MTU (`ping -M do`), plus quorum, Corosync links, Ceph health, time sync and backup storage status. Loading a later read into the app compares it with the plan (links up at the planned speed, bonds and members, addresses, VLANs, repository, cluster, Ceph) and ticks the Verify steps that pass, listing what does not. One script for reading and checking instead of a separate verify script (replaces v1.3 item 4). _Done when:_ a sandbox read of an applied plan ticks every Verify step and a broken bond is reported.
4. ~~**Cluster & storage script** (v1.3 item 5).~~ (done: [`src/engine/clusterScript.ts`](src/engine/clusterScript.ts) writes `strataprox-cluster.sh` for the first server: creates the cluster with its Corosync links, sets the migration network and HA shutdown policy with `pvesh set /cluster/options`, lists the `pvecm add` command for each server not yet in the cluster and stops; run again, it pings the Ceph addresses of the other servers (stops if the network or mesh fabric is not up), installs Ceph per server over SSH, runs init, a monitor on the first three servers and a manager, then OSDs on the disks the collector read as free (planned type and count, found again by serial number, skipped when they now hold data, asked for one by one) and the pool; a run with everything in place changes nothing; QDevice, HA resources, replication, shared and backup storage stay manual; a sandbox with a fake cluster tests dry run, apply, the second run, a disk with data, a renamed disk, the Ceph network check and another cluster's name; every OSD is asked for, with no option to skip the question; not yet run on real servers) The dry-run/`--apply` model for the one-time cluster work, run on the first server: create the cluster, migration network, Ceph init/monitors/managers/pool, OSDs per disk with confirmation (only disks the collector saw as free), HA rules, PBS storage. Joining stays a command per server (it asks for the root password). _Done when:_ dry run and sandboxed apply are tested and OSD creation refuses a disk with data.
5. ~~**Exports follow the plan** (v1.3 item 6).~~ (done: the Markdown ([`src/engine/markdownExport.ts`](src/engine/markdownExport.ts)) and the PDF ([`PrintDocument`](src/components/output/PrintDocument.tsx)) follow the stages of the deployment plan — overview with summary, review, network and QDevice guide, then prepare, per server (setup script and steps), cluster & storage (cluster script and steps), verify (check command and steps) — with ticks, commands and files; the export panel chooses the language (UI language by default) and whether files are included, for both; “Download all files” ([`src/engine/exportBundle.ts`](src/engine/exportBundle.ts)) writes one folder per stage and server with the scripts (executable), answer files and config files, plus README.md, the collector and the project file, through a small stored-ZIP writer ([`src/lib/zip.ts`](src/lib/zip.ts)); tested with `unzip`, and checked with macOS `ditto` and Python's `zipfile`; not yet opened on Windows) Markdown and PDF in plan order with each server's files, scripts and answer files, plus “Download all files” as one ZIP (own small writer). _Done when:_ snapshots are updated on purpose and the ZIP opens on macOS, Windows and Linux.
6. ~~**Several projects and variants** (v1.3 item 7).~~ (done: [`src/store/projectLibrary.ts`](src/store/projectLibrary.ts) keeps an index of projects; the open one stays in the project store under its old key, the others as project files under their own keys, so a single saved project becomes the first entry without moving; a switch saves the open project first and checks the other one (migration and validation, as an import) before replacing anything, and changes nothing if either fails; a broken index is rebuilt from the saved projects without guessing which copy is the open one; the project menu in the top bar lists, opens, creates, duplicates as a variant and deletes projects (never the last); import and samples now add a project instead of replacing the open one (an untouched project is still replaced by a sample); the comparison ([`src/engine/compareProjects.ts`](src/engine/compareProjects.ts), `#/compare`) shows health, plan progress and the summary facts of two projects side by side, marks the rows that differ, can show only those, and opens either project; projects live in this browser only; other open tabs follow every change and switch through the browser's `storage` event, so a second tab never writes an older or another project over the open one) A project list in local storage (new, duplicate, rename, delete) and a side-by-side view of two variants' key numbers. _Done when:_ switching never loses data and the single project migrates into the list.
7. ~~**Share as a link** (v1.3 item 8).~~ (done: [`src/lib/shareLink.ts`](src/lib/shareLink.ts) puts the project file, deflate-compressed and base64url-encoded, into `#/open/1.<data>`; nothing is sent anywhere; the export panel has a “Share as a link” card with copy button, length and a warning above 2,000 characters; the data read from servers is left out unless switched on; opening a link shows what it holds and adds it as a new project only when asked, through the same migration and validation as an import; a cut-off or changed link, one from a newer version, or one that is not a project each get their own message and change nothing; every sample's whole link is under 2,000 characters, the largest about 1,400) The project compressed into the URL hash, nothing sent to a server; opening asks before replacing anything. Collected server facts are left out unless chosen (they hold serial numbers and addresses). _Done when:_ the largest sample fits in a link that common chat tools accept, and a malformed link gives a clear message.

Open decisions for v1.5: (a) ~~item 2 over SSH from one server, or keep one run per server~~ (over SSH, decided 2026-12-18); (b) ~~item 3 as part of the collector or a separate verify script~~ (in the collector, decided 2026-12-18); (c) ~~exports English-only or in the UI language~~ (UI language, with English selectable in the export panel; decided 2026-12-18); (d) ~~item 6 as a project menu in the top bar or a project list page~~ (top bar menu; the variant comparison opens from it as its own view; decided 2026-12-18). All decided.

Also done in v1.5, not planned: **the topology diagram, redrawn** ([`src/engine/topology.ts`](src/engine/topology.ts), [`TopologyDiagram.tsx`](src/components/topology/TopologyDiagram.tsx)) after a prototype by the user. Switches on top, one straight lane per bond or port with what it carries, server cards whose ports rise to their lanes, Ceph with each server's OSDs, mesh cabling below; laid out for the width it gets (narrow in the wizard column). The legend filters by traffic, and pointing at a lane highlights that link. “Switch A/B fails” simulates a switch failure ([`src/engine/switchFailure.ts`](src/engine/switchFailure.ts)) from a cabling rule the plan now prescribes in the switch step (bond members alternate between the switches, the two Corosync rings go to different switches).

**v1.6 plan** (decided 2026-12-18, not started). Theme: the site around the servers — switches, cables and failures — planned, exported and tested. v1.5 made the cluster itself scriptable and checkable. What is left to plan by hand is everything around it: which switch port gets which cable and VLAN, what to order, and whether the cluster really survives what the diagram says it does. Proposed order:

1. **Try it on real hardware (QA, first).** Carried over from v1.5 item 1, unchanged: collector, answer-file ISO, setup script and cluster script on a Proxmox VE 9 host (once on PVE 8), plus the collector over SSH (`--hosts`, `--cluster`, `--peers`). _Done when:_ findings are fixed and the runs are noted here.
2. ~~**Switch port plan.**~~ (done: [`src/engine/switchPortPlan.ts`](src/engine/switchPortPlan.ts) lists one row per cable from a server to a switch, following the cabling rule: server, the server's own port name, link, LACP group (one per bond, spanning both switches), speed, untagged VLAN (“native” when the plan gives none, as for management by default), tagged VLANs (the VM VLANs of an SDN VLAN zone too), MTU and a port description; mesh ports are left out. The Prepare stage's switch step shows it as a “Port plan” table per switch, with `switch-ports.csv` (RFC 4180, in the ZIP too); the Markdown has it as a text block. `network.switch.portsPerSwitch` (optional, 0 = not specified) feeds the outcome chip and the critical rule `network.switch-ports`) Per switch, one row per cable: server, NIC, bond/LAG, untagged and tagged VLANs, MTU, port description, built from the cabling rule. Shown in the Prepare stage, downloadable as CSV and in the ZIP; the number of ports needed per switch and speed, with a warning when an optional “ports per switch” is too small. _Done when:_ every sample's port plan matches its network plan and the cabling table (test), and the CSV opens cleanly in a spreadsheet.
3. ~~**Bill of materials.**~~ (done: [`src/engine/billOfMaterials.ts`](src/engine/billOfMaterials.ts) counts servers, NIC ports per speed, boot devices, Ceph OSDs by kind and size, switches (with peer link when redundant), one switch cable per port-plan row by speed (copper up to 2.5 GbE, 10 GbE as Cat 6A/DAC/fibre, faster as DAC/fibre), mesh cables, FC ports, and the QDevice, PBS, Veeam, offsite and SAN/NAS machines, each with its reason. A "What to order" card in the overview (printed in the PDF), a table in the Markdown overview, `bill-of-materials.csv` in the ZIP and as a download. Counts only, no prices or models; the plan doesn't know connector types, so 10 GbE stays open) What to order for the plan: cables per speed and kind (DAC, fibre with transceivers, copper), mesh cables, switch ports, NICs per server, boot and OSD disks. In the overview and the exports, as counts with a short reason per line. _Done when:_ counts are tested against the samples (e.g. the 3-node mesh needs 3 DACs).
4. ~~**More failure simulations.**~~ (done: [`src/engine/failures.ts`](src/engine/failures.ts) adds a server failing (quorum from the votes; HA headroom from the compute sizing; Ceph serving degraded, recovering with the fill level of the others, or stopping below min_size; monitors; ZFS replicas), a disk failing (an OSD, recovering across servers or, with as many servers as copies, onto the same server's other disks; else the boot disk by its layout), one cable of each bond (by bond mode) and one mesh cable (rerouted by FRR, cut with static routes or the broadcast bond). The diagram offers them next to the switch buttons, for the server whose loss hurts most, and marks the server card, its cables and OSD cell, the bond port or the mesh cable. A lost part is never rated better than degraded) The same report as for a switch, for: a server fails (quorum, HA headroom from the compute sizing, Ceph still serving with size/min_size, how full the others get while recovering), one disk/OSD fails, one cable of a bond, one mesh cable. _Done when:_ each case is computed in the engine with tests, and the diagram marks what it cuts off.
5. ~~**Failover tests in the Verify stage.**~~ (done: [`src/engine/failoverTests.ts`](src/engine/failoverTests.ts) turns every failure the simulation offers into a test step with its own tick, in place of the two generic link/node steps: what to do, “Expect:” with the simulation's own report, what to watch (Corosync only in a cluster, both links only with two rings, `ha-manager` only with HA, `ceph` only with Ceph, the bond's `/proc` file, FRR's view and a ping to the peer's mesh address) from a server that stays up or from the BMC console when management goes down, and how to recover. Failures that are an outage by design are left out: they are planning findings, not tests) Guided manual tests derived from the simulations: pull Switch A's cables and expect Corosync on link1 and the bonds on one port; shut a server down and expect HA to restart its guests; each with what to watch (`pvecm status`, `ha-manager status`, `ceph -s`) and a tick. _Done when:_ the tests follow the plan (no Corosync ring test without two rings, no Ceph test without Ceph).
6. ~~**The diagram in the exports.**~~ (done: [`src/engine/topologySvg.ts`](src/engine/topologySvg.ts) renders the live diagram's layout as a standalone SVG in fixed light colours, with no classes, scripts or external fonts, and the caption and legend as text under the drawing. The PDF's overview prints it in place of the interactive diagram (at most 22 cm high, so it stays on one page; large clusters draw 3 servers and a “more” card), and the ZIP has it as `topology.svg`) The topology as SVG in the PDF (overview) and as `topology.svg` in the ZIP, in light colours for print, with the legend as text. _Done when:_ the PDF shows it on one page for 1–8 servers and the SVG opens in a browser and an office suite.
7. ~~**Works offline.**~~ (done: the build plugin [`vite/offline.ts`](vite/offline.ts) writes `sw.js` from [`src/lib/serviceWorker.ts`](src/lib/serviceWorker.ts) with every built and public file and a version hashed from them and the worker's own code. Pages come from the network first and fall back to the cached `index.html`; the build's files come from the cache (ignoring `Vary`, which a module script's `Origin` header would otherwise miss); old caches are deleted on activation. Only same-origin GET requests are touched. `manifest.webmanifest` with the icons makes it installable; only production builds register the worker. Checked with the preview server stopped: a reload opened the app) A small service worker and web manifest, so the app opens without a network on site and can be installed. No data leaves the browser, as before. _Done when:_ a reload with the network off opens the last version, and a new deploy is picked up on the next visit.

Decisions for v1.6 (2026-12-18): (a) item 2 stays vendor-neutral, no switch config snippets; (b) item 3 gives counts only, no prices; (c) failure simulations (item 4) before the failover tests (item 5), which reuse them; (d) item 7 stays in.

**v1.7 plan: day 2** (decided 2026-12-18, not started). Theme: a verified cluster is not yet one to put guests on. v1.6 ends at “the cluster survives what the diagram says”; what is still done by hand, and often forgotten, is making it safe to run: who may reach it, who may log in, whether backups run and are kept long enough, and who hears about it when something fails. v1.7 plans these the same way as the rest: from the project, with generated files and commands, rules that flag gaps, and steps with ticks. Changes to a cluster in production (adding a server, upgrades) stay out, as in v1.4. Proposed order:

1. **Try it on real hardware (QA, first).** Carried over from v1.6 item 1, unchanged, plus the v1.6 results: the failover tests on the test cluster, the PDF with the diagram, the offline app and its installation on the live site. _Done when:_ findings are fixed and the runs are noted here.
2. ✅ **An “Operate” stage.** A sixth stage after Verify for what makes the cluster safe to run, which items 3–6 fill: one-time steps (switch the firewall on, create the admin users, check the first backup) and recurring ones (updates monthly, restore test quarterly, read the PBS verify results), each with its interval. The wizard's fourth step becomes “Backup & operation” in full: the questions of items 3–6 live there. _Done when:_ the stage appears in the plan, the Markdown, the PDF and the ZIP (`5-operate/`), and older projects load with sensible defaults.
   _Done (2026-12-18):_ stage 6 “Operate” with seven routines that follow the design (updates one server at a time with maintenance mode and `noout`, backup check, restore test, Ceph health with the safe fill level, disk health, room for a failed server, support status), each with an interval badge. The wizard asks how often updates and restore tests happen (`operations`, defaulted on load). The one-time steps (firewall on, admin users, first backup) come with items 3–5. The ZIP folder `5-operate/` appears once a step carries files.
3. ✅ **Firewall plan.** From the plan: an IP set per network (management, cluster servers, Ceph, migration, backup) and an “admin sources” IP set the user fills (default: the management subnet), then `cluster.fw` and a `host.fw` per server: web UI 8006 and SSH 22 from the admin sources only, Corosync (UDP 5405–5412) between the servers on its links, Ceph (3300, 6789, 6800–7300) on the Ceph networks, migration (60000–60050), the QDevice (5403), PBS (8007) and the VM bridges left alone. Written with `enable: 0`; a guided step switches it on with a console open (`pve-firewall compile`, then `status`) and says how to undo it. _Done when:_ the rules follow the plan (no Ceph rules without Ceph, Corosync only on its links), every planned connection is allowed (tested against the network plan), and `pve-firewall compile` accepts them on a test host.
   _Done (2026-12-18):_ `cluster.fw` (step “Write the firewall rules, switched off”, new phase Security in the cluster stage) with IP sets `management` (the admin sources, wizard step 4; empty = management subnet), `nodes`, `corosync`, `migration`, `ceph` and explicit rules; VXLAN/EVPN zones add UDP 4789 and BGP 179. The Operate stage gets the one-time step “Switch the firewall on” (console open, `compile`, `pvesh set /cluster/firewall/options --enable 1`, `status`, test, and the way back). Changed from the plan: no `host.fw` (datacenter rules apply to every server and `host.fw` defaults to enabled); no backup IP set, QDevice 5403 or PBS 8007 rules, since the servers only connect out to them and `policy_out` stays ACCEPT; those ports belong on the QDevice and PBS hosts. Still open: `pve-firewall compile` on a test host (QA, item 1).
4. ✅ **Users, 2FA and API tokens.** An admin group with the Administrator role, one named admin user per person in the `pve` realm (or the user's LDAP/AD realm), TOTP or WebAuthn for each, `root@pam` kept for the console only; API tokens with the least privileges for what the plan uses (e.g. a PBS user for the backup storage). `pveum` commands with the names as placeholders; no password is ever written. _Done when:_ the commands run on a test host and a rule warns when nobody but root is planned.
   _Done (2026-12-18):_ wizard step 4 asks for the admin users and their realm (`security.admins`, `security.realm`; `pam` refused). Two steps in the Security phase, before the firewall: “Create the admin users” (group `admins` with Administrator on `/`, `pveum user add` per person, `pveum passwd` which asks; a directory realm only adds the accounts) and “Add a second factor” (TOTP/WebAuthn per admin and root, WebAuthn settings, `pvesh get /access/tfa`). The PBS connection now uses a token `pve@pbs!cluster` with DatastoreBackup on the datastore only. Rule `operations.only-root` (warning) while no admin is named; the samples name two. Changed from the plan: the users are set up in the cluster stage, not as a one-time Operate step, so they exist before the firewall goes on. Still open: running the commands on a test host (QA, item 1).
5. ✅ **Backup jobs and datastore size.** The wizard asks when backups run, the retention (keep-last/daily/weekly/monthly/yearly, with a recommended default) and, optionally, the daily change rate. Out come the backup job (`pvesh create /cluster/backup`, snapshot mode, all guests or a pool), and on the PBS: prune, garbage collection and verify jobs, an encryption key step, and the sync job to the offsite copy. The datastore size is estimated from the planned data, change rate and retention, with the assumptions shown, and a rule compares it with the PBS disk when given. _Done when:_ the commands match the PBS 4 / PVE 9 syntax (checked on a test host), the estimate is tested against hand-worked examples, and a too-short retention or a missing offsite copy is flagged.
   _Done (2026-12-18):_ wizard step 4 (with PBS) asks the backup time (calendar event, default 21:00), the retention (keep-last/daily/weekly/monthly/yearly, default 0/14/4/6/1, with “21 backups, 12 months back”), encryption (on by default), and for the estimate the data to back up (else Ceph’s planned data), the change per day (2 %) and the PBS datastore size. Steps: install PBS with the size estimate, connect it, the encryption key (`pvesm set … --encryption-key autogen`, paper key), the backup job (`pvesh create /cluster/backup`, all guests, snapshot mode), prune/GC/verify jobs on the PBS, and the offsite copy pulling with a read-only token and the same retention. Estimate (`src/engine/backupSize.ts`): the full copy plus, per kept backup, `1 − (1 − r)^gap` of the data, ÷ 0.8 for free space; an upper estimate, tested against hand-worked examples. Rules `backup.short-retention` (under 30 days, or nothing pruned) and `backup.datastore-size` (warning when tight, critical when the backups do not fit); the missing offsite copy was already flagged. Still open on a test host (QA, item 1): the `verify-job create` options, `pvesm --encryption-key autogen` and the role the offsite token needs (DatastoreReader), which the docs do not spell out.
6. ✅ **Notifications.** Who is told, and how: an SMTP target (or Gotify, or a webhook) and matchers for failed backups, fencing, replication errors and pending updates, written as `notifications.cfg` with the secrets as placeholders, plus the Ceph health alerts that the Proxmox notification system does not cover (the Ceph `alerts` manager module). _Done when:_ a test notification arrives on a test host, and a rule warns when nothing would be told about a failed backup or a fenced server.
   _Done (2026-12-18):_ wizard step 4 asks “Who hears about failures?” (mail, Gotify, webhook or not now; the recipient address; pending updates on or off). Step “Set up the notifications” in the new phase Notifications: a target `strataprox` and matchers `strataprox-errors` (`match-field exact:type=vzdump,fencing,replication`, `match-severity error`) and `strataprox-updates` (`package-updates`) as entries for `/etc/pve/notifications.cfg`, the password or token as a placeholder for `/etc/pve/priv/notifications.cfg`, and a test message. A webhook is created in the GUI (its body format is not documented for the file), so only its matchers are written. With Ceph and mail: the Ceph `alerts` module (SSL on 465 only, no STARTTLS) and `ceph alerts send`. Rules `operations.no-alerts` (warning) and `operations.ceph-alerts` (info, Ceph with Gotify/webhook). Still open on a test host (QA, item 1): a test notification arriving, and `pvesh create /cluster/notifications/targets/<name>/test`, which the docs do not show.

Decisions for v1.7 (2026-12-18): (a) theme “day 2: run it safely”; growth and changes in production stay out; (b) the firewall rules are generated but written switched off, with a guided switch-on step (lockout risk); (c) backups get jobs and a datastore size estimate; (d) notifications only, no metric server.

Open for later (2026-12-18, from the user; planned as v1.8 item 2): **SDN zone & VNets.** With “Proxmox SDN” selected the wizard only describes guest networks, but the main point of SDN is to define the VLANs once, cluster-wide, and have them pushed to every server. SDN should probably be the preferred choice over plain bridges/bonds as soon as there is a cluster. To look into: the wording and the default for clusters, and what it changes in the generated network files and steps.

✅ Done (2026-12-18, from the user): **German “du” instead of “Sie”.** All German texts address the reader informally: “du/dein/dir” instead of “Sie/Ihr/Ihnen”, with the verb forms changed to match (e.g. “Geben Sie … ein” → “Gib … ein”). Most step texts use the infinitive (“Die Namen eintragen”) and stay as they are. Changed 28 places in the German catalogs; three “Sie” that mean “it/they” stay. The style rule in `src/i18n/README.md` now says “du”.

Open for v1.7: (e) ~~whether the cluster script also applies items 3–6~~ (decided 2026-12-18: partly, see v1.8 item 3) (dry run / `--apply` as before), or they stay commands in the Operate stage. _Proposed: the cluster script writes the firewall files (switched off), users and notification targets; backup jobs and switching the firewall on stay steps._

---

**v1.8 plan: change it safely** (decided 2026-12-18, not started). Theme: day 3. Up to v1.7 the app plans a cluster from bare servers to safe operation, and changes to a cluster in production were left out on purpose (v1.4, v1.7). v1.8 takes them on: adding, removing and replacing servers and disks, and upgrades, each as a guided plan with checks before and after, for a cluster that has guests running. The project stays the description of the cluster: a change is planned by editing a copy of the project into the target state, and the app works out the steps from the difference and from the servers as read. Proposed order:

1. **Try it on real hardware (QA, first).** Carried over from v1.6/v1.7 item 1: collector, answer-file ISO, setup script and cluster script on Proxmox VE 9 (once on PVE 8), plus the v1.7 checks: `pve-firewall compile` on the generated `cluster.fw`, the `pveum` commands, `pvesh get /access/tfa`, `verify-job create` options, `pvesm set … --encryption-key autogen`, the offsite token's role, and a test notification arriving. _Done when:_ findings are fixed and the runs are noted here.
2. ✅ **SDN by default for clusters** (the user's point, 2026-12-18). The Proxmox SDN defines the guest VLANs once, for the whole cluster, and writes them to every server; that, not only guest networks, is its main use. New cluster projects start with the SDN stack; every guest VLAN becomes a VNet of a VLAN zone on the VM bridge; the wizard explains the cluster-wide benefit, and plain Linux bridges stay the default for a single server and a choice for clusters. The setup script stops writing guest VLANs into `/etc/network/interfaces` when SDN carries them; the switch port plan and the topology take the tagged VLANs from the VNets. _Done when:_ the cluster samples use SDN and pass their rules, older projects keep their stack, and the generated SDN commands apply on a test cluster.
   _Done (2026-12-18):_ new projects (3 servers) start with the SDN stack and a VLAN zone whose VNet is the guest VLAN (`guestVnet`: tag and subnet of `vlans.vm`); switching to SDN with no VNets seeds the same VNet. The Network stack cards say what each does (guest VLANs per server vs. once for the cluster) and carry “Recommended for a cluster” / “for one server”. Rule `network.sdn-for-cluster` (info) for a cluster on Linux bridges. The single-host sample stays on Linux bridges; the four cluster samples now plan SDN and pass their rules (the `network.sdn` info is a fourth recommendation). The network note says the guest VLANs are the VNets, not set up in the file; the topology's guest lane shows the VNet tags (“SDN VLAN 100, 200”); the port plan already tagged them. Older projects keep their stack. Deviation: `/etc/network/interfaces` is unchanged — it never listed guest VLANs one by one, only the VLAN-aware bridge (`bridge-vids 2-4094`), which an SDN VLAN zone uses as it is. Still open (QA, item 1): applying the SDN commands on a test cluster.
3. ✅ **The cluster script writes the day-2 setup** (decision (e) of v1.7). As before with a dry run and `--apply`: the firewall file switched off, the `admins` group and the admin users without passwords (`pveum passwd` stays a step), and the notification target and matchers (the secrets stay a step). Switching the firewall on, 2FA, the encryption key and the backup job stay guided steps. _Done when:_ a second run changes nothing and the steps it covers are marked as scripted.
   _Done (2026-12-18):_ [`clusterScript.ts`](src/engine/clusterScript.ts) gains three sections after the joins: _Firewall_ writes `cluster.fw` (`enable: 0`) with `put`, which never writes over a file that differs but shows the diff and keeps it; _Admin users_ creates the `admins` group, its Administrator ACL on `/` and each planned user, checked against the JSON of `pveum group/acl/user list`; _Notifications_ (mail only) appends the target and matchers to `/etc/pve/notifications.cfg` unless `smtp: strataprox` is already there, and never writes the priv file. Secrets are listed at the end as “Still to do by you” (`pveum passwd` per pve-realm user, the SMTP password in the GUI), via an EXIT trap so they also show when the script stops early. Gotify and webhook stay steps (the target needs its token or is made in the GUI). `security.firewall`, `security.admins` and `alerts.target` (mail) are marked “Script”. The sandbox gains a `pveum` stub; tests: a run writes the files and users, a second run changes nothing, a differing firewall file is kept, an existing notifications.cfg is added to. Still open on a test host (QA, item 1): the real `pveum … list --output-format json` field names (`groupid`, `ugid`, `roleid`, `userid`) and that appending to notifications.cfg is picked up without a reload.
4. ✅ **Changes from the project.** A “Plan a change” action makes a copy of the project as the target, and a change view lists what differs (servers added or removed, disks, network, storage, versions) and builds a change plan in the stages Before → Change → After: before, the collector checks the cluster is healthy (quorum, Ceph HEALTH_OK, recent backups, no HA errors); after, it verifies the target as in the Verify stage, and the target becomes the project. Destructive steps (OSD removal, `pvecm delnode`) are never scripted; they are steps with an explicit check first. _Done when:_ a change between two sample variants produces the right plan and the target replaces the project only on request.
   _Done (2026-12-18):_ `change` in the project data ([`schema.ts`](src/model/schema.ts) `ChangeSchema`: name, start, and `before`, the config as the cluster runs). The project menu's “Plan a change…” opens `#/change` ([`ChangeView`](src/components/change/ChangeView.tsx)): name the change and start it; while it is open a banner in the wizard says it edits the target. [`changePlan.ts`](src/engine/changePlan.ts) compares before and target: servers added (join with its Corosync links, Ceph install, a monitor while there are fewer than three, its OSDs) and removed (HA maintenance mode, OSDs out, wait for HEALTH_OK, destroy, monitor, `pvecm delnode`, leftovers), a single server becoming a cluster, OSDs more, fewer or replaced per server, a major upgrade (`pve8to9 --full`), and every changed step of the HA, backup, security and notification phases as “Update: …” with only the lines that are new (and those no longer planned as comments; files whole). Network, storage, cluster name, QDevice and downgrades are listed, not planned. Before: no guest without a backup job (`pvesh get /cluster/backup-info/not-backed-up`), healthy cluster; After: healthy again, the Verify check, finish. Ticks live under `change.` keys and go when the change ends. Finish keeps the target as the project and the state before as its own project “<name> (before <change>)”; cancel puts the project back. The share link carries an open change too. Items 5–8 deepen the change steps (backfill throttling, firewall/HA follow-ups, the full upgrade order, replacements). Still open (QA, item 1): the remove sequence and the not-backed-up call on a test cluster.
5. ✅ **Add a server.** Install (answer file), setup script, `pvecm add`, Ceph monitor/OSDs with throttled backfill (`osd_max_backfills`, watched with `ceph -s`), the firewall's `nodes` IP set and the HA rules extended, the port plan and bill of materials for the new server, and the rules re-run for the new size (votes, QDevice no longer needed or needed, Ceph self-healing from 4 servers). _Done when:_ 3 → 4 servers produces a plan whose after-check passes on a test cluster.
   _Done (2026-12-18):_ in [`changePlan.ts`](src/engine/changePlan.ts) each new server gets “Prepare <host>” (its own rows of the switch port plan as a listing, the answer file and setup script) and “Join <host> to the cluster” (`pvecm add` with its Corosync links). Ceph for all new servers in one step: `ceph osd set norebalance`, per server `pveceph install`, a monitor while there are fewer than three, its OSDs; then `osd_mclock_profile high_client_ops`, `unset norebalance`, `ceph -s` until HEALTH_OK, and `ceph config rm osd osd_mclock_profile`. The QDevice is now planned too: a QDevice must be removed before servers join or leave (Proxmox VE docs), so “Remove the QDevice for now” comes before the joins and “Set the QDevice up again” (corosync-qdevice on every server, `pvecm qdevice setup`) after; a target without QDevice removes it for good. The firewall's `nodes` IP set and changed HA steps come as “Update: …” steps (item 4). The change view lists what to order (bill of materials, target minus cluster) and what the architecture review says about the target: new findings (e.g. an even server count without QDevice) and those no longer reported (e.g. 3-node Ceph cannot self-heal). Steps run in a safe order: upgrade, QDevice off, cluster, joins, Ceph, removals, disks, QDevice on, updates. Deviation: `osd_max_backfills` is not set, as the mClock scheduler (Ceph Quincy and later) ignores it unless overridden; the mClock profile is the supported knob. Still open (QA, item 1): 3 → 4 servers on a test cluster, with the after-check.
6. ✅ **Remove a server.** Guests migrated off (HA in maintenance mode), its OSDs set out and drained until HEALTH_OK, then stopped and purged, monitors moved, `pvecm delnode`, its leftovers cleaned (`/etc/pve/nodes/<name>`, SSH known hosts, firewall IP set, PBS and storage references), and a warning when the target loses quorum safety or Ceph room. _Done when:_ 4 → 3 servers produces a plan that never removes data before Ceph is healthy.
   _Done (2026-12-18):_ each leaving server gets four steps in [`changePlan.ts`](src/engine/changePlan.ts): “Move every guest off” (HA maintenance mode, migrate the rest, `pvesr list` for its replication jobs with ZFS replication, `qm list; pct list` empty), “Move the Ceph data off” for all leaving servers together (`ceph osd df tree` with the factor by which the remaining OSDs fill up, e.g. × 1.33 for 4 → 3, to stay below 80 %; guests first while data moves; `ceph osd out`; `ceph -s` to HEALTH_OK; `ceph osd safe-to-destroy` before any `pveceph osd destroy --cleanup`; its monitor; `ceph osd crush remove`; the default profile back), “Take it out of the cluster” (shut down, `pvecm delnode` on a server that stays, quorum check) and “Clear what is left” (`/etc/pve/nodes/<host>`, its SSH host key by name and address with `ssh-keygen -R`, and a search of storage.cfg, authorized_keys and the HA config for what still names it). The firewall's `nodes` IP set comes as an update step. The change view opens with a warning when the architecture review finds new critical findings or warnings in the target (e.g. 3 → 2 servers: two nodes without QDevice, Ceph with two nodes); Ceph room is covered by the `ceph.capacity` rule when planned data is entered, and otherwise by the fill factor in the step. Still open (QA, item 1): 4 → 3 servers on a test cluster.
7. ✅ **Upgrades.** Minor updates are already the Operate routine; this adds major upgrades: PVE 8 → 9 with the `pve8to9` checker, Ceph upgraded first where needed, repositories switched to deb822, one server at a time in maintenance mode with `noout`; and PBS 3 → 4. Driven by changing `meta.pveVersion` in the target. _Done when:_ the upgrade plan matches the official upgrade guide's order, checked on a test cluster.
   _Done (2026-12-18):_ in [`changePlan.ts`](src/engine/changePlan.ts), from the official guides “Upgrade from 8 to 9”, “Ceph Reef to Squid” and PBS “Upgrade from 3 to 4” (read 2026-12-18). Steps: “Get every server ready” (`apt dist-upgrade`, `pveversion` ≥ 8.4.1, `ceph --version` 19, `df -h /` ≥ 5 GB, `pve8to9 --full` until clean; tmux or console, not the GUI shell); with Ceph “Ceph on Squid before Proxmox VE 9”, only when it still runs Reef (noout, repo, packages, then monitors, managers and OSDs restarted in turn, `require-osd-release squid`, unset noout); one step per server (HA maintenance mode, migrate, `noout` once before the first, bookworm → trixie, the deb822 `.sources` files for the chosen repository as files, the old `.list` files removed, `apt policy`, GRUB on UEFI unless ZFS boot, `apt dist-upgrade` with the guide's answers, `pve8to9`, reboot, health, maintenance off); “After the last server” (`pve8to9` on each, unset noout, the insecure-keys HEALTH_ERR explained, HA groups → rules checked with `journalctl -eu pve-ha-crm`, optional `apt modernize-sources`); and for a PBS of its own “Upgrade Proxmox Backup Server 3 to 4” (≥ 3.4.2, `pbs3to4 --full`, a copy of `/etc/proxmox-backup`, 10 GB free, datastore read-only, repo, upgrade, reboot, services running, read-only off). Steps are compared at the target's version, so what only differs between 8 and 9 (HA groups becoming rules) is not listed as a change. Deviations: the PVE guide does not mention maintenance mode or `noout`; both are added as the usual way to take one server down at a time. The PBS guide does not say whether PBS 3 serves PVE 9 clients, so PBS comes last, in its own window. Still open (QA, item 1): an 8 → 9 upgrade on a test cluster.
8. ✅ **Replace a failed disk or server.** An OSD (destroy, swap, create; wait for recovery), a boot disk in a ZFS mirror (`zpool replace`, `proxmox-boot-tool format/init`), and a dead server (remove as in item 6 without its cooperation, then add as in item 5, under a new name). Offered from the failure simulations: a failed disk or server links to its replacement plan. _Done when:_ each runs on a test VM with a simulated failure.
   _Done (2026-12-18):_ a change can carry what failed (`Change.repair`: `osd`, `boot-disk` or `server`, and the server), chosen in the start form (“Kind of change”, only what the project has) or preselected by “Plan the replacement” in the failure simulation (`#/change/<kind>-<n>`; a failed disk is an OSD with Ceph, a ZFS boot mirror disk, or the whole server with a single boot disk; none for hardware RAID). The target stays as it is; the replacement comes first in the change. Steps in [`changePlan.ts`](src/engine/changePlan.ts): an OSD (`ceph osd tree down`, out, HEALTH_OK, `safe-to-destroy`, `pveceph osd destroy --cleanup`, swap, `pveceph osd create`); a boot disk (`zpool status`, `sgdisk -R` and `-G`, `zpool replace -f rpool … -part3`, resilver, `proxmox-boot-tool format/init … -part2`, `clean`, `status`, as in the PVE guide “Changing a failed bootable device”); a dead server: kept off for good, its other guests' configurations moved to a server that stays (shared storage, or the ZFS replica), its OSDs purged after HEALTH_OK and its monitor removed (`ceph mon remove`, ceph.conf), `pvecm delnode` and its leftovers, then the add steps of item 5 joined through a server that stays, with `pvecm updatecerts` and its monitor again; a single server is installed again and its guests restored. The QDevice comes off around a server replacement. Deviation: the server comes back under its own name (and address), not a new one: the project numbers servers, and the PVE docs allow rejoining a freshly installed server under the same name with `pvecm updatecerts`. Still open (QA, item 1): each on a test VM with a simulated failure.

Decisions for v1.8 (2026-12-18): (a) theme “change it safely”: day-3 changes to a running cluster; (b) SDN becomes the default for clusters; (c) the cluster script writes the firewall file (switched off), users and notification targets; the rest stays guided steps.

Open for v1.8: (d) ~~whether a change keeps the old project as a variant for comparison or replaces it~~ (kept as a variant, as proposed; 2026-12-18); _proposed: keep it as a variant named “before <change>”, so the project library holds the history_. (e) ~~Whether item 4 also covers network changes (VLANs, bonds) on a running cluster~~ (listed, not planned, as proposed; 2026-12-18), which can cut off access; _proposed: list them in the change view but plan only server, disk and version changes in v1.8_.

**v1.9 plan: change the network safely** (decided 2026-12-18, not started). Theme: v1.8 plans servers, disks, upgrades and replacements on a running cluster, but a change to the network is only listed as “not planned” (decision (e) of v1.8), although it is the change most likely to cut a server off. v1.9 plans the common network changes one server at a time, switches in the right order, with console access, a check after each server and a way back that works even when the server can no longer be reached.

1. **QA on real hardware** (carried over from v1.8 item 1, plus each network change below on a test cluster). _Done when:_ the open points of v1.8 and v1.9 are checked or fixed.
2. ✅ **What changed in the network, and how risky it is.** `diffProjects` splits the network difference into items instead of one “network” entry: VLAN or VNet added/removed/retagged, MTU, bond mode or members, a role moved to other ports, a server's addresses, Corosync links, the Ceph networks. Each gets a class: _no interruption_ (e.g. a new VLAN), _one server at a time_ (bonds, MTU) or _cluster-wide_ (Corosync addresses); what stays unplanned (e.g. the Ceph public network) is listed with the reason. _Done when:_ every network field of the wizard maps to an item or a listed reason.
   _Done (2026-12-18):_ [`networkChange.ts`](src/engine/networkChange.ts) (`diffNetwork`) splits the difference into changes, each with a risk: _no interruption_ (a guest VLAN or a VNet added or removed), _one server at a time_ (other VLANs, a Ceph VLAN's tag on the same subnet, MTU, ports/bonds/bond modes incl. LACP and redundant switches, gateway and DNS, Linux bridges ↔ SDN), _the whole cluster_ (management addresses, domain or first host ID, Corosync networks, the SDN zone). Unplanned with a reason: a new Ceph public or cluster subnet (monitor addresses move), new server names (a cluster node cannot be renamed) and switching VLANs on or off. The free ports per switch are sizing only and not a change. `diffProjects` puts them in as `network` items instead of the one “network” entry; the change view lists them under “Network changes”, grouped by risk with a coloured label, and says that their steps follow in v1.9.
3. ✅ **A safety net for each server.** Before `ifreload -a`, a copy of `/etc/network/interfaces` and a timer that puts it back and reloads unless cancelled (`systemd-run --on-active=5min`), so a server that loses its network comes back by itself; the step says to cancel the timer once the checks pass. Console access (IPMI) is required in the step. _Done when:_ the timer restores a broken file on a test VM.
   _Done (2026-12-18):_ `safetyNet()` in [`changePlan.ts`](src/engine/changePlan.ts): `cp /etc/network/interfaces /root/interfaces.strataprox-before`, then `systemd-run --unit=strataprox-netback --on-active=<n>min /bin/sh -c 'cp … /etc/network/interfaces && ifreload -a'`; `systemctl stop strataprox-netback.timer` keeps the new network, `systemctl start strataprox-netback.service` goes back at once. Every change that interrupts one server at a time now gets “New network on <host>” per server that stays, in order and before joins: console open, HA maintenance mode when ports or the stack change, the safety net, the target's `/etc/network/interfaces` for that server as a file, `ifreload -a`, a ping to the gateway, the health checks, then the timer stopped. The minutes (default 5, 1–60) are set in the change view (`Change.safetyMinutes`). Tests: the order of the step, valid shell (`bash -n`), and the restore command run in a sandbox with a stubbed `ifreload` that puts a broken file back. Still open (QA, item 1): the timer on a real server (systemd), and whether a running `ifreload -a` that cuts the SSH session is undone as expected.
4. ✅ **New VLAN or VNet.** Switch ports first (the VLAN on the trunks, from the port plan), then: with SDN a VNet (`pvesh create /cluster/sdn/vnets …`, `pvesh set /cluster/sdn`), without SDN the bridge's VLAN list per server with the safety net. Removing one checks first that no guest uses it. _Done when:_ adding VLAN 300 produces a plan whose guests on it reach their gateway.
   _Done (2026-12-18):_ in [`changePlan.ts`](src/engine/changePlan.ts): the tagged VLANs of every trunk to a server that stays are compared in the port plans before and after; “Add the new VLANs on the switch trunks” comes first (one line per switch and port, or per LACP port-channel), “Remove the old VLANs from the switch trunks” last. With SDN, “Create, change or remove the VNets” once for the cluster: `pvesh create /cluster/sdn/vnets …` and its subnet (shared with the deployment plan via `vnetCreate` in [`sdnGenerator.ts`](src/engine/sdnGenerator.ts)), `pvesh set /cluster/sdn/vnets/<id>` for a new tag or alias (subnet changes in the GUI), and for a removal first a search of every guest's configuration for `bridge=<id>` that must print nothing, then its subnet (`<zone>-<network>-<prefix>`) and the VNet deleted; `pvesh set /cluster/sdn` applies it. Moving to SDN creates the zone and every VNet and moves each guest's network device (`qm set … bridge=vnetN`). Without SDN the bridges carry every VLAN already (`bridge-vids 2-4094`), so only a guest VLAN that goes or gets another tag needs a step: find the guests on it (`tag=N`) and change them. A new host VLAN (e.g. migration) is on the trunks before the per-server steps of item 3. Still open (QA, item 1): VLAN 300 on a test cluster, the subnet ID format in `pvesh delete`.
5. ✅ **MTU.** Raising: switches first, then each server; lowering: each server first, then switches. The check is a ping with the new size, unfragmented, to every server on that network (`ping -M do -s`), as the verify step does. _Done when:_ 1500 → 9000 on the storage network passes the ping check on a test cluster.
   _Done (2026-12-18):_ in [`changePlan.ts`](src/engine/changePlan.ts) (`mtuSteps`): raising starts with “Allow jumbo frames on the switch ports” (every port or LACP port-channel the port plan gives MTU 9000, set to the switch maximum, often 9216); then the servers one at a time behind the safety net (item 3); then “Check MTU 9000 end to end”: on each server `ping -M do -s 8972 -c 3` to every other server's address on each network that carries jumbo frames. Lowering: the servers first, no switch step (a larger switch MTU harms nothing), and the check at 1472 bytes. The check comes after the last server, since a server on 9000 cannot pass a full-size ping to one still on 1500. Still open (QA, item 1): 1500 → 9000 on a test cluster.
6. ✅ **Bonds and ports.** A new bond mode (e.g. active-backup → LACP), more members, or a role on other ports: per server in maintenance mode (HA) with its guests off, the switch side (LAG) in the same window, the safety net, then link and bond checks (`cat /proc/net/bonding/bond0`). _Done when:_ active-backup → LACP on a test cluster keeps every server reachable after each step.
   _Done (2026-12-18):_ when ports, bonds or bond modes change, each server's “New network on <host>” step (item 3) now also lists that server's switch side, compared in the port plans before and after: every port whose LAG (e.g. `pve1-bond0`), untagged or tagged VLANs or MTU differ, as it must be afterwards, and ports no longer used; changed right before `ifreload -a`, in the same window, since both sides only work once they match (the step says to put them back too if the timer restores the old file). After the reload, `cat /proc/net/bonding/<bond>` per bond with the expected mode (IEEE 802.3ad or active-backup) and every member up. HA guests move off first (maintenance mode). An MTU-only change lists no switch ports and no bond checks. Still open (QA, item 1): active-backup → LACP on a test cluster.
7. ✅ **A server's addresses and Corosync links.** A new management address (`/etc/hosts`, `/etc/network/interfaces`, the firewall IP set, `pvecm updatecerts`) and Corosync links changed by editing `/etc/pve/corosync.conf` the documented way (a copy, `config_version` raised, then moved into place), with quorum checked before and after. _Done when:_ adding a second Corosync link on a running cluster keeps quorum throughout.
   _Done (2026-12-18):_ the whole-cluster group in the change view is now planned (an SDN zone change still points to the GUI). Corosync: when any server's link addresses change, HA is paused first on every server (`pve-ha-lrm`, then `pve-ha-crm`, so a server briefly without quorum is not fenced), then `corosync.conf` is changed the documented way: backup, a `.new` copy, the new `ring0_addr`/`ring1_addr` per server, an `interface { linknumber: 1 }` added or removed, `config_version` raised, moved into place, then `corosync-cfgtool -s` and `pvecm status`, then HA started again. New addresses exist on the servers before the file uses them; a link that goes leaves the file before the servers drop it. If one link keeps its addresses the cluster stays quorate; if every link moves, the step adds `pvecm expected 1` (only if /etc/pve is read-only) and a Corosync restart on every server. New management addresses: each server's step (safety net, item 3) also writes the new `/etc/hosts` (a file to download) and runs `pvecm updatecerts`; the step says the SSH session ends at the reload. The firewall IP set comes from the existing firewall update step. With Ceph, a new first host ID moves the monitors too and is listed as not planned. Still open (QA, item 1): adding a second Corosync link on a test cluster.

Open for v1.9: (a) ~~whether changes to the Ceph public or cluster network are planned~~ (listed with the reason, as proposed; 2026-12-18); _proposed: listed with the reason (every monitor's address changes; the Ceph docs treat it as a migration), not planned_. (b) ~~Whether the safety-net timer is on by default~~ (yes, five minutes, as proposed; 2026-12-18); _proposed: yes, with five minutes, editable in the step_.

**v1.10 plan: change storage safely** (decided 2026-12-18, decisions (a) and (b) taken, not started). Theme: v1.8 plans servers and disks and v1.9 the network on a running cluster, but a change to storage is still only listed as “not planned” (type, pools, replication, protocols), and moving guests to new storage is left to the user. Storage changes rarely cut a server off, but they move or rewrite the guests' data: the risk is losing data or running out of space halfway. v1.10 plans the common storage changes with a space check before, the old copy kept until the new one is checked, and a way back at every step.

1. **QA on real hardware** (carried over from v1.9 item 1, plus each storage change below on a test cluster). _Done when:_ the open points of v1.8, v1.9 and v1.10 are checked or fixed.
2. ✅ **Classify storage changes by what they do to the data.** Like v1.9 item 2: the change view groups storage changes into _settings only_ (nothing moves: a storage added, a protocol option), _data rewritten in place_ (Ceph rebalances: replica count, OSD layout) and _data moved_ (guest disks go to other storage), with a short reason each; what stays unplanned is listed with the reason. A space check for every change that moves or rewrites data: what the guests hold now (planned data, or a server read), what the target holds, and the peak while both copies exist. _Done when:_ every storage field of the project maps to one group or to a listed reason, and a move that does not fit is flagged before it starts.
   _Done (2026-12-18):_ [`storageChange.ts`](src/engine/storageChange.ts) `diffStorage` replaces the single “storage: not planned” line. _Settings only:_ the number of SAN paths. _Data rewritten:_ the Ceph replica count, and OSD layouts (planned since v1.8). _Data moved:_ the primary storage type, and the iSCSI/FC or NFS/SMB protocol in use. Listed with a reason: the storage network (a separate network, the full mesh and its routing), which changes cabling and moves storage traffic. Not a change: planned data (sizing), boot disks, and the protocol of a storage type not in use. The space check (`spaceCheck`) runs for every rewrite or move: the guests' data (the target's planned data, else the cluster's) against the target Ceph's recommended fill, with the 95 % full ratio flagged too; the peak is the whole data on the new storage, as the old copy is kept (decision (b)). Without planned data, or for a target that is not Ceph, it says why it cannot check. The change view lists storage changes by class, each with its space check and whether it is planned yet. Deviation: the data comes from the planned data only, not yet from a server read.
3. ✅ **Ceph replica count.** 2 → 3 (or back): the space check first, `ceph osd pool set <pool> size 3` per pool with `min_size 2`, the mClock profile for recovery as in v1.8 item 6, `ceph -s` until HEALTH_OK, then the profile reset. _Done when:_ 2 → 3 on a test cluster ends HEALTH_OK, and a pool that would end above the full ratio is refused.
   _Done (2026-12-18):_ “Ceph: 2 → 3 copies of every object” in [`changePlan.ts`](src/engine/changePlan.ts) `replicaSteps`, after new OSDs joined and removed ones left (so the space check counts the target's disks). Commands: `ceph df` (what MAX AVAIL must hold), `ceph osd pool ls detail`, for more copies the mClock profile `high_client_ops`, `ceph osd pool set vm-pool size N` and `min_size 2` (and the same for every other pool created), `ceph -s` until HEALTH_OK, the profile reset, and `ceph osd pool get vm-pool size`. Fewer copies only delete, so no throttle; the step says the pool then survives only one lost copy. With data above the recommended fill the step warns; above the full ratio (95 %) it is refused: “Not possible yet: 3 copies”, no commands. Still open (QA, item 1): 2 → 3 on a test cluster.
4. ✅ **Add or replace shared storage.** NFS/SMB and iSCSI/FC: `pvesm add` with the planned options, for iSCSI/FC the multipath configuration on every server (`multipath -ll` showing every path), `pvesm status` checked on each server. A protocol change adds the new storage next to the old one, so item 5 can move the guests before the old one is removed. _Done when:_ an NFS storage added to a test cluster is active on every server, and iSCSI shows the planned number of paths.
   _Done (2026-12-18):_ [`changePlan.ts`](src/engine/changePlan.ts) `sharedSteps` reuses the deployment plan's own storage steps for the target: iSCSI or FC, multipath, shared LVM for a SAN; `pvesm add nfs|cifs` for a NAS. Then “Check <storage> on every server” (`pvesm status --storage <name>` per server). A new protocol goes in next to the old storage under names of its own (`nas-vm-smb`, `vg-san-fc`, `san-lvm-fc`), so the guests keep running on the old one until they move; a new SAN or NAS next to Ceph or ZFS is added under the usual names. More or fewer SAN paths: “SAN paths: 2 → 4” with `multipath -ll` per server, after the paths are connected at the SAN and fabric. The change view says per storage change whether it is planned, or only its new storage (guest moves come with item 5). Also: the “data rewritten” hint now covers fewer copies too. Still open (QA, item 1): an NFS storage and iSCSI paths on a test cluster.
5. ✅ **Move guests to the new storage.** One step per guest, online where the storage allows it: `qm disk move <vmid> <disk> <storage>` and `pct move-volume` (containers stop briefly), the source kept (`--delete 0`) until the guest is checked, then a clean-up step for the old volumes. From ZFS replication: replication jobs removed for each guest before its disks move (`pvesr delete`), HA groups and resources kept. A list of the guests is read from the cluster (`pvesh get /cluster/resources --type vm`), so the plan works without an inventory. _Done when:_ a test VM and container move from local ZFS to Ceph without the VM stopping, and the old volumes go only in the clean-up step.
   _Done (2026-12-18):_ [`changePlan.ts`](src/engine/changePlan.ts) `moveSteps`, for every storage change that moves data. Deviation: not one step per guest, as StrataProx knows how many guests a server has, not their IDs; instead three steps. “List the guests on <old>” (`pvesm list <old>`, `pvesh get /cluster/resources --type vm`). “Move each guest from <old> to <new>”, to repeat one guest at a time: from ZFS `pvesr delete <VMID>-0` first; a VM with `qm disk move <VMID> <DISK> <new> --delete 0` per disk while it runs; a container stopped, `pct move-volume … --delete 0`, started; each checked; to ZFS, `pvesr create-local-job` again. “Free the old copies on <old>”, only once every guest is checked (`qm disk unlink --idlist unusedN`, `pct set --delete unusedN`). Storage names as the plan creates them (`local-zfs`, `vm-pool`, `san-lvm`, `nas-vm`; with the protocol as suffix next to one of the same kind). The change view says per change what is planned: moves to a SAN or NAS completely but for removing the old storage; to Ceph or ZFS the moves only, setting up the new storage comes with item 6. Still open (QA, item 1): a VM and a container from local ZFS to Ceph on a test cluster, and whether `pct set --delete unusedN` frees the volume.
6. ✅ **Change the primary storage.** The whole path as one plan: ZFS replication → Ceph (Ceph installed and OSDs created on the new disks, pools, then item 5, then the ZFS pools and replication left as they are or removed), shared storage → Ceph, and back. The order is fixed: the new storage is ready and checked before the first guest moves; the old one is removed only after the last guest is checked. _Done when:_ a 3-server ZFS test cluster moves to Ceph with every guest running throughout.
   _Done (2026-12-18):_ [`changePlan.ts`](src/engine/changePlan.ts): `setupSteps` sets up a new Ceph (the deployment plan's install, init with monitors and manager, OSDs and `vm-pool`) or ZFS before any guest moves, on new disks only (decision (a)), then “Check vm-pool on every server” (`ceph -s`, `pvesm status` per server); a new SAN or NAS comes from item 4. Item 5 moves the guests and frees their old copies. `retireSteps` then takes the old storage out of use once it is empty: Ceph `pveceph pool destroy vm-pool --remove_storages` after `ceph df` shows nothing stored (Ceph's OSDs and monitors stay until removed on purpose); ZFS `pvesm set local-zfs --disable 1` (the pool is the boot pool and stays); a SAN `pvesm remove san-lvm`, `vgremove vg-san`, the iSCSI storage, then the LUN unmapped at the SAN; a NAS `pvesm remove nas-vm` (the export stays). The change view now says every storage change is planned. Still open (QA, item 1): ZFS → Ceph on a 3-server test cluster with every guest running.

Open for v1.10: (a) ~~Whether ZFS → Ceph may reuse the ZFS disks (one server at a time: its guests move away, its pool is destroyed, its disks become OSDs)~~ (new disks only, as proposed; 2026-12-18); _proposed: no, new disks only for now. Ceph runs with fewer servers than it needs until every server is converted, so the rolling way is listed with the reason, not planned_. (b) ~~Whether disks move with the old copy kept~~ (yes, as proposed; 2026-12-18); _proposed: yes, `--delete 0`, with a separate clean-up step once the guest is checked, so a failed move costs nothing_.

**v1.11 plan: footer and a precision look** (decided 2026-12-18, decisions (a)–(c) taken, not started). Theme: the two open ideas the user asked for. A footer with credit and a no-warranty disclaimer, and a restyle from a generic dark dashboard to a precision engineering tool, after technical datasheets, Swiss grid layouts and hardware manuals (the user's guidelines, kept under Open ideas until this plan).

1. ✅ **Footer.** On every page and at the end of the printed or exported plan (PDF, Markdown, ZIP read-me): “Made by Michel Perrin @OPUM-Labs” (a link to the GitHub organisation, opened only when clicked) and a short disclaimer: StrataProx comes with no warranty; check every generated command before running it; the plans are used at the reader's own risk. Both languages. _Done when:_ the footer shows on the wizard, the plan, the change page and in a printed and an exported plan.
   _Done (2026-12-18):_ [`AppFooter`](src/components/layout/AppFooter.tsx) under every page (wizard, plan, change, compare) and at the end of the printed plan ([`PrintDocument`](src/components/output/PrintDocument.tsx), which the PDF export prints): “Made by Michel Perrin @OPUM-Labs”, the organisation linked (`https://github.com/OPUM-LABS`, a new tab, only on click), and the disclaimer. The Markdown export ends with them after a rule, so the ZIP's README.md does too. Credit in [`appInfo.ts`](src/lib/appInfo.ts), texts in `app.footer` (EN/DE). Not checked by hand: the printed plan (the print dialog was not opened); the component is the same one the pages show.
2. ✅ **Colours and surfaces.** Through the theme tokens, so every component follows: a neutral charcoal without blue tint (`#0D0D0F` canvas, `#141417` surface, `#26262B` 1px hairlines, `#F4F4F5` text, `#A1A1AA` muted), Proxmox orange `#E57000` as the only accent (active step, focus ring, primary button), amber `#D97706` and crimson `#DC2626` only for warnings and errors. Radii 2–4px at most; no shadows, glows, gradients or `backdrop-blur`. _Done when:_ no blue-tinted grey and no radius above 4px is left, and axe reports no contrast failure in either mode.
   _Done (2026-12-18):_ in the theme ([`index.css`](src/styles/index.css)): Tailwind's `slate` scale redefined as the neutral charcoal (`#0D0D0F` 950, `#141417` 900, `#26262B` 800, `#A1A1AA` 400, `#F4F4F5` 100), so every component follows without renaming classes; the accent scale built on `#E57000` (primary buttons keep dark text on orange); `emerald` redefined as one muted green (decision (b)); radii capped (sm 2px, md 3px, lg and up 4px); shadow tokens empty. In components: the blue info tone (`sky`, notes and chips) is neutral now; the top bar is solid, without `backdrop-blur`; no shadow classes; pills and progress bars sharp; checkboxes in the accent; hard-coded greys and reds in the severity colours and the exported topology SVG neutral and `#DC2626` / `#D97706`; SVG corners at 4px or less. Amber and red are Tailwind's 600 shades the guidelines name. Kept on purpose: the topology's traffic colours (data, not UI; item 6 looks at them as a set). axe: no contrast failure on the wizard, plan and change pages in either mode.
3. ✅ **Type.** IBM Plex Sans for labels and text, JetBrains Mono for every technical value (NIC names, speeds, VLAN IDs, counts, status tags, addresses, commands), `tabular-nums` on numbers. Both bundled with the app (Latin and Latin Extended, for German), as the app makes no external requests. _Done when:_ the built app loads both fonts from its own files, and the summary numbers line up in columns.
   _Done (2026-12-18):_ `@fontsource/ibm-plex-sans` and `@fontsource/jetbrains-mono` 5.3.1 (SIL OFL 1.1, installed with the user's go-ahead), weights 400, 500 and 600, imported in [`main.tsx`](src/main.tsx); the build ships them as its own files (about 136 KB as woff2), the service worker caches them for offline use, and no font request leaves the app. Deviation: Latin only, not Latin Extended, as Latin already holds every letter English and German use (ä, ö, ü, ß). The theme's sans is IBM Plex Sans (Inter was named but never loaded); `tabular-nums` on the whole page. Technical inputs were already monospaced (`ValidatedInput mono`, steppers, the NIC speed); the safety-net minutes now are too. The exported SVG names both fonts first, for viewers who have them installed.
4. **Light “blueprint” mode, also the print layout.** `#F8F8F6` paper and `#111111` ink, hairlines instead of fills; the theme toggle switches between it and charcoal, and printing always uses it. _Done when:_ a printed plan and the light mode on screen look the same, without dark fills or tinted backgrounds.
5. **Layout and density.** 1px grid dividers instead of floating cards; no decorative icon badges beside headings; tighter forms. Segmented buttons or toggle chips instead of `<select>` where there are five options or fewer (e.g. the PVE version, the kind of change). _Done when:_ the wizard, the plan and the change page use one grid and no select with five options or fewer is left, keyboard use included.
6. **Node and port diagram in the sidebar.** A minimal SVG in the health sidebar: one row per server with a block per NIC port, sized by speed and coloured by what it carries (management, Corosync, storage, VM), updated as the wizard changes. _Done when:_ changing the node count, a NIC speed or a role assignment changes the diagram at once, and it reads in both modes and in print.

Open for v1.11: (a) ~~How the sidebar diagram relates to the live topology in the wizard column~~ (both stay, as proposed; 2026-12-18); _proposed: both stay. The sidebar shows the compact port strip per server, built from the same network plan; the topology keeps the switches, lanes and failure simulation._ (b) ~~Whether a muted green may still mark passed checks and “nothing interrupted” (today emerald)~~ (yes, as proposed; 2026-12-18); _proposed: yes, one muted green for passed and safe only, so a passed check is not mistaken for a warning._ (c) ~~Whether the disclaimer comes with a licence file (there is none yet)~~ (not in this plan, as proposed; 2026-12-18); _proposed: not in this plan. The disclaimer stands on its own; choosing a licence is the user's decision, kept as an open idea._

## Open ideas

- ✅ **Toolbar** (asked 2026-12-18): “Plan a change” as a third button in the Wizard / Deployment plan switch; import, export and samples merged into one project menu to make room. _Done (2026-12-18):_ the switch reads Wizard · Deployment plan · Change; samples, import, export and reset (in red) are a second group in the Projects menu, which no longer holds the change entry. The top bar keeps Projects, name, PVE version, the switch, language and theme.

- **Visual design: a precision engineering tool** (asked 2026-12-18, planned as v1.11 items 2–6). The user's guidelines: no generic SaaS dark dashboard (no purple/indigo gradients, neon glows, glassmorphism or `backdrop-blur`, heavy shadows, oversized `rounded-2xl` cards, decorative icon badges next to headings). Instead, after technical datasheets, Swiss grid layouts and hardware manuals:
  - _Colours:_ a neutral charcoal with no blue tint: `#0D0D0F` canvas, `#141417` surface, `#26262B` 1px hairline borders, `#F4F4F5` text, `#A1A1AA` muted text. Proxmox orange `#E57000` sparingly as the only accent (active steps, focus rings, primary button); amber `#D97706` and crimson `#DC2626` only for warnings and errors. A high-contrast light “blueprint” mode (`#F8F8F6` background, `#111111` ink) that doubles as the print layout.
  - _Type:_ IBM Plex Sans for labels and text, JetBrains Mono for every technical value (NIC names, speeds, VLAN IDs, node counts, status tags, config output), `tabular-nums` on all numbers. Both fonts bundled with the app, since it makes no external requests.
  - _Layout:_ radii of 2–4px at most, 1px grid dividers instead of floating shadowed cards, tight form density; segmented buttons or toggle chips instead of `<select>` where there are five options or fewer.
  - _Signature:_ a minimal SVG node and NIC port diagram in the live sidebar that follows the node count, NIC speeds and traffic roles (colour-coded port blocks for management, Corosync, storage, VM). To decide: how it relates to the existing live topology diagram in the wizard column.
- **Footer** (asked 2026-12-18, planned as v1.11 item 1): a footer note “Made by Michel Perrin @OPUM-Labs” and a disclaimer that the tool comes with no warranty (the generated plans and commands are used at the reader's own risk). Both languages, and in the printed or exported plan too.

## 12. Testing Strategy

- **Unit:** each rule (fires / doesn't / escalates); `derive()` helpers; migrations.
- **Snapshot:** `renderInterfaces` for each profile + node index; Markdown export for sample projects.
- **Property-style:** for random valid configs, generator never throws, every NIC is used at most once, every required role is assigned or produces a finding.
- **Manual:** paste generated `interfaces` into a PVE 9 VM and run `ifreload -a` (one-off validation of syntax accuracy).

---

## 13. Open Questions

1. **PVE version** — target PVE 9 only, or offer a PVE 8 / 9 toggle (affects repo file format, NIC pinning, Ceph release names)? _Proposed: toggle, default 9._
2. **Addressing inputs** — the spec doesn't include IP/VLAN inputs, but realistic `interfaces` output needs them. _Proposed: editable defaults on the Network step ("Advanced: Addressing & VLANs", collapsed) rather than a 5th step._
3. **Veeam + PBS together** — allow both at once (e.g. PBS for fast restores, Veeam for enterprise backup policy)? _Proposed: yes._
4. **Max nodes** — cap the "16+" input at 32 (practical Corosync limit) with a warning above 16? _Proposed: yes._
