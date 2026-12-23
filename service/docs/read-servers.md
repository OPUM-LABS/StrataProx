# Read servers

StrataProx fetches the facts of your running servers over SSH, so you need no file from the collector. It
changes nothing on them.

## Connect a server

Wherever the app takes a collector file (“Import cluster”, “Read from servers…”, “Verify”), choose
**Read over SSH**:

1. **“Connect a server”** shows a block of commands. Run it in a root shell of the server. In a cluster,
   one server is enough.
2. **Enter the address** and compare the fingerprint with the one the block printed.
3. **“Read now”** loads the result.

**“The server does not accept the key”?** Run the block under the message on that server, then choose
**Read now** again. There is no need to remove the server. The key can be gone because the server or StrataProx was
installed anew, or because a second StrataProx was connected to the same cluster: only the last one keeps its key.

You can read the same servers as often as you like. A new read replaces the one before.

From then on the server is also [read every night](projects.md#what-happens-at-night).

## The backup server

Connect the Proxmox Backup Server in the same way, with the same block. StrataProx then reads every night
whether its datastores have room, how its jobs ended and whether the copy to another server is up to date. How old
the newest backup of each guest is, and whether it was checked, it already sees through the cluster.

## Several clusters

A project shows only the servers of its own cluster. StrataProx knows them by address and cluster name. The
others are folded under **Connected for other projects**, with the project that uses each one. If one of them does
belong to this cluster, take it over with **Use for this project**.

## Is that safe?

- The key StrataProx gets can start only the collector, which only reads: no shell, no forwarding, no
  files.
- StrataProx connects only to a server whose fingerprint you confirmed.
- The newest read is kept in the data folder. It holds names, addresses and serial numbers, the
  names of the accounts and what they may do, the firewall rules and the mail addresses that get the
  notifications, but no passwords, keys or values of tokens.

## Take it away

On the server:

```bash
bash /root/strataprox-reader.sh --remove
```

<details>
<summary>Technical details</summary>

- The block installs the collector in `/usr/local/lib/strataprox` and adds a key to root's
  `authorized_keys`.
- Proxmox VE shares root's keys in a cluster, so the key shows up on every server. It works only where the
  block ran.

</details>
