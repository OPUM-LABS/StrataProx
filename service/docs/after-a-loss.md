# After a loss

The whole cluster is gone, after an attack, a fire or because the disks failed, and new servers have to be
set up like the old ones. They do not have to be the same machines.

> [!IMPORTANT]
> The data of your VMs and containers is only in your backups, never in StrataProx.

**You need**

- StrataProx's data. If it is lost too, set up a new StrataProx and put its backup back first:
  [Docker](docker-reference.md#put-a-backup-back) or [Debian container](../DEBIAN.md#back-up).
- The backups of the guests and, if they are encrypted, their key.
- New or erased servers.

Only one server or disk failed? Then use the page **Change** instead.

## Steps

1. **Open the lost project** and go to **Operation → After a loss**.
2. **Choose the last good night.** StrataProx suggests the one before servers or many guests were gone. After
   an attack, take one from before it began.
3. **See what comes back,** and what to look at in the new project.
4. **Make the new project.** The lost one stays as it is.
5. **Finish the design.** Other hardware? Change the servers, network cards and disks there first.
6. **Set it up** like a new cluster: [Set up new servers](new-servers.md), and before that, if the machines are
   empty, [Install Proxmox VE](install-proxmox-ve.md).
7. **Bring the guests back.** From the app it is the last step on the first server; by hand, the script is in
   the deployment plan under **Cluster & storage**. The dry run shows which backup each guest gets. Then
   start the guests one by one, the most important first.
8. **Run the backup server's script once more** and say that all guests are back. Until then it deletes no old
   backup.
9. **Connect the new servers** for the nightly reads: [Read servers](read-servers.md). They have new
   fingerprints, so the old connection no longer works.

## After an attack

- Find out how it began before the new servers go onto the old network.
- Take new installation files from Proxmox, and new passwords and keys everywhere, for StrataProx too:
  [reset its login](login.md#password-or-phone-lost).
- Leave the old disks alone if someone still has to look into it.

## How the guests come back

- Each guest gets its **newest backup from before the night you chose**. If it only has later ones, the script
  names the oldest and leaves the decision to you.
- It goes onto the **server it was on**. If that one is not in the plan any more, onto another.
- Its disks go onto the **storage of before**, or onto the main storage if that one is gone.
- **No guest is started,** also not by HA. A guest that is there is never touched, so you can run the script
  again after something failed.
- At the end it lists guests whose **network is missing,** and those without a backup.
- The deployment plan shows how many guests are back, and which are missing.

This needs a Proxmox Backup Server. With other backups, restore the guests by hand.

## The old backups

| Your backup server                                 | What happens                                                                                                                                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| still runs                                         | Its script asks whether to make a new secret for the cluster: say yes, as the new cluster does not know the old one. If the backups belong to someone else, as with an imported cluster, it also asks whether to hand them over. |
| was installed anew, its disk still has the backups | Mount the disk at `/mnt/datastore/store1` before you run the script, and do not create it anew in the web interface: that erases it. The script then uses it again.                                                              |
| is gone too, but there is an offsite copy          | Set up the new one, then copy the backups back from the offsite server.                                                                                                                                                          |

The cluster script asks for the old encryption key and checks that it fits.

## What does not come back by itself

- The data of the guests: only from the backups.
- Passwords, keys and certificates.
- Users and permissions beyond the admins in the design.
- Firewall rules made in Proxmox VE.

## Be prepared

- Print the encryption key, and keep it away from the cluster.
- Keep a backup of StrataProx where the loss of the cluster cannot reach it. If StrataProx is a container on
  the cluster, its normal backup is not enough.
- Keep an offsite copy of the backups that nobody can delete from the cluster.
- Let the project follow a server (**Operation → History of the servers**), so there are nights to choose from.
