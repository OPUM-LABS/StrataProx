# DHCP for the installer

A machine that starts from [the installer ISO](install-proxmox-ve.md) needs an address before it can ask
StrataProx. If its network has no DHCP server, StrataProx can be one. It is off until you start it.

**In a Debian container** there is nothing to prepare: give the container a second network card in the
install network and install with [`--deploy`](../DEBIAN.md#allow-it-to-set-up-new-servers).
**With a router in between,** StrataProx cannot give out addresses:
[let the router do it](customer-staging.md#1-copy-the-network).
**With Docker,** see [below](#with-docker) first.

## Start it

On the page of the deployment, under “DHCP for the installer”, or in the design when you
[read empty servers](read-empty-servers.md):

1. **Choose the network card in the install network.** The one marked “default route” is most likely your
   LAN: leave it alone.
2. **Check the range,** at most 64 addresses. A gateway and a DNS server are only needed if the machines
   must leave this network to reach StrataProx.
3. **Start.** For 8 seconds StrataProx asks whether another DHCP server answers there. If one does, it does
   not start.

Machines that got an address are listed on the page. The address for the installer ISO is filled in with
that of the chosen card. DHCP stops when you stop it, when the deployment ends or when StrataProx stops. Without
a deployment it also stops when no new server was read for 4 hours.

| It does not work                                     | What to do                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| The card is missing in the list                      | It needs a link (a cable or a running machine) and an IPv4 address                                 |
| “Docker keeps StrataProx out of the install network” | [With Docker](#with-docker)                                                                        |
| Machines get no address                              | Look at the firewall between them and StrataProx: UDP port 67, and TCP port 8443 for the installer |

## With Docker

Behind Docker's own network StrataProx does not hear the machines that ask for an address. Choose one of
two ways. Both need Linux (not Docker Desktop) and Docker Compose 2.24.4 or newer.

|                                            | Network of the host                                        | Macvlan                                                                               |
| ------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Take it for                                | a computer or VM just for StrataProx                       | a computer that also runs other containers                                            |
| What it is                                 | StrataProx uses all network cards of the computer directly | StrataProx gets one more card with an address of its own, only in the install network |
| The computer's card in the install network | needs an address                                           | needs none, only to be up                                                             |
| StrataProx sees                            | every network of the computer                              | the install network and Docker's own                                                  |

**Not sure? Take the network of the host in a VM just for StrataProx.** It has fewer special cases.

### The two examples

Both have the same computer with two cards, one in the management and one in the staging network:

| Network                    | Card                           | Address of the computer                      | What is there                                                       |
| -------------------------- | ------------------------------ | -------------------------------------------- | ------------------------------------------------------------------- |
| Management, `192.0.2.0/24` | `eth0`, with the default route | `192.0.2.10`                                 | your browser, the servers that run already, the way to the internet |
| Staging, `198.51.100.0/24` | `eth1`                         | `198.51.100.5` (example 1), none (example 2) | the new servers, no DHCP server                                     |

`ip -br address` shows the cards of yours.

### Example 1: the network of the host

```text
 management 192.0.2.0/24                          staging 198.51.100.0/24
 browser ───────── eth0 192.0.2.10 ┌────────────┐ 198.51.100.5 eth1 ───────── new servers
                                   │ StrataProx │
                                   └────────────┘  DHCP only here
```

Load the second file, next to `compose.yaml`:

```bash
curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.host.yaml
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
- **`STRATAPROX_PORT` is only a number here,** and no other program may use that port.

### Example 2: macvlan

```text
 management 192.0.2.0/24                                         staging 198.51.100.0/24
 browser ── eth0 192.0.2.10:8443 ── Docker's ── ┌────────────┐ ── eth1 (macvlan) ── new servers
                                    network     │ StrataProx │    198.51.100.5
                                                └────────────┘    DHCP only here
```

Load the second file, next to `compose.yaml`:

```bash
curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.macvlan.yaml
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

### Go back to Docker's own network

Remove the line `COMPOSE_FILE` from `.env` and run `docker compose up -d`.

<details>
<summary>Technical details</summary>

- StrataProx runs `dnsmasq` on the chosen card only (`--interface`, `--bind-interfaces`), so it never
  answers in another network. The check for another DHCP server takes 8 seconds, as dnsmasq needs over 3
  to answer.
- It needs three rights: `CAP_NET_BIND_SERVICE`, `CAP_NET_ADMIN` and `CAP_NET_RAW` (low ports, network
  settings, raw packets).
- **Debian container:** `install.sh --deploy` installs `dnsmasq-base` and gives the rights in
  `/etc/systemd/system/strataprox.service.d/dhcp.conf`. `--read` takes them away.
- **Docker:** the second compose file gives them. StrataProx stays an ordinary user; in exchange,
  `no-new-privileges` is off.

</details>
