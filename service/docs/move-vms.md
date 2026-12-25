# Move VMs from VMware or Hyper-V

**VMs & containers → Move VMs here** leads you from the list of your old VMs to the day you switch the old platform off. At
the top you always see where you are and what comes next.

- **Nothing is lost on the old platform.** Every VM is copied. The old one stays there, switched off, until you delete it.
- **You can go back at any time,** for each VM on its own.
- **You begin with one VM that nobody misses.**

## Steps

1. **Get the list.** StrataProx fetches it, or you run one command and load the file. See [below](#how-strataprox-gets-the-list).
2. **Match the networks:** which old one is which new one.
3. **Plan the evenings.** StrataProx suggests them: small VMs first, those that depend on each other together, databases last.
   Until here you need no server.
4. **Open the way,** once: Proxmox VE has to reach the old platform. The page shows it click by click.
5. **Move one VM as a test,** then the others. Each VM has the same steps, one after the other: prepare it, shut the old one
   down, bring it here, look whether it is well, finish it. For every command the page says what you should see.
6. **Switch the old platform off,** after two weeks and a tested restore.

What is special about a VM stands beside it, such as a virtual TPM, a USB dongle, snapshots or a database. A domain controller is
not moved but built anew; the page says how.

## How StrataProx gets the list

It only reads. User and password are used for this one read and kept nowhere. Before you enter them, you compare a fingerprint
once, so that they go to the right server.

| From            | What it needs                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| vCenter or ESXi | A user who may only read (role “Read-only”), and port 443 open from StrataProx                                      |
| Hyper-V         | The SSH server of Windows on one host, and an administrator of that host. With a failover cluster it asks all hosts |

Only an administrator of StrataProx can have it fetched. **By hand** it works everywhere, also on the website: run the command
from the page in PowerCLI or on a Hyper-V host, and load the file `vms.csv`. From RVTools, take the sheet “vInfo”, saved as CSV.

The list holds names, addresses, sizes and MAC addresses of your VMs. It stays in the project and is never in a shared link.

## What you still do yourself

StrataProx does not start the import; you do, with the clicks or commands it shows. It cannot see whether a VM has moved either, so
you tick each step, and somebody who uses the VM says that it works.

> [!WARNING]
> Never run a VM on both sides at the same time. Both would write under the same name and address.

<details>
<summary>Technical details</summary>

- **VMware:** StrataProx asks the web services (`/sdk`) that vCenter and ESXi have. It signs in, reads names, sizes, networks and
  devices, and signs out. A certificate nobody vouches for is shown with its SHA-256 fingerprint; after that StrataProx talks only
  to this one.
- **Hyper-V:** StrataProx runs the same PowerShell command that the page shows for doing it by hand.
- **The import** uses the importer of Proxmox VE for ESXi, tested by Proxmox from ESXi 6.5 to 8.0. For Hyper-V there is none: each VM
  is exported to a share, and its disks are read from there.

</details>
