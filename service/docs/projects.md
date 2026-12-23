# Projects

StrataProx keeps the projects. Every browser that signs in sees the same ones, and a change shows in the
others within a few seconds.

The **Projects** page shows what each project is and how it stands.

## Get something back

| What happened                            | Where it is                                                                                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| I want an older version                  | The clock on the project's card on the **Projects** page: restore it, or add it as a copy. Restoring makes a new version, so it can be undone. |
| I deleted a project                      | At the end of the **Projects** page. The last 50 are kept.                                                                                     |
| Someone else changed it at the same time | You see their version. Yours is a project of its own, “… (from this browser)”.                                                                 |
| StrataProx could not be reached          | Go on working: the browser keeps a copy and sends the changes later.                                                                           |
| This browser had projects before         | The page lists them, to move in or delete. They are not sent by themselves.                                                                    |

**How long are older versions kept?** The newest five always. Then one per ten minutes, per hour and per
day, for 30 days. Those before a reset, a restore or the end of a change stay longer.

The whole cluster is gone? See [After a loss](after-a-loss.md).

## What happens at night

Every [connected server](read-servers.md) is read once a night, at 02:30 in StrataProx's time zone. You
set the time, and how many days are kept, on the **History** panel in the Operate stage.

- **A project that follows a server** takes its new facts as a new version that can be undone. The plan
  itself stays as it is.
- **Tasks of the Operation page** that the read proves and that are due, such as looking at the backups,
  are completed. The log of the page says that StrataProx did it.
- **An email** tells what is wrong, due, completed and [open for a loss](after-a-loss.md#be-prepared), if you set it up: “Email after the nightly read” on
  the Operation page.

> [!NOTE]
> Use an account that can only send email. Its password is in `mail.json` in the data folder: only
> StrataProx can read it, but so can whoever has the folder or its backup.

## How the data are kept

<details>
<summary>Files, damaged files, and what happens after a restore</summary>

The data are plain files on purpose, not a database: one StrataProx writes them, every write replaces a
file in one step (a power failure leaves the old version or the new one, never half of one), and a copy
of the folder is a backup.

| In the data folder  | What it is                                                                              |
| ------------------- | --------------------------------------------------------------------------------------- |
| `projects/`         | Each project; a deployment makes its scripts from it                                    |
| `projects/history/` | Older versions                                                                          |
| `projects/deleted/` | Deleted projects                                                                        |
| `reads/<server>/`   | One read a day of each server                                                           |
| `format`            | How the folder is written, so an older StrataProx does not start on data of a newer one |

- **A file that cannot be read** is set aside (`….damaged-<time>`) and named in the log. A project then
  comes back from its newest older version.
- **After an older backup was put back,** newer projects and versions stay in the browsers that have them.
  A browser that meets a StrataProx with other data (replaced, or another one at the same address)
  deletes none of its copies: it lists them to move in.
- **The certificate of the mail server** has to be valid. For one signed by your own authority, name its
  file in `NODE_EXTRA_CA_CERTS` in `/etc/default/strataprox`.

</details>
