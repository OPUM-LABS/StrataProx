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

StrataProx builds the installer ISO only on 64-bit Intel/AMD, because Proxmox's tool exists only for
that.

## DHCP for the installer

Only if StrataProx [installs Proxmox VE by itself](README.md#installing-proxmox-ve-by-itself)
(`STRATAPROX_MODE=deploy`) and the install network has no DHCP server. Behind Docker's own network
StrataProx does not hear the machines that ask for an address, so it needs one of these, both only on
Linux (not with Docker Desktop) and with Docker Compose 2.24.4 or newer:

|                                            | Network of the host                                        | Macvlan                                                                               |
| ------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| What it is                                 | StrataProx uses all network cards of the computer directly | StrataProx gets one more card with an address of its own, only in the install network |
| Good for                                   | A computer or VM just for StrataProx                       | A computer that also runs other containers                                            |
| The computer's card in the install network | needs an address                                           | needs none, only to be up                                                             |
| StrataProx sees                            | every network of the computer                              | the install network and Docker's own                                                  |

In both, StrataProx stays an ordinary user and gets three rights: low ports, network settings, raw
packets. In exchange, `no-new-privileges` is off. DHCP itself stays off until you start it on the
page, on one card, and StrataProx first asks whether another DHCP server answers there.

Both examples have the same computer with two cards:

| Network                    | Card                           | Address of the computer                      | What is there                                                       |
| -------------------------- | ------------------------------ | -------------------------------------------- | ------------------------------------------------------------------- |
| Management, `192.0.2.0/24` | `eth0`, with the default route | `192.0.2.10`                                 | your browser, the servers that run already, the way to the internet |
| Staging, `198.51.100.0/24` | `eth1`                         | `198.51.100.5` (example 1), none (example 2) | the new servers, no DHCP server                                     |

`ip -br address` shows the cards of yours. In both examples, load the second file too:

```bash
curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.host.yaml
curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.macvlan.yaml
```

### Example 1: the network of the host

```text
 management 192.0.2.0/24                          staging 198.51.100.0/24
 browser ───────── eth0 192.0.2.10 ┌────────────┐ 198.51.100.5 eth1 ───────── new servers
                                   │ StrataProx │
                                   └────────────┘  DHCP only here
```

The file `.env`:

```bash
COMPOSE_FILE=compose.yaml:compose.host.yaml
STRATAPROX_MODE=deploy
STRATAPROX_NAMES=strataprox.example.lan,192.0.2.10
```

Then `docker compose up -d`. What happens:

- **StrataProx answers in both networks:** you open `https://192.0.2.10:8443`, the installer uses
  `https://198.51.100.5:8443`. The login page can be reached from staging too.
- **On the page, “DHCP for the installer” lists both cards.** `eth0` is marked “default route”: that
  is the management network, leave it alone. Choose `eth1 · 198.51.100.5/24`.
- **DHCP answers only in staging,** with addresses such as `198.51.100.200` to `.229`. A machine that
  asks in management gets nothing from StrataProx.
- **The installer's address is filled in with `https://198.51.100.5:8443`,** because you chose that
  card.
- **StrataProx connects to servers through the card that leads there:** to new servers through
  `eth1`, to those that run already and to Proxmox's download server through `eth0`.
- **The firewall of the computer counts,** as Docker opens nothing here: allow UDP port 67 and TCP
  port 8443 on `eth1`, and TCP port 8443 on `eth0`.
- `STRATAPROX_PORT` is only a number here, and no other program may use that port.

### Example 2: macvlan

```text
 management 192.0.2.0/24                                         staging 198.51.100.0/24
 browser ── eth0 192.0.2.10:8443 ── Docker's ── ┌────────────┐ ── eth1 (macvlan) ── new servers
                                    network     │ StrataProx │    198.51.100.5
                                                └────────────┘    DHCP only here
```

The file `.env`:

```bash
COMPOSE_FILE=compose.yaml:compose.macvlan.yaml
STRATAPROX_MODE=deploy
STRATAPROX_NAMES=strataprox.example.lan,192.0.2.10
STRATAPROX_INSTALL_CARD=eth1
STRATAPROX_INSTALL_NET=198.51.100.0/24
STRATAPROX_INSTALL_ADDRESS=198.51.100.5
```

`198.51.100.5` has to be free: it belongs to StrataProx, not to the computer. Then
`docker compose up -d`. What happens:

- **StrataProx has two cards of its own:** one in Docker's network, with the default route, and one in
  staging. It sees nothing else of the computer.
- **In management nothing changes:** you open `https://192.0.2.10:8443`, and Docker passes it on.
- **In staging, StrataProx is a machine of its own,** with its own MAC address and
  `https://198.51.100.5:8443`. That port is always 8443; `STRATAPROX_PORT` changes only the one in
  management.
- **On the page, choose the card by its address, `198.51.100.5/24`.** Docker can swap the names `eth0`
  and `eth1` at every start. The other one, such as `172.18.0.2`, is marked “default route”.
- **DHCP answers only in staging,** and the installer's address is filled in as in example 1.
- **StrataProx connects** to new servers directly through its card in staging, to everything else
  through Docker and `eth0`.
- **The computer itself cannot reach `198.51.100.5`,** and the other way round: that is how macvlan
  works. From the computer, use `https://192.0.2.10:8443`.
- **When the computer is a VM,** its hypervisor must allow a second MAC address on that card. On
  Proxmox VE, leave the tick “Firewall” of the card in staging off; on VMware, allow promiscuous mode and
  forged transmits. Wi-Fi cards do not work.

In both examples, StrataProx passes nothing on between the two networks. The machines in staging get
an address, but no gateway, unless you name one on the page.

To take it back, remove the line `COMPOSE_FILE` from `.env` and run `docker compose up -d`.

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

| What you see                                                       | What to do                                                                                                                                                      |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker compose ps` says `unhealthy` or `Restarting`               | `docker compose logs strataprox`: the last lines say why                                                                                                        |
| The setup code is gone                                             | `docker compose exec strataprox node strataprox.mjs setup-code`                                                                                                 |
| Password lost, or the phone without a recovery code                | `docker compose exec strataprox node strataprox.mjs reset-login` ends all sessions and shows a new setup code; the projects stay                                |
| `port is already allocated`                                        | Choose another one: `STRATAPROX_PORT=9443` in `.env`                                                                                                            |
| The page says “Docker keeps StrataProx out of the install network” | [DHCP for the installer](#dhcp-for-the-installer)                                                                                                               |
| The card of the install network is missing in the list             | It needs a link (cable or a running machine) and, with the network of the host, an IPv4 address                                                                 |
| `EACCES: permission denied, open '/data/…'`                        | The files belong to another user: `docker compose run --rm --user 0 --cap-add CHOWN --cap-add DAC_READ_SEARCH --entrypoint chown strataprox -R 1000:1000 /data` |
| The sign-in list shows the same address for everyone               | Docker Desktop hides the addresses; nothing is wrong, but five wrong tries make everyone wait                                                                   |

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
files are read-only. For [DHCP](#dhcp-for-the-installer) there is also `dnsmasq`; without the second
compose file it has no rights and cannot be started.
