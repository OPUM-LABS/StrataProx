# After a loss

The whole cluster is gone, after an attack, a fire or because the disks failed, and new servers have to be
set up like the old ones. They do not have to be the same machines.

> [!IMPORTANT]
> The data of your VMs and containers is only in your backups, never in StrataProx.

**You need**

- The lost project, from one of these:
  - StrataProx itself, if it is still there.
  - Its backup, [restored in a new one](back-up-strataprox.md#after-strataprox-was-lost). It has every kept night.
  - The rescue file, opened in a new one under **Projects → New project → A project file**. It has only the last read.
- The backups of the guests and, if they are encrypted, their key.
- New or erased servers.

Only one server or disk failed? Then use the page **Change** instead.

## Steps

1. **Open the lost project** and go to **Operation → Backup & loss**.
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
- Passwords, second factors, keys, certificates and the values of API tokens.

Users, permissions and firewall rules come back with the guests, if the read of that night has them. An old collector
does not read them: when the bell says that it is too old, set the connection up again. The firewall stays off until you have looked at its rules and switch it on.

## Be prepared

**Operation → Backup & loss** shows under “Ready for a loss?” what would be missing today, from top to bottom:

| What                                    | Who checks it                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| A state to go back to                   | StrataProx: does the project follow a server, and was it read?                                                                          |
| A backup of every guest                 | StrataProx, from the last read. The jobs of Veeam it cannot see.                                                                        |
| Backups that survive the loss           | StrataProx, from the design: a copy at another place?                                                                                   |
| The key of the backups on paper         | You. Without it, encrypted backups cannot be read.                                                                                      |
| The backup of StrataProx itself         | StrataProx, for administrators: [does it back itself up](back-up-strataprox.md), and to another place?                                  |
| A rescue file                           | You download it there. After a month or a change of the design, take a new one.                                                         |
| Passwords, certificates, second factors | You. StrataProx never has them, nor the values of API tokens.                                                                           |
| The emergency sheet on paper            | You. Enter **Who helps** under **Documentation** first. Print it again once a year, or when servers, addresses or phone numbers change. |
| A rehearsal                             | You, once a year.                                                                                                                       |

- **The nightly report** tells the open points too, if you have set up the email or
  [another way](projects.md#messages-by-another-way). For the same point it sends no second one.
  What you accepted as a risk is left out.
- **The rescue file** is the project with its last read. It has names and addresses in it, but no passwords.
  Keep it off the cluster, for example with the printed key.
- **It does not replace a backup of StrataProx,** which also has every kept night. If StrataProx runs on the
  cluster, keep that [backup](back-up-strataprox.md) elsewhere.
- **The offsite copy** must be one that nobody can delete from the cluster. An attacker tries that first.

## Rehearse it

Once a year, on spare machines or virtual ones. It shows whether the key fits, whether the backups can be read,
and how long it takes.

> [!WARNING]
> The rehearsal makes a second cluster with the **same names and addresses** as yours. Use a network with no
> connection to the real one, not even over the backup server. Never erase or connect a server that is in use.

1. **Set up a network of its own:** a switch without an uplink, or a bridge without a network card for virtual
   machines.
2. **Put a copy of the backups into it:** set up a second Proxmox Backup Server in the real network, let it
   copy a few guests (a sync job), and move it over. Once it is there, give it the address the design has for the backup server. Your real one
   stays where it is.
3. **Set up a second StrataProx** in that network, and open the **rescue file** there. That also shows whether
   the file is enough.
4. **Follow the [steps](#steps)** as if it were real. Take the encryption key from the **paper**.
5. **Bring a few guests back,** start them, and look whether their data are there. Restore only what fits.
6. **Write down** how long it took and what was missing.
7. **Erase the test machines** before they go back into any network.
8. In the **real** project, press **Rehearsed today**.

Virtual machines are enough for that. They need nested virtualization to start guests in them.
