# Build a customer's cluster in staging

You set the servers up at your place, in a copy of the customer's network, and take them there when they are
done. StrataProx does not have to be in that network: it can stay in its own, with a router or firewall
between the two.

```text
 your network 192.0.2.0/24                          copy of the customer's network 198.51.100.0/24
                           ┌────────────────────┐
 StrataProx 192.0.2.10 ────┤ router or firewall ├──── servers 198.51.100.11 to .13
 your browser              └────────────────────┘
                     192.0.2.1            198.51.100.1  the customer's gateway address,
                                                        and DHCP for the installer
```

**You need**

- StrataProx in deploy mode: [Docker](../DOCKER.md#change-a-setting) or
  [Debian container](../DEBIAN.md#allow-it-to-set-up-new-servers). Docker's own network is enough here.
- A router or firewall that can take the customer's gateway address in a VLAN of its own.
- A finished design with the customer's addresses, not with yours.

## 1. Copy the network

1. **Make the customer's VLANs** on your staging switch, with the same numbers and subnets.
2. **Give your router the customer's gateway address,** here `198.51.100.1`. The servers get their final
   addresses during the installation and find StrataProx only through this gateway.
3. **Let the gateway answer ping.** The setup script asks it after changing the network. Without an answer
   it puts the old network back.
4. **Let the router give out addresses** (DHCP) in the network the machines start in, such as
   `198.51.100.200` to `.229`, with the gateway. A request for an address does not pass a router, so
   StrataProx cannot answer it from its own network. A DHCP relay to StrataProx does not work either.

Only the management network needs the way to StrataProx. Those for Corosync, Ceph and storage stay between the
servers.

## 2. Open the firewall

| From        | To                                                 | What for                                           |
| ----------- | -------------------------------------------------- | -------------------------------------------------- |
| StrataProx  | the servers, TCP port 22                           | setting up and reading, over SSH                   |
| the servers | StrataProx, TCP port 8443                          | the installer asks for its answer and reports back |
| the servers | the internet, TCP ports 80 and 443                 | packages of Proxmox VE and Debian                  |
| the servers | DNS and time servers of the plan, ports 53 and 123 | names and the clock                                |

The addresses from DHCP need the way to StrataProx as well, not only the final ones.

Try it from any Linux machine in the copied network, before you start a server:

```bash
curl -kI https://192.0.2.10:8443
```

An answer that begins with `HTTP/` is good.

## 3. Install the servers

Go on as in [Install Proxmox VE](install-proxmox-ve.md). Two things are different:

- Under “Address for the installer (DHCP)”, choose **“The network has a DHCP server already”**. The page
  then also shows which ports have to be open. Go on with “It is ready, go on”.
- Under **“Address of StrataProx for the installer”**, enter `https://192.0.2.10:8443`: the address of
  StrataProx as the servers see it. Take the IP address, unless its name is known in the copied network, too.

If the port the machines start from carries the network tagged, also fill in “VLAN of the installer
(optional)”.

After its first start, a server connects by itself, through the router. Then follow
[Set up new servers](new-servers.md).

## 4. Take them to the customer

1. **End the deployment** once everything is done. That removes its key from the servers.
2. **Shut the servers down** and connect them at the customer's as in the port plan. They keep their addresses.
3. **Finish there what could not be done in staging,** see below.

To go on reading them from your office, StrataProx needs a way to that network, such as a VPN. A customer can
also have a StrataProx of its own.

## What only exists at the customer's

| In the plan                      | In staging                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| DNS server                       | Must answer under the same address, or no package can be installed. Your router can often do that. |
| Time server                      | Good to have under the same address. Ceph needs clocks that agree.                                 |
| Backup server, NAS, SAN          | Take it into staging, or do these steps at the customer's.                                         |
| Mail server for the messages     | Test it at the customer's.                                                                         |
| Domain, such as Active Directory | Set the login up at the customer's.                                                                |

## Questions

| What if …                                                 | Answer                                                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| … the customer uses the same subnet as StrataProx?        | Then they cannot reach each other. Move StrataProx to another subnet, or use one of its own inside the copied network.                                                    |
| … two customers have the same subnet?                     | Build them one after the other, or with a StrataProx of its own for each, in networks that do not see each other. A second deployment with the same addresses is refused. |
| … a machine does not show up under “Machines that asked”? | Its screen shows why. No address: DHCP. No answer from StrataProx: the gateway from DHCP, the firewall, or the address in the ISO.                                        |
| … it is installed, but does not connect?                  | The final address needs the way, too: check the gateway address on your router, and TCP port 22 from StrataProx.                                                          |
| … StrataProx should give out the addresses itself?        | Then it needs a network card in that network: [DHCP for the installer](dhcp.md).                                                                                          |
