# StrataProx with Docker

A ready image for Intel/AMD and ARM. Nothing has to be built. Without Docker:
[Debian container](DEBIAN.md).

## Install

You need Docker with Compose: `docker compose version` must answer. On Proxmox VE, run Docker in a VM,
not on the server itself.

1. **Make a folder and load the compose file:**

   ```bash
   mkdir strataprox && cd strataprox
   curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.yaml
   ```

2. **Say how you will open it.** Use the name and address of this computer:

   ```bash
   echo 'STRATAPROX_NAMES=strataprox.example.lan,192.0.2.10' > .env
   ```

3. **Start it:**

   ```bash
   docker compose up -d
   docker compose logs strataprox
   ```

The log shows the setup code and the fingerprint of the certificate. Go on with
[the first login](README.md#2-sign-in-for-the-first-time).

The commands on this page are for the folder with `compose.yaml`.

## Update

If a passphrase for the [backup](#back-up) is set, the new version makes one before it changes anything.

```bash
docker compose pull && docker compose up -d
```

Projects and login stay; everyone signs in again. To go back to an older version:
[Versions](docs/docker-reference.md#versions).

## Back up

In StrataProx, open **Backup of StrataProx** in the menu: set a passphrase and switch the nightly backup on.
[How it works, and how to restore](docs/back-up-strataprox.md)

The backups go into the volume `strataprox_backups`. Better is a folder on another disk or a NAS, writable by user
1000: write `STRATAPROX_BACKUPS=/mnt/nas/strataprox` into `.env`. StrataProx can also copy each one to another computer.

Without StrataProx you can copy its data folder as well: [the commands](docs/docker-reference.md#copy-the-data-folder)

## Change a setting

Settings are lines in the file `.env`. After a change, run `docker compose up -d`.

| I want to …                                                                                                  | Line in `.env`               |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| use another port                                                                                             | `STRATAPROX_PORT=9443`       |
| let it change servers: [set up new ones](docs/new-servers.md), [create VMs](docs/guests.md), install updates | `STRATAPROX_MODE=deploy`     |
| set the time zone of the nightly read; one chosen in StrataProx counts more                                  | `TZ=Europe/Zurich`           |
| stay on one version                                                                                          | `STRATAPROX_TAG=sha-1a2b3c4` |

[All settings](docs/docker-reference.md#settings)

## DHCP for the installer

Only when StrataProx installs Proxmox VE on empty machines and their network has no DHCP server. It
needs a second compose file: [the steps, with two examples](docs/dhcp.md#with-docker).

## When something does not work

| What you see                                             | What to do                                                                                                              |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `unhealthy` or `Restarting` in `docker compose ps`       | `docker compose logs strataprox`: the last lines say why                                                                |
| The setup code is gone                                   | `docker compose exec strataprox node strataprox.mjs setup-code`                                                         |
| Password lost, or the phone without a recovery code      | `docker compose exec strataprox node strataprox.mjs reset-login` ([what it does](docs/login.md#password-or-phone-lost)) |
| `port is already allocated`                              | Use another port, see above                                                                                             |
| `EACCES: permission denied, open '/data/…'`              | [Repair the owner of the files](docs/docker-reference.md#files-with-the-wrong-owner)                                    |
| “Docker keeps StrataProx out of the install network”     | [DHCP with Docker](docs/dhcp.md#with-docker)                                                                            |
| The list of sign-ins shows the same address for everyone | [Nothing is wrong](docs/login.md#good-to-know)                                                                          |

## Remove it

`docker compose down` stops it and keeps the data.

> [!CAUTION]
> `docker compose down -v` also deletes all projects, the login and the backups in the volume. Only a backup at another
> place brings them back.
