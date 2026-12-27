# StrataProx in a Debian container

An LXC container on your Proxmox VE server. With Docker instead: [this guide](DOCKER.md).

## Install

1. **Create the container** on Proxmox VE: unprivileged, Debian 13, 1 core, 512 MB of memory, 4 GB of
   disk. Take 12 GB if it will also [install Proxmox VE](docs/install-proxmox-ve.md) on new servers.

2. **Open its console** and paste this. It loads StrataProx and installs it:

   ```bash
   apt-get update && apt-get install -y wget ca-certificates
   cd /root && rm -rf strataprox-service
   wget -O strataprox-service.tar.gz https://opum-labs.github.io/StrataProx/strataprox-service.tar.gz
   tar xzf strataprox-service.tar.gz
   bash strataprox-service/install.sh
   ```

The last lines say what to do now: open the address, compare the fingerprint, enter the setup code.
Then go on with [the first login](README.md#2-sign-in-for-the-first-time).

## Update

Do step 2 again. If a passphrase for the [backup](#back-up) is set, the new version makes one before it changes anything. Login, projects and settings stay; everyone signs in
again.

## Back up

In StrataProx, open **Backup of StrataProx** in the menu: set a passphrase and switch the nightly backup on. Give it
another place than this container: a copy on another computer, or a mount point.
[How it works, and how to restore](docs/back-up-strataprox.md)

You can also back up the whole container: on Proxmox VE, under **Datacenter → Backup**, add it to a job. Projects, login and
certificate are in it. To go back, restore the container.

## Allow it to set up new servers

StrataProx only reads until you allow more. After this it can set up new servers, and on a running cluster it can create VMs and
containers, install updates and do the other work it has a button for. For that it asks for the root password of the server, which it does not store.

Set up new servers from a container of its own in a staging network, not from the one that reads your live cluster.

```bash
bash /root/strataprox-service/install.sh --deploy
```

`--read` instead of `--deploy` takes that back. An update without either keeps what is set.
[What you can do then](docs/new-servers.md)

## Good to know

| What                                | Where                                                          |
| ----------------------------------- | -------------------------------------------------------------- |
| Data                                | `/var/lib/strataprox`                                          |
| Settings                            | `/etc/default/strataprox`, then `systemctl restart strataprox` |
| Log; its first line names the build | `journalctl -u strataprox`                                     |
| Setup code again                    | `strataprox setup-code`                                        |
| Password or phone lost              | `strataprox reset-login`                                       |

<details>
<summary>The container has no internet, or you want to pack StrataProx yourself</summary>

**No internet in the container:** load the package on the Proxmox VE server and put it into the container.
(A new container allows no SSH login with a password, so it goes this way.) Then install it there. The
container still needs a Debian mirror for `nodejs`, `openssl` and `openssh-client`, unless they are
installed already.

```bash
wget -O strataprox-service.tar.gz https://opum-labs.github.io/StrataProx/strataprox-service.tar.gz
pct push <container ID> strataprox-service.tar.gz /root/strataprox-service.tar.gz
pct enter <container ID>
```

```bash
cd /root && rm -rf strataprox-service && tar xzf strataprox-service.tar.gz
bash strataprox-service/install.sh
```

**Pack it yourself,** in a copy of this repository, also from an older commit (needs Node.js). It makes
`strataprox-service.tar.gz`:

```bash
npm ci
npm run package:service
```

</details>
