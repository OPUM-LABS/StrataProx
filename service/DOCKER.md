# StrataProx with Docker

A ready image for 64-bit Intel/AMD and ARM: `ghcr.io/opum-labs/strataprox`. You need Docker with the
Compose plugin (`docker compose version` shows it). Nothing has to be built.

> Do not make StrataProx reachable from the internet. On Proxmox VE, run Docker in a VM, not on the
> server itself. Without Docker there is the [Debian container](README.md#in-a-debian-container-lxc).

## Install

1. **Make a folder and load the compose file:**

   ```bash
   mkdir strataprox && cd strataprox
   curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.yaml
   ```

2. **Say how you will open it.** Put the name and the address of this computer into a file `.env` next
   to `compose.yaml`; StrataProx writes them into its certificate:

   ```bash
   echo 'STRATAPROX_NAMES=strataprox.example.lan,192.0.2.10' > .env
   ```

3. **Start it:**

   ```bash
   docker compose up -d
   docker compose logs strataprox
   ```

   The log shows the fingerprint of the certificate and the setup code.

4. **Open `https://<address>:8443`.** The browser warns, because StrataProx made its certificate
   itself. Go on if the fingerprint is the one from the log. Then enter the setup code, choose a
   password and add an authenticator app.

5. **Page “Access” (the key in the top bar):** it lists what a new StrataProx needs once: recovery
   codes, the time zone, a backup and, if you like, a certificate of your own.

## Settings

All of them go into `.env`, so `compose.yaml` can be replaced by a newer one. After a change:
`docker compose up -d`.

| Setting            | What it does                                                                                     | Without it                               |
| ------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| `STRATAPROX_NAMES` | Names and addresses for its own certificate, separated by commas                                 | only `localhost` and the container's own |
| `STRATAPROX_PORT`  | Port on this computer; `127.0.0.1:8443` answers only on it                                       | `8443`                                   |
| `STRATAPROX_TAG`   | Which image, see [versions](#versions)                                                           | `latest`                                 |
| `STRATAPROX_MODE`  | `deploy` also [sets up new servers](README.md#setting-up-new-servers); only in a staging network | `read`                                   |
| `STRATAPROX_ISOS`  | Folder for the Proxmox VE ISOs, writable by user 1000, such as `/srv/proxmox-isos`               | a volume                                 |

StrataProx takes changed names only into a new certificate. Its fingerprint is a new one too:

```bash
docker compose up -d
docker compose exec strataprox rm /data/self-signed.crt
docker compose restart
```

With Docker, StrataProx offers no DHCP for the installer, and it builds the installer ISO only on
64-bit Intel/AMD, because Proxmox's tool exists only for that.

## What is kept, and where

- **Volume `strataprox_data`:** projects with their older versions, connected servers and their reads,
  the login and the certificate. This is what you back up.
- **Volume `strataprox_isos`:** downloaded Proxmox VE ISOs. They can be downloaded again.

The data are plain files, one per project, not a database. One StrataProx writes them, and every
write replaces the file in one step, so a power failure leaves the old version or the new one, never
half of one. Never let two containers use the same volume.

`docker compose down` keeps both volumes. **`docker compose down -v` deletes them, with all projects.**

## Back up

In the folder of `compose.yaml`; StrataProx can go on running:

```bash
(umask 077; docker compose exec -T strataprox tar cz -C /data . > strataprox-data.tar.gz)
```

The file holds the login and the private key of the certificate, so keep it private. Copy it to
another computer. (In Windows PowerShell older than 7.4, `>` damages the file; use WSL there.)

## Put a backup back

On a new computer, do steps 1 and 2 of the installation first, copy the backup into the folder and
start with the second command here. The first one **deletes what StrataProx has now**:

```bash
docker compose down && docker volume rm strataprox_data
```

```bash
docker compose run --rm --no-deps -T --entrypoint tar strataprox xz -C /data < strataprox-data.tar.gz
```

```bash
docker compose up -d
```

Do not copy the files with `docker compose cp`: they would belong to the wrong user, and StrataProx
would not start.

## Update

Back up first, then:

```bash
docker compose pull && docker compose up -d
```

Projects and login stay; everyone signs in again. `docker image prune` removes old images.

### Versions

| Tag            | What it is                                                                |
| -------------- | ------------------------------------------------------------------------- |
| `latest`       | The newest build of `main` that passed all tests, the same as the website |
| `sha-1a2b3c4`  | The build of one commit, to stay on it                                    |
| `1.2.3`, `1.2` | A release, once there are releases                                        |

The first line of `docker compose logs strataprox` names the build that runs. To stay on one, or to
go back to it, write `STRATAPROX_TAG=sha-1a2b3c4` into `.env` and run `docker compose up -d`.

If the newer version changed how the data are written, the older one does not start and says so. It
changes nothing. Then put back the backup from before the update.

## When something does not work

| What you see                                         | What to do                                                                                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker compose ps` says `unhealthy` or `Restarting` | `docker compose logs strataprox`: the last lines say why                                                                                                        |
| The setup code is gone                               | `docker compose exec strataprox node strataprox.mjs setup-code`                                                                                                 |
| Password lost, or the phone without a recovery code  | `docker compose exec strataprox node strataprox.mjs reset-login` ends all sessions and shows a new setup code; the projects stay                                |
| `port is already allocated`                          | Choose another one: `STRATAPROX_PORT=9443` in `.env`                                                                                                            |
| `EACCES: permission denied, open '/data/…'`          | The files belong to another user: `docker compose run --rm --user 0 --cap-add CHOWN --cap-add DAC_READ_SEARCH --entrypoint chown strataprox -R 1000:1000 /data` |
| The sign-in list shows the same address for everyone | Docker Desktop hides the addresses; nothing is wrong, but five wrong tries make everyone wait                                                                   |

## Remove it

`docker compose down` stops it and keeps the data. `docker compose down -v` also deletes all projects
and the login; there is no way back without a backup.

## Build the image yourself

In a copy of this repository:

```bash
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```

## What is in the image

Debian 13 with Node.js, OpenSSL and the OpenSSH client; on 64-bit Intel/AMD also `xorriso` and
[`proxmox-auto-install-assistant`](https://git.proxmox.com/?p=pve-installer.git) (AGPL-3.0) from
Proxmox's own repository, unchanged. It runs as user 1000 without any special rights, and its own
files are read-only.
