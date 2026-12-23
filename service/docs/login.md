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
3. **Backup:** how to [back up with Docker](../DOCKER.md#back-up) or
   [the Debian container](../DEBIAN.md#back-up).
4. **A certificate of your own,** if you like. Then the browser no longer warns.

## Several people

**Settings → People → Add someone** makes an account. You choose a name and what the person may do:

| Role          | May                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| Administrator | everything: also set up and connect servers, the nightly email, the certificate, and who can sign in      |
| Editor        | change projects and have the connected servers read; nothing on the servers, nothing in StrataProx itself |
| Viewer        | look at every project; what they change in one is not kept                                                |

StrataProx then shows a link and a code to pass on. The code works once and for a week. With it the person
chooses a password and sets up an authenticator, so you never know either of them.

- **Once someone has accepted, the login asks for a name.** If you set StrataProx up yourself, leave it empty or
  enter `admin`: your account from the start stays as it was.
- **Someone lost phone or password:** choose **Invite again**. The old login no longer counts.
- **Someone leaves:** choose **Remove**. They are signed out at once, and their projects stay.
- **Every role sees every project.** There are no projects for some people only.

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
- **Behind a reverse proxy,** pass the `Host` header on unchanged. All visitors then have the address of
  the proxy, so failed attempts count for all of them together.

## What protects it

- HTTPS only.
- A password (kept as a scrypt hash) and a one-time code that works once.
- After five failed attempts an address has to wait, up to 15 minutes.
- StrataProx itself checks what a role may do, with every request; the page only hides what would be refused.
- A login lasts 12 hours and ends when StrataProx restarts.
- Without a login there is only the login page and, before the first login, the setup with its code. Where
  StrataProx sets up servers, also [three addresses for the installer](install-proxmox-ve.md#technical-details).
- It runs as a user of its own and connects only to servers you read or set up.
