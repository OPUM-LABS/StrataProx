# Read servers

StrataProx fetches the facts of your running servers over SSH, so you need no file from the collector. It does
not change how they are set up. A connection leaves two things on one server: the collector, and a key that can
start only the collector.

## Stay connected when you import

When you import a running cluster with **StrataProx reads it**, leave **Stay connected** ticked. The root password of
one server is then all it takes: StrataProx reads the cluster, and from then on it can read it again without a password.
The new project follows that connection and is [read every night](projects.md#what-happens-at-night).

Without the tick nothing stays on the servers, and you enter the password again for the next read.

## Connect a server

All connections of a project are on one page: **Operation → Connections**. Before the cluster is built, you find the
same page at the bottom of the left column in **Design**. There you connect a server like this:

1. Choose **“Connect a server”** and enter the address of one server. In a cluster, one is enough.
2. Compare the fingerprint with the one on the console of the server.
3. Enter the root password, then **“Connect and read”**.

**Root may not sign in with a password there?** Then unfold **“Or run a block on the server yourself”** after step 2.

## Read again

Open **“Activity”**, the bell at the top of any page, and choose **“Read again”**. Pages that need a fresh read, such as the
updates or an open change, have the same button beside the time of the last read. A new read replaces the one before.

**No server connected, or not from here?** Then **“Another way”** in the same panel opens a window: read once with the root
password, or by hand with the collector script.

## While it reads

You need not wait on the page. **“Activity”** shows what is running, and what came of it in the
last 24 hours. A read started in the design waits under **Read your servers** until you decide what to take over; this
holds as long as the tab stays open. The same panel shows downloads, new VMs, and the scripts of a deployment. When something needs you, such as a script with a
question or a collector that is too old, [the bell](projects.md#what-happens-at-night) turns yellow.

**“Stop”** beside a running read ends it, also on the server. Nothing was changed there, and what was read last stays. In
a cluster, the servers behind the connected one may finish their part. If another read still goes on there, the next one
waits for it by itself. A read that nobody stops ends after 15 minutes at the latest. If you started the collector
yourself in a shell, press Ctrl+C.

## The server does not accept the key, or its collector is too old

Under the message, enter the root password and choose **“Set it up again”**. There is no need to remove the server, and
its history stays. The key can be gone because the server or StrataProx was installed anew, or because a second
StrataProx was connected to the same cluster: only the last one keeps its key. After an update of StrataProx the
collector can be too old, as the key cannot replace it: it may only read. **“Read again”** is then locked until the
server is set up again; the nightly read goes on. If you ran the block there yourself, choose **“The block ran there,
read again”**.

## How the servers are just now

When something is wrong or slow, open **Emergency** and choose **“Look at the servers now”**. StrataProx asks all
servers at the same time and says after about 10 seconds what is wrong and what to do: a server that is off, a disk that
is slow or dying, too little RAM, a full storage, a backup that runs. It changes nothing and keeps nothing.

- **The connected server is the one that is down?** Choose **“Look with the root password of any server”**.
- **An older connection** has to be set up again once, as above.

## The disks as they really are

Once a cluster runs, **Design → Storage** is one table: a row for each storage, a column for each server, and in each cell
the disks with how full they are. ZFS pools and folders that are no storage in Proxmox VE stand in it too; StrataProx only
shows them.

- **What needs a look** stands above the table: a storage or pool that gets full, a worn SSD, a hard disk with bad sectors.
- **Click a cell** for its disks with their health, the layout of the pool, and the containers that use it.
- **Click a name** for the settings of the storage.
- **More than four servers?** Those with the same disks share a column, which shows the fullest one.
- **The servers have other disks than the design says?** Then **“Take over the real disks”** puts them into the design.
  Nothing changes on the servers.

**Health of the disks** below it is what every disk says about itself (S.M.A.R.T.): how worn an SSD is, the bad sectors
of a hard disk, temperature and hours. A hard disk that sleeps is not woken up; the page then says so. The pools stand
in the main drawing too, each under its server.

A pool counts as tight from 80 % on, as ZFS gets slower from there. From a pool, only its name, its size and its disks are
read, not the folders on it.

Is it not there yet? Then the collector is from before: set the server up again once, as
[above](#the-server-does-not-accept-the-key-or-its-collector-is-too-old).

## Networks, and ports without a cable

**Design → Networking** is one table too: a row for each bridge or network, a column for each server, and in each cell the
port, its speed, its switch and whether it had a link at the last read. The settings are folded below it.

A port without a link stands above the table and is marked in the drawing. If you unplugged it for good, click the cell and
choose **No cable, on purpose**. **Operation → Servers vs. design** has the same button. Then:

- it is no fault in the drawing and no difference to the design any more,
- it does not count as a second way when you simulate a failure,
- its port is free in the picture of the switch, and the documents say that it has no cable,
- it ends by itself once a read finds a link on that port.

Nothing changes on the servers: the bridge stays as it is.

## Ceph in numbers

With Ceph, **Operation → Ceph** shows after each read how full and how fast every disk is, the pools, and whether all
copies of the data are there. From the nightly reads StrataProx tells when Ceph will be full, and warns of a disk that is
much slower than the others night after night, as it is often dying.

## The backup server

Connect the Proxmox Backup Server in the same way. StrataProx then reads every night
how full its datastores are and when they will be full, how much deduplication saves, what its jobs keep and how they
ended, and whether the copy to another server is up to date. How old and how big the newest backup of each guest is,
and whether it was checked, it already sees through the cluster.

You find all of it under **Design → Backup**, as **Backup server now** and **Backups of the guests**. If the server has
something set otherwise than the design, such as how many backups it keeps, **Take over into the design** puts it right
there. Nothing changes on the backup server.

StrataProx reads no notes, no names of users and namespaces, and no addresses of other backup servers.

## Several clusters

A project shows only the servers of its own cluster. StrataProx knows them by address and cluster name. The
others are folded under **Connected for other projects**, with the project that uses each one. If one of them does
belong to this cluster, take it over with **Use for this project**.

## Is that safe?

- The key StrataProx gets can start only the collector, which only reads, for a full read or for a quick look: no shell, no forwarding, no
  files.
- StrataProx connects only to a server whose fingerprint you confirmed.
- The root password is used for one connection. It is kept neither in a file nor in the log.
- The newest read is kept in the data folder. It holds names, addresses and serial numbers, the
  operating systems and installed packages of the servers and guests, which known programs run in the guests and the private addresses they talk to ([into a VM only if you allow it](services.md#let-strataprox-look-into-the-guests)), the names of the processes that used most memory when Linux had to kill one, the names of the accounts and what they may do, the firewall rules and the mail addresses that get the
  notifications, but no passwords, keys or values of tokens.

## Take it away

Choose **Remove** beside the server. With its root password, StrataProx also takes the key and the collector off the
server; without it, the connection is only forgotten here. By hand, on the server:

```bash
bash /root/strataprox-reader.sh --remove
```

<details>
<summary>Technical details</summary>

- Connecting installs the collector in `/usr/local/lib/strataprox` and adds a key to root's
  `authorized_keys`.
- Proxmox VE shares root's keys in a cluster, so the key shows up on every server. It works only where the
  block ran.

</details>
