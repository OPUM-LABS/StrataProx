# Back up StrataProx itself

StrataProx knows your projects, your servers and every night it has read. It can back all of that up by itself,
into one encrypted file. This is not the backup of your VMs.

You find it in the menu under **Backup of StrataProx**. Only administrators see it.

## Set it up

1. **Set the passphrase.** Every backup is encrypted with it. StrataProx does not keep it, and without it nobody
   can open a backup, you neither. Write it down and keep it outside StrataProx.
2. With the first passphrase, **“Back up every night” is on**. Choose another time if that one does not suit you.
3. **Give the backups another place** than the disk StrataProx is on: a [folder](#another-folder) on another disk,
   or a [copy on another computer](#a-copy-on-another-computer). The page tells you as long as neither is there.

## How many are kept

| You choose               | What stays                                | At the start |
| ------------------------ | ----------------------------------------- | ------------ |
| “Newest backups”         | the last ones, one for every night        | 7            |
| “And one per week, for”  | the newest one of each of the last weeks  | 4            |
| “And one per month, for” | the newest one of each of the last months | 6            |

- Older ones are deleted, here and at the copy.
- **What you made by hand** or added from a file stays until you delete it.
- Of those made before a restore or an update, the last three of each stay.
- They are counted by what is there, not by the calendar. After a long time switched off, none is lost at once.

## What is in it

| Part             | What it is                                                                     |
| ---------------- | ------------------------------------------------------------------------------ |
| Projects         | with their customers, snippets, older versions and the deleted ones            |
| Files            | [of customers and projects](projects.md#files), beside the nightly backups     |
| Connections      | the servers StrataProx reads, with every kept night, and its key               |
| People           | who can sign in, with rights, password and authenticator (never in clear text) |
| Settings         | mail and messages, certificate, logo, times                                    |
| Log              | [who did what](login.md#who-did-what)                                          |
| Open deployments | servers that are being set up right now                                        |

Left out is what can be downloaded again: the ISOs and the lists of known vulnerabilities.

**The files of customers** go once each, encrypted, into the folder `files` beside the backups. So the nightly
backups stay small. Always move or copy both together; the copy on another computer has them too. A backup you make
by hand has the files inside, so that one alone is enough to take along.

**“Back up now”** makes one at once, with everything or only what you choose. With chosen projects, only the
connections they use go in, without the key that reads all servers. It opens with the same passphrase as the others.

Each backup is read back after it was written. If one does not work, StrataProx tries again twice, an hour apart.
Then the bell and your [messages](projects.md#messages-by-another-way) say so. One that was missed because
StrataProx was off is made up for.

## Restore

1. Choose **Restore …** beside a backup, or **Restore from a file …** first.
2. Enter the passphrase it was made with. It is only opened and compared, nothing changes yet.
3. Choose what happens with the things that are here and in the backup: “Keep what is here” or “Take the state of
   the backup”. You can change every line.
4. Choose **Restore**. StrataProx first makes a backup of how it is now, so you can go back.

| What                         | What happens                                                                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A project that is here too   | You choose: leave it, take the one of the backup, or keep both. Two versions are never mixed. The one of today stays among its older versions. |
| Something deleted here since | It is shown, but not ticked: it may have been deleted on purpose.                                                                              |
| A connection                 | It answers at once if the key of StrataProx is the same. Otherwise connect it once more.                                                       |
| Files of customers           | Those that are missing here are added. The page says how many are in the list but not to be found.                                             |
| Kept nights                  | Those that are missing here are added.                                                                                                         |

### People and their logins

**An old password never comes back to life on a StrataProx that is in use.** Whoever can sign in today keeps
today's password, authenticator and rights. Somebody who is only in the backup is shown, but not ticked. If you
bring them back, they get a new invitation.

Only on a new StrataProx, where nobody but you can sign in yet, the logins of the backup can come back. Leave out
whoever has gone since then.

## After StrataProx was lost

1. Install it again with [Docker](../DOCKER.md) or as a [Debian container](../DEBIAN.md), and sign in with a new
   login of your own.
2. The first page asks whether you have a backup. Choose **Restore a backup**, then **Restore from a file …**. If a copy is
   on another computer, set that up at the bottom of the page and choose **Look what is there**.
3. Enter the passphrase and restore everything.

Open deployments come back locked. Their own passphrase opens them.

## Another folder

It is a folder of the computer or container StrataProx runs in.

| StrataProx runs in | What to do                                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Docker             | `STRATAPROX_BACKUPS=/mnt/nas/strataprox` in `.env`, a folder writable by user 1000. Then `docker compose up -d`. |
| Debian container   | Add a mount point to the container, writable by the user `strataprox`, and enter its path on the page.           |

The folder must not be inside the data folder.

## A copy on another computer

A NAS or any computer with SSH is enough.

1. Enter its address, an account there and a folder. Use an account that is only for this.
2. Compare the fingerprint with the one on that computer.
3. Enter the password of the account once. StrataProx puts a key there with it and does not keep the password. The
   key can only transfer files. You can also put the line there by hand.

The files are encrypted, so nobody can read them there. But whoever controls StrataProx can delete them too. If you
want to be safe from that, let the other computer make snapshots.

## Before an update

When another version starts for the first time, it makes a backup before it changes anything. That needs a
passphrase that was set.
