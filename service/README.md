# StrataProx in your own network

The same app as on GitHub, handed out by a small service behind a login. It is the base for
reading servers and setting them up from the app (PLAN.md, v2.0); **so far it only has the
login**. Projects stay in the browser, as on GitHub.

Do not make it reachable from the internet.

## In a Debian container (LXC)

1. Create an unprivileged container with Debian 13, 1 core, 512 MB of memory and 4 GB of disk.
2. On your computer, in this repository:

   ```bash
   npm ci
   npm run package:service
   scp strataprox-service.tar.gz root@<Proxmox VE server>:
   ```

   On that server, as a new container allows no SSH login with a password:

   ```bash
   pct push <container ID> strataprox-service.tar.gz /root/strataprox-service.tar.gz
   ```

3. In the container (`pct enter <container ID>`):

   ```bash
   cd /root && tar xzf strataprox-service.tar.gz
   bash strataprox-service/install.sh
   ```

The last lines show the address, the fingerprint of the certificate and the setup code. The same
steps update it; the login stays.

## With Docker

```bash
docker compose up -d --build
docker compose logs strataprox
```

The log shows the fingerprint and the setup code. Put the names and addresses you open it with
into `STRATAPROX_NAMES` in `compose.yaml` before the first start.

## First login

Open `https://<address>:8443`. The browser warns, because the service made its certificate
itself: compare the fingerprint with the one shown at the start. Then enter the setup code,
choose a password and scan the QR code with an authenticator app. The clock of the container has to be right.

- **Own certificate:** put `tls.crt` and `tls.key` into the data folder (`/var/lib/strataprox` or
  the volume `data`), readable by the service, and restart it.
- **Password or phone lost:** run `strataprox reset-login` in the container, with Docker
  `docker compose exec strataprox node strataprox.mjs reset-login`. It ends all sessions and shows
  a new setup code.

## What protects it

- Without a login there are only the login page and, before the first login, the setup with its code.
- Password (scrypt) and a one-time code that works once. After five failed attempts an address has
  to wait, up to 15 minutes.
- A login lasts 12 hours and ends with a restart of the service.
- HTTPS only. The service runs as a user of its own and makes no connection by itself.

Behind a reverse proxy, pass the `Host` header on unchanged. All visitors then have the address of
the proxy, so failed attempts count for all of them together.
