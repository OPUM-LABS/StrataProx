# StrataProx in your own network

The same app as on [the website](https://opum-labs.github.io/StrataProx/), behind a login on a computer
of yours. What you get on top:

- **Your projects in one place:** every browser that signs in sees the same ones.
- **It reads your servers** over SSH, also every night: what is wrong, what is due, and where they differ from the plan.
- **It looks for known vulnerabilities** in servers, guests, NAS and firewalls, without telling anybody what you run.
- **It tells you when something needs you,** by email, Gotify, ntfy, Slack and others, and with a bell on every page.
- **Several people and customers:** each sees only their own projects, and a log says who did what.
- **It can set up new servers,** create VMs and install updates, if you allow it.

> [!IMPORTANT]
> StrataProx belongs in your own network. Do not make it reachable from the internet.

## 1. Install it

Choose one. Both can do the same.

|            | [With Docker](DOCKER.md)              | [In a Debian container](DEBIAN.md)         |
| ---------- | ------------------------------------- | ------------------------------------------ |
| Take it if | you have a computer or VM with Docker | you have a Proxmox VE server and no Docker |
| You need   | Docker with Compose                   | a container with Debian 13                 |
| Update     | one command                           | the same commands again                    |

In a hurry, with Docker:

```bash
mkdir strataprox && cd strataprox
curl -fsSLO https://raw.githubusercontent.com/OPUM-LABS/StrataProx/main/compose.yaml
echo 'STRATAPROX_NAMES=192.0.2.10' > .env   # the address of this computer
docker compose up -d
docker compose logs strataprox              # shows the setup code
```

## 2. Sign in for the first time

1. Open `https://<address>:8443`. The browser warns, because StrataProx made its certificate itself.
   Go on if the fingerprint is the one the installation showed.
2. Enter the setup code.
3. Choose a password and scan the code with an authenticator app on your phone.

Then open the page **Settings** (the gear in the top bar). It lists what a new StrataProx needs once, such
as recovery codes and a backup. [More about the login](docs/login.md)

## 3. What do you want to do?

| I want to …                                                        | Page                                                                  |
| ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| find an older version of a project, or a deleted one               | [Projects](docs/projects.md)                                          |
| compare my running servers with the plan                           | [Read servers](docs/read-servers.md)                                  |
| set up new servers from the app                                    | [Set up new servers](docs/new-servers.md)                             |
| take the hardware of empty servers into the design                 | [Read servers without Proxmox VE](docs/read-empty-servers.md)         |
| install Proxmox VE on empty machines                               | [Install Proxmox VE](docs/install-proxmox-ve.md)                      |
| give those machines addresses, as there is no DHCP server          | [DHCP for the installer](docs/dhcp.md)                                |
| build a customer's cluster at my place, in a copy of their network | [Build a customer's cluster in staging](docs/customer-staging.md)     |
| create a VM or container from the app                              | [Create VMs and containers](docs/guests.md)                           |
| move my VMs here from VMware or Hyper-V                            | [Move VMs](docs/move-vms.md)                                          |
| approve a plan with my name                                        | [Checked and approved](docs/own-logo.md#checked-and-approved)         |
| keep signed records, delivery notes and other files                | [Files](docs/projects.md#files)                                       |
| keep commands I need again, filled in from the plan                | [Snippets](docs/projects.md#snippets)                                 |
| show the logo of a customer                                        | [Customers](docs/projects.md#customers)                               |
| put my own logo on the documents                                   | [Your own logo](docs/own-logo.md)                                     |
| say which VMs belong together, and whom to call                    | [Services](docs/services.md)                                          |
| know which vulnerabilities my servers and containers have          | [Known vulnerabilities](docs/security.md)                             |
| back up or restore StrataProx itself                               | [Back up StrataProx](docs/back-up-strataprox.md)                      |
| update StrataProx                                                  | [Docker](DOCKER.md#update) or [Debian container](DEBIAN.md#update)    |
| know whether there is a newer version                              | [Which version runs](docs/versions.md)                                |
| let colleagues or customers in, each only to their own projects    | [Several people](docs/login.md#several-people)                        |
| keep the projects of several customers apart                       | [Customers](docs/projects.md#customers)                               |
| check whether several clusters of a customer fit together          | [Several clusters](docs/projects.md#several-clusters-of-one-customer) |
| move a VM to another cluster of the same customer                  | [Several clusters](docs/projects.md#several-clusters-of-one-customer) |
| get the nightly report by email, Gotify, ntfy, Slack …             | [Messages](docs/projects.md#messages-by-another-way)                  |
| see who did what                                                   | [Who did what](docs/login.md#who-did-what)                            |
| get in again without password or phone                             | [Login](docs/login.md#password-or-phone-lost)                         |
| give the network cards of my servers fixed names                   | [Rename the network cards](docs/network-cards.md)                     |
| set the cluster up again after an attack, a fire or another loss   | [After a loss](docs/after-a-loss.md)                                  |
| know how it is protected                                           | [Login and protection](docs/login.md#what-protects-it)                |
