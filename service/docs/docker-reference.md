# Docker: details

For what the [guide for Docker](../DOCKER.md) leaves out. Run the commands in the folder with
`compose.yaml`.

## Settings

All go into `.env`, so `compose.yaml` can be replaced by a newer one. After a change:
`docker compose up -d`.

| Setting              | What it does                                                                                                                    | Without it                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `STRATAPROX_NAMES`   | Names and addresses for its own certificate, separated by commas                                                                | only `localhost` and the container's own |
| `STRATAPROX_PORT`    | Port on this computer; `127.0.0.1:8443` answers only on it                                                                      | `8443`                                   |
| `STRATAPROX_TAG`     | Which image, see [versions](#versions)                                                                                          | `latest`                                 |
| `STRATAPROX_MODE`    | `deploy` may also change servers: [set up new ones](new-servers.md), [create VMs](guests.md), install updates                   | `read`                                   |
| `TZ`                 | Time zone of the nightly read, such as `Europe/Zurich`; one chosen in StrataProx counts more                                    | `UTC`                                    |
| `STRATAPROX_ISOS`    | Folder for the Proxmox VE ISOs, writable by user 1000, such as `/srv/proxmox-isos`                                              | a volume                                 |
| `STRATAPROX_BACKUPS` | Folder for the [backups of StrataProx](back-up-strataprox.md), writable by user 1000, such as `/mnt/nas/strataprox`             | a volume                                 |
| `STRATAPROX_FILES`   | Folder for the [files of customers and projects](projects.md#files), writable by user 1000, such as `/mnt/nas/strataprox-files` | a volume                                 |
| `COMPOSE_FILE`       | A second compose file, for [DHCP](dhcp.md#with-docker)                                                                          | only `compose.yaml`                      |

**Changed names** come only into a new certificate. Its fingerprint is a new one too:

```bash
docker compose up -d
docker compose exec strataprox rm /data/self-signed.crt
docker compose restart
```

## Versions

| Tag            | What it is                                                                |
| -------------- | ------------------------------------------------------------------------- |
| `latest`       | The newest build of `main` that passed all tests, the same as the website |
| `sha-1a2b3c4`  | The build of one commit, to stay on it                                    |
| `1.2.3`, `1.2` | A release, once there are releases                                        |

The first line of `docker compose logs strataprox` names the build that runs. To stay on one, or to go
back to it, write `STRATAPROX_TAG=sha-1a2b3c4` into `.env` and run `docker compose up -d`.

If the newer version changed how the data are written, the older one does not start and says so. It
changes nothing. Then start with an empty data folder and
[restore the backup](back-up-strataprox.md#after-strataprox-was-lost) from before the update.

`docker image prune` removes old images.

## Copy the data folder

The [backup in StrataProx](back-up-strataprox.md) is the easier way, and it is encrypted. This one is a plain copy of
the folder. StrataProx can go on running:

```bash
(umask 077; docker compose exec -T strataprox tar cz -C /data . > strataprox-data.tar.gz)
```

Copy the file to another computer and keep it private: the login and the key of the certificate are in it.

### Put such a copy back

On a new computer, do steps 1 and 2 of [the installation](../DOCKER.md#install), copy the backup into the
folder and skip the first command here. It **deletes what StrataProx has now**:

```bash
docker compose down && docker volume rm strataprox_data
```

```bash
docker compose run --rm --no-deps -T --entrypoint tar strataprox xz -C /data < strataprox-data.tar.gz
```

```bash
docker compose up -d
```

- Do not copy the files with `docker compose cp`: they would belong to the wrong user, and StrataProx
  would not start.
- In Windows PowerShell older than 7.4, `>` damages the backup file when it is made. Use WSL there.

## Files with the wrong owner

`EACCES: permission denied, open '/data/…'` in the log means that the files belong to another user. This
gives them back:

```bash
docker compose run --rm --user 0 --cap-add CHOWN --cap-add DAC_READ_SEARCH --entrypoint chown strataprox -R 1000:1000 /data
```

## Where the data are

| Volume               | What is in it                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `strataprox_data`    | Projects with their older versions, customers, connected servers and their reads, settings, login and certificate. Back this up. |
| `strataprox_isos`    | Downloaded Proxmox VE ISOs. They can be downloaded again.                                                                        |
| `strataprox_backups` | The [backups of StrataProx](back-up-strataprox.md), encrypted.                                                                   |

`docker compose down` keeps all of them. Never let two containers use the same volume.
[How the data are kept](projects.md#how-the-data-are-kept)

## What is in the image

`ghcr.io/opum-labs/strataprox`, for 64-bit Intel/AMD and ARM: Debian 13 with Node.js, OpenSSL and the
OpenSSH client; on Intel/AMD also `xorriso` and
[`proxmox-auto-install-assistant`](https://git.proxmox.com/?p=pve-installer.git) (AGPL-3.0) from
Proxmox's own repository, unchanged. That tool exists only for Intel/AMD, so only there StrataProx can
build the installer ISO.

It runs as user 1000 without any special rights, and its own files are read-only. For
[DHCP](dhcp.md#with-docker) there is also `dnsmasq`; without the second compose file it has no rights and
cannot be started.

## Build the image yourself

In a copy of this repository:

```bash
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```
