# Login and protection

The first login is on the [start page](../README.md#2-sign-in-for-the-first-time). Everything after it is
on the page **Access** (the key in the top bar). Every change there asks for the password and a code
once more.

## First steps

**Access** lists what a new StrataProx needs once:

1. **Recovery codes:** eight codes for the day the phone is lost. Print them or keep them in a password
   manager.
2. **Time zone:** a container is often set to UTC. One click takes that of the browser.
3. **Backup:** how to [back up with Docker](../DOCKER.md#back-up) or
   [the Debian container](../DEBIAN.md#back-up).
4. **A certificate of your own,** if you like. Then the browser no longer warns.

## Password or phone lost

- **The phone is lost, but you have a recovery code:** use it at the login in place of the code, then set
  up another authenticator under Access.
- **Password lost, or no recovery code:** run this. It ends all sessions and shows a new setup code. The
  projects stay.

  | Installed        | Command                                                          |
  | ---------------- | ---------------------------------------------------------------- |
  | Docker           | `docker compose exec strataprox node strataprox.mjs reset-login` |
  | Debian container | `strataprox reset-login`                                         |

**The codes are never right?** The clock of the computer StrataProx runs on has to be right.

**The setup code is gone?** The same commands with `setup-code` instead of `reset-login`.

## A certificate of your own

Under **Access**, as PEM files. It counts at once.

Or put `tls.crt` and `tls.key` into the data folder (`/var/lib/strataprox`, with Docker the volume
`data`), readable by StrataProx. They are taken at the next start, and a renewed one within a day.

## Good to know

- **Who signed in, and who tried,** is listed under Access, and kept in `sign-ins.json` in the data
  folder: time, address and browser, never what was typed.
- **All sign-ins show the same address?** With Docker Desktop every browser shows up with the address of
  Docker's own network. Nothing is wrong, but StrataProx cannot tell computers apart, and five wrong
  tries make everyone wait. The page says so when it sees it.
- **Behind a reverse proxy,** pass the `Host` header on unchanged. All visitors then have the address of
  the proxy, so failed attempts count for all of them together.

## What protects it

- HTTPS only.
- A password (kept as a scrypt hash) and a one-time code that works once.
- After five failed attempts an address has to wait, up to 15 minutes.
- A login lasts 12 hours and ends when StrataProx restarts.
- Without a login there is only the login page and, before the first login, the setup with its code. Where
  StrataProx sets up servers, also [three addresses for the installer](install-proxmox-ve.md#technical-details).
- It runs as a user of its own and connects only to servers you read or set up.
