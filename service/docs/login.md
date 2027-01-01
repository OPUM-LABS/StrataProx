# Login and protection

The first login is on the [start page](../README.md#2-sign-in-for-the-first-time). Everything after it is
on the page **Settings** (the gear in the top bar). Changing your own login asks for the password and a code
every time. For people and the certificate you are asked once: then they stay unlocked until nothing was
changed for five minutes, or until you choose **Lock now**.

## First steps

**Settings** lists what a new StrataProx needs once:

1. **Recovery codes:** eight codes for the day the phone is lost. Print them or keep them in a password
   manager.
2. **Time zone:** a container is often set to UTC. One click takes that of the browser.
   With Docker, `TZ=Europe/Zurich` in `.env` sets it from the start; one chosen in StrataProx counts
   more. The times on the pages are always those of your browser's time zone, with 24 hours.
3. **Backup:** set a passphrase, and StrataProx [backs itself up](back-up-strataprox.md) every night.
4. **A certificate of your own,** if you like. Then the browser no longer warns.

## Several people

**Settings → People → Add someone** makes an account. You choose a name and what the person may do:

- **Administrator:** everything, for every customer. Also setting up and connecting servers, the nightly
  email, the certificate, and who can sign in.
- **Chosen customers and projects:** what you choose, and nothing else.

| You choose                | What it gives                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| **All customers**         | Every customer, those you add later too                                                          |
| **One customer**          | All their projects, new ones too, and the connections of these projects                          |
| **One project**           | An exception for this one, in either direction                                                   |
| **Nothing · View · Edit** | View only looks. Edit changes projects and has connected servers read. Neither touches a server. |
| **One of our team**       | Also sees who did what, notes among colleagues, prices and orders. Leave it off for a customer.  |

The closest choice wins: a project before its customer, a customer before “All customers”.

**Somebody new with the same rights?** Choose a colleague under **Same rights as …**. That takes their rights
over once; you can change them before you save, and later changes to one do not touch the other.

StrataProx then shows a link and a code to pass on. The code works once and for a week. With it the person
chooses a password and sets up an authenticator, so you never know either of them.

- **Once someone has accepted, the login asks for a name.** If you set StrataProx up yourself, enter the name
  you gave yourself under **Your name**, or `admin`.
- **Rights count at once,** also for whoever is signed in. A project somebody may no longer see
  disappears from their browser.
- **Someone lost phone or password:** choose **Invite again**. The old login no longer counts.
- **Someone leaves:** choose **Remove**. They are signed out at once, and their projects stay.
- **Have a second administrator.** Otherwise only a command on the server helps when you lose your phone.

Two people can work in one project at the same time. See [Projects](projects.md#several-people-in-one-project).

> [!NOTE]
> As soon as somebody has limited rights, the data folder is marked for this version. An older StrataProx
> then does not start with it, as it would show everybody everything.

## Expert view

For whoever knows Proxmox VE well. Switch on **Expert view** in the menu behind the gear, or find it with the
search.

- **Away:** the score, and the explanations in the design. Each section there has a button **Explain** that
  brings its own back.
- **Open from the start:** the commands to do a step by hand.
- **Under Emergency:** the commands of each step as blocks to copy. Those that only look come first. Those that
  change something come after the text, as it says what has to be done before.
- **The same for everybody:** findings, warnings, the order of the steps and the documents.

It belongs to your account, so it is the same in every browser, and nobody else notices it. In the edition in
the browser it belongs to that browser.

## Who did what

Administrators find the **Log** in the menu behind the gear, or with the search. It says who did what, when,
for which customer, and from which address. You can choose by person, customer and kind, search it, and save
it as a table for a spreadsheet.

| It says                                                     | It does not say                             |
| ----------------------------------------------------------- | ------------------------------------------- |
| Changes of projects, with the names of the settings         | The values. The versions of a project do    |
| Servers connected and removed, scripts started, VMs created | How a script ended. The page it ran on does |
| People, rights, customers, settings, sign-ins               | What somebody only looked at or exported    |
| What somebody tried and may not do                          | Passwords, keys and answers to scripts      |

- **It is kept for a year,** in the folder `journal` of the data folder, and is part of a backup of it.
- **It begins with the version that brought it.** What was done before is not in it.
- **When a customer leaves,** who did something and when stays, without what it was about.
- **Nobody can change it in StrataProx.** Whoever may write in the data folder can.
- **Tell your colleagues.** StrataProx says it to everybody under Settings. In some places the law asks for
  more when a log names people.

## Password or phone lost

- **The phone is lost, but you have a recovery code:** use it at the login in place of the code, then set
  up another authenticator under Settings.
- **You were invited:** ask an administrator to invite you again.
- **Password of the first account lost, or no recovery code:** run this. It ends all sessions and shows a new
  setup code. The projects and the other accounts stay; until the new setup is done, nobody can sign in.

  | Installed        | Command                                                          |
  | ---------------- | ---------------------------------------------------------------- |
  | Docker           | `docker compose exec strataprox node strataprox.mjs reset-login` |
  | Debian container | `strataprox reset-login`                                         |

**The codes are never right?** The clock of the computer StrataProx runs on has to be right.

**The setup code is gone?** The same commands with `setup-code` instead of `reset-login`.

## A certificate of your own

Under **Settings**, as PEM files. It counts at once.

Or put `tls.crt` and `tls.key` into the data folder (`/var/lib/strataprox`, with Docker the volume
`data`), readable by StrataProx. They are taken at the next start, and a renewed one within a day.

## Good to know

- **Who signed in, and who tried,** is listed under Settings, and kept in `sign-ins.json` in the data
  folder: time, address and browser, never what was typed. The versions of a project say who saved them.
- **All sign-ins show the same address?** With Docker Desktop every browser shows up with the address of
  Docker's own network. Nothing is wrong, but StrataProx cannot tell computers apart, and five wrong
  tries make everyone wait. The page says so when it sees it.
- **Signing out takes the projects out of the browser,** in every tab, once StrataProx has the last
  changes. What it does not have yet is named first and waits in the browser for whoever wrote it, also
  when somebody else signs in first. Only closing the page, or a login that has run out, leaves the
  copies in the browser. When somebody else signs in, the other tabs let go of them by themselves. Then choose **Sign out and clear this browser** in the message that says you
  are signed out: on a computer you share, do that.
- **Behind a reverse proxy,** pass the `Host` header on unchanged. All visitors then have the address of
  the proxy, so failed attempts count for all of them together.

## What protects it

- HTTPS only.
- A password (kept as a scrypt hash) and a one-time code that works once.
- After five failed attempts an address has to wait, up to 15 minutes.
- StrataProx itself checks the rights with every request; the page only hides what would be refused. Whoever
  asks for something of another customer gets the same answer as for something that does not exist.
- A login lasts 12 hours and ends when StrataProx restarts.
- Without a login there is only the login page, the page for an invitation and, before the first login, the setup with its code. Where
  StrataProx sets up servers, also [three addresses for the installer](install-proxmox-ve.md#technical-details).
- It runs as a user of its own and connects only to servers you read or set up.
