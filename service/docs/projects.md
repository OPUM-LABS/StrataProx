# Projects

StrataProx keeps the projects. Every browser that signs in sees the same ones, and a change shows in the
others within a few seconds.

The **Projects** page shows what each project is and how it stands.

StrataProx opens on the page “Customers” if you see several of them. With one project it opens that one, on its page
“Home”, and with more the page “Projects”. A new StrataProx asks how your first project starts. A bookmark of another
page opens that page.

## Customers

Every project and every connection belongs to a customer. Without any, everything is your own.

**Projects → New customer** adds one. The page **Customers** then shows all of them at a glance, and which of them
need you. A click opens the page of one: what is wrong or due, their projects, what happened last, and for
administrators the settings.

| You want to                        | Where it is                                                         |
| ---------------------------------- | ------------------------------------------------------------------- |
| start a project for them           | **New project** on their page                                       |
| give them a project that is there  | **Move to another customer** on its card. Its connections go along. |
| change their number                | **Settings** on their page                                          |
| let somebody see only their things | [Settings → People](login.md#several-people)                        |
| show their logo                    | **Settings** on their page → **Logo**                               |
| send them a report every night     | **Settings** on their page. It says nothing about anybody else.     |
| end it, as they leave              | **Settings** on their page → **This customer leaves**               |

The logo can be a PNG, JPG, WebP or SVG of any size. The browser makes a small picture of it. It is
shown in StrataProx only; the documents carry [your own logo](own-logo.md) or the mark of StrataProx.

### Numbers

Every customer and every project has a number, so two projects with the same name cannot be mixed up. StrataProx fills
them in: customers from `10001`, projects from `100001`. The length tells which is which.

You have numbers of your own? Type them over: for a customer when you add them or in their **Settings**, for a project with
the pencil on its card. Up to 10 digits or letters, with hyphens in between. The next ones then count on from the highest
one. A number belongs to one customer or project only.

You find them in the search, and both together, such as `10001-100001`, on the page of a project, in the name of the
[installer ISO](install-proxmox-ve.md) and on the screen of a server that starts from it.

### Files

Signed handover records, delivery notes, contracts, pictures of a rack, documents from before StrataProx: keep them where
you look for them.

- **For a customer:** on their page, in the box **Files**. It shows everything, that of their projects too.
- **For one project:** **Documentation → Files**.
- **The signed handover record:** in the list for the handover, **Add the signed record**. That also says that it is signed.
- **For one thing in the project:** right where you look at it. The pencil of a file changes later what it is for.

| File for                              | Where to add it                                         |
| ------------------------------------- | ------------------------------------------------------- |
| a server                              | **Operation → Servers**, on the page of the server      |
| a rack                                | **Design → Rooms & power**, in the settings of the rack |
| a switch, a NAS, a UPS, a patch panel | the same page: click the device                         |
| a change                              | **Change**, for the open one and for each finished one  |
| what you order                        | the order list: offers, invoices, delivery notes        |

A file stays with its server when others are removed and the numbers move up. If the server itself goes, the file stays
under **Files** and says whose it was.

**Contracts and warranties:** enter with the pencil when one ends. 30 days before (or 90, or on that day) it is a task under
**Operation**, on the page of the customer and in the nightly message. **Settled** ends the task, a new day begins the next one.

| Good to know       |                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------- |
| Who sees them      | whoever may see the project, or the customer for what belongs to no project           |
| Size               | any kind of file, up to 200 MB each                                                   |
| Shown in a new tab | PDF and pictures. Everything else is only downloaded, never opened by StrataProx.     |
| Removed by mistake | **Bring back**, for 30 days                                                           |
| Backup             | in the [backup of StrataProx](back-up-strataprox.md#what-is-in-it)                    |
| Passwords          | do not keep any in there: the files are not encrypted on the disk, only in the backup |

They are in no shared link and in no project file you export. If a customer leaves, their files are deleted with the rest.

**Another folder,** for example on a NAS:

| StrataProx runs in | How                                                                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker             | `STRATAPROX_FILES=/mnt/nas/strataprox-files` in `.env`, a folder writable by user 1000. Then `docker compose up -d`.                               |
| Debian container   | `STRATAPROX_FILES=/mnt/nas/strataprox-files` in `/etc/default/strataprox`, writable by the user `strataprox`. Then `systemctl restart strataprox`. |

Files that lie in the data folder until then move there at the next start. Between two folders of your own, stop
StrataProx and copy everything, also `strataprox-files.json`: by that StrataProx knows its folder. If a share is not
mounted, the page says so and nothing is written into the empty folder.

### Snippets

Commands and scripts you need again and again, under **Documentation → Snippets**. The search (⌘K or Ctrl K) finds them too.

**What stands in the plan is filled in by itself.** Write a placeholder, and the page shows the command for the open
project and the server you choose:

| Placeholder                                             | Becomes                                                                          |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `{server}`, `{server-ip}`                               | name and management address of the chosen server, or of every server in turn     |
| `{servers}`, `{server-ips}`                             | those of all servers, with spaces between them                                   |
| `{cluster}`, `{domain}`                                 | name of the cluster, domain                                                      |
| `{gateway}`, `{dns}`                                    | gateway of the management network, DNS server                                    |
| `{storage}`                                             | the storage of new VMs                                                           |
| `{backup-server}`, `{backup-storage}`, `{backup-store}` | address of the backup server, its name as a storage in Proxmox VE, its datastore |
| `{today}`                                               | the date                                                                         |
| `{?VM ID}`                                              | asked for each time (**Ask each time**); the name is yours                       |

What the plan does not have is asked for as well. Everything else in braces stays as it is, such as `${VAR}` in a script.

- **For one customer or for all.** Those for all customers are only seen by your own team: administrators, and people with
  rights for every customer or marked as part of the team.
- **StrataProx never runs a snippet.** You copy it.
- **No passwords in there.** Write `{?Password}`, then it is asked for each time. The page warns if something looks like one.

They are in the [backup of StrataProx](back-up-strataprox.md), and in no shared link. If a customer leaves, theirs are deleted.

### Several clusters of one customer

With two projects or more, their page has the box “How the clusters fit together”. It compares the designs, never one
customer with another.

1. **Tick what belongs together.** A test lab or a second version of a design would only cause noise. Among your own
   projects nothing is ticked at first.
2. **Say how they are connected:** not at all, by a line or VPN, or on the same switches.

| It looks for                                           | When                 |
| ------------------------------------------------------ | -------------------- |
| the same names of servers or clusters, the same VM IDs | always, as a hint    |
| two clusters in one place on the backup server         | connected            |
| a backup server too small for all, backups at one time | connected            |
| the same network in several places                     | connected            |
| addresses used twice, one VLAN number for two networks | on the same switches |

What you accept stays accepted until something about it changes. The table below shows what is free for the next cluster,
and a new project for this customer starts with it. Whoever may not see all of their projects reads that not
everything was compared.

**One backup server for several clusters:** give each a namespace (**Design → Backup**), as backups are told apart by the
VM ID only. A new cluster also gets a token and jobs of its own there. For one that runs, it becomes a step of the open
change: new backups go to the namespace, the old ones stay where they are until you delete them.

**Move a VM to another of their clusters:** open it under **VMs & containers** and choose **Move to another cluster**.
StrataProx says what it gets there, what has to be done before, and gives the commands for each step, from server to
server or by a backup. The old one stays, switched off, until you delete it.

To run several clusters day by day, use the Proxmox Datacenter Manager. StrataProx only plans and checks them. Plan it
under **Design → Administration → Datacenter Manager**: on a machine of its own, as a VM, or somewhere else. One is enough for
all clusters of a customer, so the next cluster can take over its address with one click.

When a customer leaves, everything of theirs is deleted for good: projects with all versions, connections and
what was read. Give them their documents first. StrataProx then names the servers that still have its key;
it cannot take that away without their password. Your own backups of StrataProx still hold the data until
they expire, and the list of sign-ins and changes still says that the customer was removed.

## Several people in one project

At the name of the project you see who else has it open. What two people change at the same time is put
together, setting by setting, and each hears what the other changed. If both changed the same setting, what
came first counts; the other one sees both and can choose their own.

## Prepare the next change

Only one change runs on the servers at a time. While it does, you or somebody else can think the next ones through:
**Change → Prepare the next change**. A blue bar at the top then says that you are not looking at the cluster. Nothing you
do there touches the cluster, its design or the change that runs.

- **It builds on the cluster as it will be** after the change that runs. There are no commands yet, only which steps there
  will be and what to order.
- **When its turn comes,** choose **Start it now**. If the same setting was changed in the cluster meanwhile, StrataProx asks
  which value is to count. If the other change was cancelled, only what you prepared is left.
- **Several can wait,** up to 20, and you start them in any order.

**Does something fail while a change is open?** Press **Has something failed?** in the open change, or choose it under **Something
has failed**. The open change then waits, and the steps of the repair come first. Once the repair is finished or cancelled, the
change goes on where it stood. A server that was set up anew gets its steps of the change once more.

A prepared change that you started and then cancel is among the prepared ones again.

**Does the open change wait for something,** such as a delivery? Enter it at the change under **It waits for something**. Then
the nightly report does not remind you of it until that day.

## Get something back

| What happened                            | Where it is                                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I want an older version                  | **Projects → Versions of this project** at the top of every page, or the clock on the project's card: restore it, or add it as a copy. Restoring makes a new version, so it can be undone. |
| I deleted a project                      | At the end of the **Projects** page. The last 50 are kept.                                                                                                                                 |
| Someone else changed it at the same time | Both changes count. A message says what the other one changed.                                                                                                                             |
| StrataProx could not be reached          | Go on working: the browser keeps a copy and sends the changes later.                                                                                                                       |
| This browser had projects before         | The page lists them, to move in or delete. They are not sent by themselves.                                                                                                                |

**How long are older versions kept?** The newest five always. Then one per ten minutes, per hour and per
day, for 30 days. Those before a reset, a restore, the end of a change or a read of other servers stay longer: the last 20.
**“Save a version now”** in the same window keeps the project under a name; the last 50 of these stay.

**The wrong cluster was read into a project?** StrataProx asks before it takes in servers that are not those of the project.
If it is in already, restore the version before. To keep what you changed since, choose the right servers under
**Operation → Today → History of the servers** instead and read them again.

The whole cluster is gone? See [After a loss](after-a-loss.md).

## What happens at night

Every [connected server](read-servers.md) is read once a night, at 02:30 in StrataProx's time zone. You
set the time, and how many days are kept, under **Operation → Today → History of the servers**.

- **A project that follows a server** takes its new facts as a new version that can be undone. The plan
  itself stays as it is.
- **Tasks of the Operation page** that the read proves and that are due, such as looking at the backups,
  are completed. The log of the page says that StrataProx did it.
- **An email** tells what is wrong, due, completed and [open for a loss](after-a-loss.md#be-prepared), if you set it up
  under **Settings → Email after the nightly read**. It is for your own team and names every customer.
  [Each customer](#customers) can get a report of their own.
- **What was begun and does not go on** gets a line in this report, never a message of its own. Every step sets the clock
  back. A round of updates is told the next morning, as a server may still be empty; a change with steps done after 3 days;
  one without any after 2 weeks; a VM that moved and that nobody confirmed after a week.
- **Without a mail server** the same report goes to Gotify, ntfy, Apprise, Slack, Discord or a webhook of your own. See
  [Messages by another way](#messages-by-another-way).
- **The bell** at the top turns yellow and rings when something needs you: a server that could not be read, a collector
  that is too old, a script with a question, a message that did not get through. **Mark as read** makes it quiet; the entry
  stays until it is put right. A small dot means something has ended well. What is read is kept in each browser.

> [!NOTE]
> Use an account that can only send email. Its password is in `mail.json` in the data folder: only
> StrataProx can read it, but so can whoever has the folder or its backup.

## Messages by another way

**Settings → Messages by another way → Add a way.** Then send a test message.

| Where to          | What you enter                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| Gotify            | Address of the server, and the token of an application                                           |
| ntfy              | Address of the server, a topic, and a token if the topic is protected                            |
| Apprise           | The address of a stored configuration of your Apprise API, such as `https://…/notify/strataprox` |
| Slack, Mattermost | The address of an incoming webhook                                                               |
| Discord           | The address of a webhook                                                                         |
| Webhook           | Any address that takes JSON by POST. With a token it sends `Authorization: Bearer …`             |

A webhook gets this:

```json
{
  "source": "strataprox",
  "title": "StrataProx: 2 problems, 1 task due",
  "message": "More about it in StrataProx, on the page Operation.",
  "wrong": true,
  "counts": { "problems": 2, "due": 1, "ready": 0 }
}
```

- **Only how much, or everything:** “Only how much” names no server and no customer. It is the choice for services outside
  your network, and set from the start for ntfy, Slack and Discord.
- **Addresses and tokens** are in `channels.json` in the data folder. The page does not show them again, except the address
  of Gotify and ntfy.
- **It did not get through?** Then the bell says so, and the same news is sent after the next nightly read.
- **It comes once a night,** not at the moment something breaks. For that, use the notifications of Proxmox VE or a
  monitoring tool.

## How the data are kept

<details>
<summary>Files, damaged files, and what happens after a restore</summary>

The data are plain files on purpose, not a database: one StrataProx writes them, every write replaces a
file in one step (a power failure leaves the old version or the new one, never half of one), and a copy
of the folder is a backup.

| In the data folder              | What it is                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `projects/`                     | Each project; a deployment makes its scripts from it                                    |
| `projects/history/`             | Older versions                                                                          |
| `projects/deleted/`             | Deleted projects                                                                        |
| `reads/<server>/`               | One read a day of each server                                                           |
| `customers.json`                | The customers, and what belongs to them                                                 |
| `branding.json`                 | [Your own logo](own-logo.md) and colour, and the licence                                |
| `servers.json`, `reads.json`    | The connected servers, and when they are read                                           |
| `settings.json`                 | The time zone, and which first steps are done                                           |
| `sign-ins.json`                 | Who signed in, and who tried                                                            |
| `deploy/`, `guests/`, `rounds/` | Work on servers                                                                         |
| `isos/`                         | Proxmox VE ISOs; with Docker a volume of its own                                        |
| `tls.crt`, `tls.key`            | The certificate                                                                         |
| `customer-logos/`               | Their logos, made small                                                                 |
| `login.json`, `users.json`      | Who can sign in, and what they may do                                                   |
| `journal/`                      | [Who did what](login.md#who-did-what), a file for each month                            |
| `mail.json`, `channels.json`    | Where the nightly report goes, with password and tokens                                 |
| `security/`                     | The lists of [known vulnerabilities](security.md), and what was found                   |
| `backup.json`, `backup_key`     | How [StrataProx backs itself up](back-up-strataprox.md), and the key for the copy       |
| `backups/`                      | Its backups, unless they go elsewhere                                                   |
| `format`                        | How the folder is written, so an older StrataProx does not start on data of a newer one |

- **A file that cannot be read** is set aside (`….damaged-<time>`) and named in the log. A project then
  comes back from its newest older version.
- **After an older copy of the folder was put back,** newer projects and versions stay in the browsers that have them.
  A browser that meets a StrataProx with other data (replaced, or another one at the same address)
  deletes none of its copies: it lists them to move in.
- **The certificate of the mail server** has to be valid. For one signed by your own authority, name its
  file in `NODE_EXTRA_CA_CERTS` in `/etc/default/strataprox`. With Docker, `.env` is not enough: add the variable and the
  file to the service in a compose file of your own.

</details>
