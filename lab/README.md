# Test lab: three virtual Proxmox VE servers

For trying the scripts StrataProx generates before they run on real servers (PLAN.md, v2.0 item 1).
Three empty VMs run inside one Proxmox VE host. You install Proxmox VE on them and build a cluster
from a plan.

**Not yet run on a real host.** The script's tests use a pretend one. Read the dry run before `--apply`.

## What it creates

| Bridge   | For                  | Network          | Port on the VMs |
| -------- | -------------------- | ---------------- | --------------- |
| `vmbr90` | Management, internet | `172.30.90.0/24` | `net0`          |
| `vmbr91` | Corosync             | `172.30.91.0/24` | `net1`          |
| `vmbr92` | Storage, migration   | set by the plan  | `net2`          |

- The bridges have no network port. No VLAN, switch or firewall has to be changed.
- The VMs reach the internet through the host (NAT), but no private address, none of the host's own
  networks and not the host itself.
- To the rest of the network, their traffic comes from the host's own address. A firewall there cannot
  tell the two apart, so the script blocks it on the host.
- The script makes the bridges itself; do not add them in the web interface.
- `/etc/network/interfaces` and the SDN are not touched, and the host's network is not reloaded.
  Routing is turned on for `vmbr90` and the host's uplink only.
- Each VM (`lab1` to `lab3`) has 4 cores, 12 GB of RAM, two disks of 32 GB to boot from and two of
  40 GB for data. The other guests of the host come first when the CPU is busy.

You need about 40 GB of free RAM (22 GB with `--ram 6`, without Ceph) and 435 GB on the storage if
the disks ever fill up; thin storage uses far less.

## 1. Create the VMs

Copy `strataprox-lab.sh` to the host and upload the Proxmox VE installer to a storage for ISO images.
Then, as root on the host:

```bash
bash strataprox-lab.sh --storage STORAGE --iso local:iso/INSTALLER.iso
```

This only shows what it would do. Run it again with `--apply` to do it.

## 2. Open the plan

In StrataProx, choose **Projects → New project → A project file** and one of the two files. (“A running cluster” is
for servers that already run.) Both match the VMs, so change only what you want to test.

- `lab-zfs.strataprox.json`: ZFS replication
- `lab-ceph.strataprox.json`: Ceph

## 3. Install Proxmox VE

Start the VMs (`qm start 7901`, and so on) and install them in the console. The addresses are at the
end of the script's output: `lab1` is `172.30.90.11`, the gateway `172.30.90.1`, the DNS server
`9.9.9.9`. Choose ZFS (RAID1) on the two disks of **32 GB**.

**Check the network card in every installation:** it must be the one whose MAC address ends in `:01`.
The installer may suggest another one, and then nobody reaches the server. To put it right later, type
`ip a` in the VM's console to see which card belongs to `vmbr0`. If it is `nic2`, change it to `nic0`:

```bash
sed -i /ports/s/2/0/ /etc/network/interfaces
ifreload -a
```

To test the answer files as well, build the ISOs **before** step 1, as the deployment plan describes.
Name them `lab1-auto.iso`, `lab2-auto.iso` and `lab3-auto.iso` and upload them next to the installer:
the script then gives each VM its own. In each answer file, set

```toml
filter.ID_NET_NAME_MAC = "*025a50000101" # lab2: …0201, lab3: …0301
```

and for the disks, in place of `disk-list` (not yet tried):

```toml
filter.ID_SCSI_SERIAL = "boot*"
```

Then keep this state, so a test can start over. Shut the three VMs down first:

```bash
for id in 7901 7902 7903; do qm snapshot $id installed; done
```

Back to it, with the VMs shut down again:

```bash
for id in 7901 7902 7903; do qm rollback $id installed; done
```

## 4. Reach the VMs from your computer

`HOST` is the Proxmox VE host. The web interface of `lab1`, then at <https://localhost:8106>:

```bash
ssh -N -L 8106:172.30.90.11:8006 root@HOST
```

A shell on `lab1`:

```bash
ssh -J root@HOST root@172.30.90.11
```

Copying a script to it:

```bash
scp -J root@HOST strataprox-lab1.sh root@172.30.90.11:
```

## 5. Run the plan

Follow the deployment plan in the app. Run each script three times: without options, with `--apply`,
and with `--apply` once more. The test passes when

1. the plan becomes a cluster without a fix by hand,
2. the last run changes nothing, and
3. “Read the servers again” under **Verify** in the app finds nothing that differs.

Read the three servers with the app before you download the cluster script (“Read from servers…”, above
the script in the deployment plan): it only uses disks it knows to be empty. Its first dry run ends with
the servers that still have to join; the storage follows once they are in the cluster.

Note every question, error or wrong text, with the output.

**Not covered:** the backup server, real bonds and switches, firmware, SMART, IOMMU, and the matching of
network cards by speed (virtual cards state none, so the app keeps the planned speed).

## 6. Remove everything

```bash
bash strataprox-lab.sh --remove
```

It lists the VMs, which it knows by their tag `strataprox-lab`. With `--apply` it asks, then deletes
them with their disks and snapshots, and removes the bridges and the rules. This cannot be undone.
