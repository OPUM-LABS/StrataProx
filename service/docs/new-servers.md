# Set up new servers

StrataProx runs its scripts on new servers, one after the other, instead of you copying them. You see
every step, and each script runs as a dry run first.

> [!WARNING]
> Set up new servers from a StrataProx of its own in a staging network, not from the one that reads your live cluster. A server that
> already has guests is refused.

**You need**

- StrataProx in deploy mode: [Docker](../DOCKER.md#change-a-setting) or
  [Debian container](../DEBIAN.md#allow-it-to-set-up-new-servers).
- A finished design. The project must be kept by StrataProx, not only in one browser.
- New servers with Proxmox VE and nothing else on them. Empty machines?
  [Install Proxmox VE](install-proxmox-ve.md) first. Installed already? Say so in the design under
  “The servers are”: then the deployment has no step for it and asks for no ISO.

Empty servers can also tell the design what is in them first:
[Read servers without Proxmox VE](read-empty-servers.md).

StrataProx can be in another network than the servers:
[Build a customer's cluster in staging](customer-staging.md).

## Steps

In the deployment plan, open the stage **“Set up the servers”**. If it is not there, choose **“From the app”** on the Overview. “Step by step” at the top always shows the one thing to do now, with a button that goes
there. What cannot be done yet is locked and says why.

1. **Start** and choose a passphrase. It protects the key made for this deployment.
2. **Connect** each server after comparing the fingerprint. The first time StrataProx asks for its root
   password, uses it once to put its key there, and keeps it nowhere. A server StrataProx installed from its
   ISO connects by itself after its first start.
3. **Without a password:** run the block shown below the servers in a root shell of the server, then connect.
4. **Run the scripts** in the order shown, each first as a dry run: the setup script on every server, the
   cluster script on the first one, then the others join.
5. **Backup server and QDevice witness,** if planned, before the storage. For the witness, confirm its
   fingerprint and run its block there.
6. **The cluster script once more,** for the storage.
7. **End the deployment.** That removes the key from the servers and deletes it.

Steps tick themselves, from the output of the scripts and from what StrataProx reads on the servers.
What a script left out, such as a password or a disk that holds data, stays open. Under **Verify**,
“Read the servers again” compares them with the plan and lists only what differs.

## Questions

| What if …                                                                   | Answer                                                                                                                                                                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| … the connection breaks, or StrataProx restarts?                            | The script goes on by itself, and its questions wait on the page. After a restart, unlock the key.                                                                                                         |
| … a disk still holds data?                                                  | It is never used. “Choose disks to clear” shows the other disks of a server that StrataProx installed in this deployment.                                                                                  |
| … I want to repeat a step?                                                  | On the server, under “Check or repeat a step”.                                                                                                                                                             |
| … the cluster was lost, but the backup server still has its backups?        | They are kept. The backup server's script asks whether to use them again, and deletes no old backup until all guests are back. The cluster script asks for the old encryption key and checks that it fits. |
| … the backup server was installed anew, but its disk still has the backups? | Mount the disk at `/mnt/datastore/store1` before you run the script. Do not create the disk anew in the web interface: that erases it.                                                                     |
| … a tick is wrong?                                                          | Take it off. It stays off.                                                                                                                                                                                 |
| … a server is gone while a script is marked as running?                     | You can still end the deployment.                                                                                                                                                                          |
| … a deployment is refused?                                                  | Another open one plans a server with the same name or address. End that one first.                                                                                                                         |
| … the project of a deployment is gone?                                      | The Projects page lists it, to end it there.                                                                                                                                                               |

To remove StrataProx's access by hand, on the server:

```bash
bash /root/strataprox-deploy.sh --remove
```

## Is that safe?

- **A server in use is refused:** StrataProx's key is installed only if the server has no guests, is in no
  cluster and has no storage besides the installer's. Before every step this is checked again, also that
  it has its planned name.
- **Before disks are erased,** the page shows them with their serial numbers and wants the name of the
  server typed in.
- **A script that changes something** can only be started right after its own dry run.
- **Passwords** asked for by a script are not written to the output.
- **Whoever controls StrataProx while the key is unlocked controls the new servers.** “Lock the key” or a
  restart makes the passphrase necessary again.

<details>
<summary>Technical details</summary>

**Deployments**

- Each project has its own, with its own key, passphrase and ISO. A project shows only its own, and a new
  or reset project starts with none. The Projects page marks those with an open deployment.
- The key is stored encrypted with your passphrase.
- The output of the last 50 runs is kept in the data folder until the deployment ends.

**Scripts**

- The key on the server is bound to one script. It runs what StrataProx sends as root, after its checks.
- A newer StrataProx puts its version of that script on a server before the next step, so the block runs
  only once per server. Servers set up before this came need the block once more.
- Once one server is set up, the page offers to do the same on the others, side by side,
  with the answers you gave on the first one. It answers only the questions it lists there; anything else
  waits for you, a problem stops it, and the page has to stay open.
- After every script the page reads the changed servers by itself, so the plan knows their disks and
  state.
- The Overview names the next thing across all stages.

**Joining the cluster**

- It needs no password: the first server gets the key of the joining one, which trusts only the
  fingerprint confirmed on the page.
- The QDevice witness gets no key of the deployment, only `corosync-qnetd` and the first server's key, by
  a block run there by hand or with its root password, used once. The cluster script then trusts only the
  witness's confirmed fingerprint.

**Proxmox Backup Server**

- One of its own, with its address in the IP plan, is set up here too, at any time before the storage. One
  that is a VM of the cluster still runs its script by hand.
- Its script makes the cluster's token and hands the secret to StrataProx, which gives it to the storage
  step. The secret is kept in memory only until then, and is never shown or written to the output.
- Its check is another one: that it is a Proxmox Backup Server with no datastore besides the planned one.

**Clearing disks**

- The script on the server lists the disks, clears only the chosen ones, and looks at each again right
  before.
- It never offers the disks of the running system, nor disks over a network, a SAN or USB.
- On a server in a cluster it leaves out what one of its storages names, and every Ceph disk, except one
  that carries the ID of another, earlier cluster. It says which it left out. If the settings of the
  cluster cannot be read, it clears nothing.
- It removes what marks the old data. It does not overwrite every sector.

</details>
