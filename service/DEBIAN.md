# StrataProx in a Debian container

An LXC container on your Proxmox VE server. With Docker instead: [this guide](DOCKER.md).

## Install

1. **Create the container** on Proxmox VE: unprivileged, Debian 13, 1 core, 512 MB of memory, 4 GB of
   disk. Take 12 GB if it will also [install Proxmox VE](docs/install-proxmox-ve.md) on new servers.

2. **Pack StrataProx** on your computer, in a copy of this repository (needs Node.js):

   ```bash
   npm ci
   npm run package:service
   scp strataprox-service.tar.gz root@<Proxmox VE server>:
   ```

3. **Put it into the container,** on the Proxmox VE server. (A new container allows no SSH login with a
   password, so it goes this way.)

   ```bash
   pct push <container ID> strataprox-service.tar.gz /root/strataprox-service.tar.gz
   pct enter <container ID>
   ```

4. **Install it,** in the container:

   ```bash
   cd /root && tar xzf strataprox-service.tar.gz
   bash strataprox-service/install.sh
   ```

The last lines say what to do now: open the address, compare the fingerprint, enter the setup code.
Then go on with [the first login](README.md#2-sign-in-for-the-first-time).

## Update

Do steps 2 to 4 again. Login, projects and settings stay; everyone signs in again.

## Back up

On Proxmox VE, under **Datacenter → Backup**, add the container to a job. Projects, login and
certificate are in it. To go back, restore the container.

## Allow it to set up new servers

Only in a container of its own in a staging network, never in the one that reads a live cluster:

```bash
bash strataprox-service/install.sh --deploy
```

`--read` instead of `--deploy` takes that back. An update without either keeps what is set.
[What you can do then](docs/new-servers.md)

## Good to know

| What                   | Where                                                          |
| ---------------------- | -------------------------------------------------------------- |
| Data                   | `/var/lib/strataprox`                                          |
| Settings               | `/etc/default/strataprox`, then `systemctl restart strataprox` |
| Log                    | `journalctl -u strataprox`                                     |
| Setup code again       | `strataprox setup-code`                                        |
| Password or phone lost | `strataprox reset-login`                                       |
