# StrataProx in your own network

The same app as on GitHub, handed out by a small service behind a login. It can also read your
servers over SSH and, in a staging network, do the dry run of the setup on new servers (PLAN.md,
v2.0). It keeps the projects, so every browser that signs in sees the same ones.

Do not make it reachable from the internet.

## In a Debian container (LXC)

1. Create an unprivileged container with Debian 13, 1 core, 512 MB of memory and 4 GB of disk
   (12 GB if it installs Proxmox VE on new servers: every ISO takes about 1.6 GB).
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

The last lines say what to do now: open the address, compare the fingerprint, enter the setup code. The same
steps update it; the login stays.

## With Docker

There is a ready image, `ghcr.io/opum-labs/strataprox`. [The guide for Docker](DOCKER.md) has the
installation, settings, backup, update and what to do when something does not work.

## First login

Open `https://<address>:8443`. The browser warns, because the service made its certificate
itself: compare the fingerprint with the one shown at the start. Then the page asks for the setup
code, a password and a code from an authenticator app, one after the other. The clock of the
container has to be right. `strataprox setup-code` in the container shows the setup code again, with
Docker `docker compose exec strataprox node strataprox.mjs setup-code`.

- **Page “Access” (the key in the top bar):** another password, another authenticator, eight
  recovery codes for a lost phone, who is signed in and who tried. Every change asks for the password
  and a code once more. The list is in `sign-ins.json` in the data folder: time, address and browser,
  never what was typed.
- **Own certificate:** on the page “Access”, as PEM files; it counts at once. Or put `tls.crt` and
  `tls.key` into the data folder (`/var/lib/strataprox` or the volume `data`), readable by the
  service: they are taken at the next start, and a renewed one within a day.
- **First steps:** “Access” lists what a new StrataProx needs once: recovery codes, its time zone
  (in a container often UTC; one click takes that of the browser), a backup of its data folder.
- **With Docker, addresses can be hidden:** with Docker Desktop every browser shows up with the
  address of Docker's own network. Then five wrong tries make everyone wait, and the list of sign-ins
  cannot tell computers apart. The page says so when it sees it.
- **Password lost, or the phone without a recovery code:** run `strataprox reset-login` in the container, with Docker
  `docker compose exec strataprox node strataprox.mjs reset-login`. It ends all sessions and shows
  a new setup code.

## Projects

The service keeps the projects: every browser that signs in sees the same ones, and a change in
one shows in the others within a few seconds. The browser keeps a copy, so changes made while the
service cannot be reached wait there and are sent later.

- If a project was changed in another browser in the meantime, the page shows that version and
  keeps its own changes as a project of its own, “… (from this browser)”. Nothing is lost.
- Projects a browser had before it knew the service are not sent by themselves: the page lists
  them, to move in or delete.
- The data folder holds each project in `projects/`, its older versions in `projects/history/` (the
  newest five, then one per ten minutes, hour and day for 30 days; those before a reset, a restore or
  the end of a change stay longer)
  and deleted projects in `projects/deleted/` (the last 50). These are plain files on purpose, not a
  database: one service writes them, each write replaces a file in one step, and a copy of the folder
  is a backup. `format` says how the folder is written, so an older version does not start on data of
  a newer one. Back up the data folder to back up the
  projects. A deployment makes its scripts from the project kept here.
- Every connected server is read once a night (02:30 in StrataProx's time zone; set the time and
  how many days are kept on the History panel in the Operate stage). One read a day is kept in
  `reads/<server>/`. A project that follows a server takes the facts of its servers from each
  night's read, as a new version that can be undone; the plan itself stays as it is.
- The nightly read also completes the tasks of the Operation page that it proves and that are due,
  such as looking at the backups. The log of the page says that StrataProx did it.
- “Email after the nightly read” on the Operation page sends what is wrong, due and completed, if you
  set it up. The settings with the password are in `mail.json` in the data folder, which only the
  service can read, but whoever has the folder or its backup can too: use an account that can only
  send email. The certificate of the mail server has to be valid; for one signed by your own
  authority, name its file in `NODE_EXTRA_CA_CERTS` in `/etc/default/strataprox`.
- The Projects page shows what each project is and how it stands. The clock on a card restores an older version (as a new one, so
  it can be undone) or adds one as a copy; deleted projects come back at the end of the page.
- A browser that meets a service with other data (replaced, or another container at the same
  address) deletes none of its copies: it lists them to move in. The same goes for an older backup of
  the data folder that is put back: newer projects and newer versions stay in the browsers that have
  them.
- A file of the data folder that cannot be read is set aside (`….damaged-<time>`) and named in the log.
  A project then comes back from its newest older version.

## Reading servers

Wherever the app takes a collector file (“Import cluster”, “Read from servers…”, “Verify”), it also
has **Read over SSH**:

1. “Connect a server” shows a block for a root shell of the server. It installs the collector in
   `/usr/local/lib/strataprox` and adds a key to root's `authorized_keys`. In a cluster, one server is
   enough.
2. Enter the address, and compare the fingerprint with the one the block printed.
3. “Read now” starts the collector and loads the result.

- The key can start only the collector, which changes nothing: no shell, no forwarding, no files.
- The service connects only to a server with the confirmed host key.
- The newest read of each server is kept in the data folder. It holds names, addresses and serial
  numbers, but no passwords or keys.
- Proxmox VE shares root's keys in a cluster, so the key shows up on every server. It works only where
  the block ran.
- To take it away: `bash /root/strataprox-reader.sh --remove` on the server.

## Setting up new servers

Only in a container of its own in a staging network, never in the one that reads a live cluster.
Install the service with `bash strataprox-service/install.sh --deploy` (with Docker
`STRATAPROX_MODE=deploy` in `.env`); `--read` takes that back, and updates without an option keep it. The
deployment plan then has a switch “By hand” / “From the app” on its Overview; from the app, its
stage “Set up the servers” does what follows. A Proxmox Backup Server of its own, with its address
in the IP plan, is set up there too; one that is a VM of the cluster still runs its script by hand.

Each project has its own deployment, with its own key, passphrase and ISO; a project shows only its
own, and a new or reset project starts with none. A project must be kept by the service (not only in
one browser) to be deployed. Two open deployments never plan the same server: one whose names or
addresses another deployment already uses is refused until that one ends. The Projects page
marks projects with an open deployment and lists those whose project is gone, to end them there.

1. “Start” makes a key for this deployment and stores it encrypted with your passphrase.
2. Run the block in a root shell of every new server. It installs the key only if the server has no
   guests, is in no cluster and has no storage besides the installer's. Or connect the server first
   and let the service run it with the root password, used for this one connection and kept nowhere.
3. Connect each server after comparing the fingerprint. The service then checks that the server
   takes the key; if not, run the block there and connect again.
4. Follow the order shown on the page: the setup script on every server, the cluster script on the
   first one, the others join, then the cluster script again for the storage. After every script the
   page reads the changed servers by itself, so the plan knows their disks and state. A
   script can only be started right after its own dry run.
5. The backup server, at any time before the storage: its script, first as a dry run. It makes the
   cluster's token and hands its secret to the service, which gives it to the storage step of the
   cluster script. The secret is kept in memory only, until that step has used it, and is never
   shown or written to the output.
6. The QDevice witness, before the storage: confirm its fingerprint, then run its block there.
7. “End the deployment” removes the key from the servers and deletes it. It can always be ended,
   also while a script is still marked as running on a server that is gone.

“Step by step” at the top of the page shows which of these steps are done and the one thing to do
now, with a button that goes there. What cannot be done yet is locked and says why; each server
offers only its current step, and earlier ones under “Check or repeat a step”.

The steps of the whole plan tick themselves: a script's steps from its output, and what a read of
the servers proves (network, repository, cluster, backup storage) from that read. A part the script
left out, such as a password or a disk that holds data, stays open. A tick you take off stays off.
The Overview names the next thing across all stages. Under “Verify”, “Read the servers again”
compares them with the plan and lists only what differs.

### Installing Proxmox VE by itself

For servers that have no Proxmox VE yet, “Install Proxmox VE by itself” comes before step 2:

1. Set the root password of the installed servers. The service keeps only its hash (SHA-512 crypt).
2. Build one ISO for all servers on the page: the service downloads a Proxmox VE ISO (9.2 or newer;
   9.3 when the management network has a VLAN) from Proxmox, checks it against Proxmox's SHA-256
   list and builds it with Proxmox's tool, with its address, its certificate's fingerprint and a
   token in it. Then download it. Without internet in the container, upload the Proxmox VE ISO
   instead. The Proxmox VE ISOs stay in the service for every project until you remove them on
   the page; the built ISO goes when the deployment ends. About 1.6 GB per Proxmox VE ISO, and
   as much again for each project's built one.
   `install.sh --deploy` installs the tool from Proxmox's repository (with a low priority, so it
   replaces no Debian package), the Docker image has it; it exists only for 64-bit Intel/AMD.
   If the port the machines boot from carries the install network tagged, give its VLAN; the
   installer then asks in it (needs a Proxmox VE ISO 9.3 or newer). The network settings of each
   server are not in the ISO but in its answer.
3. Boot a machine from it in a network with DHCP (or with StrataProx's own, see below). It asks the
   service and is only listed, with its serial number and ports; it gets no answer and installs
   nothing.
4. Assign it to a planned server: its management port and its boot disks, by device name (`sda sdb`)
   or by a pattern for their serial number or model. Then restart it from the ISO within 2 hours. It
   gets its answer once and installs with the final name and address. If the 2 hours run out before
   it asked, nothing is broken: take it back and assign it again. After it got its answer they no
   longer matter.
5. At the end it reports its SSH host key, which the service pins for that server, and restarts. If
   it starts from the ISO again, its console says so: remove the ISO and type `exit` there. At its
   first start from the disk it runs the block of step 2; StrataProx notices that start by itself
   while the page is open. Go on with step 3 for it.
6. To install a server once more, click “Install again” on its machine and go on from step 4. When it
   reports its new host key, StrataProx forgets what was done on that server before.

- **DHCP for the installer (optional, off by default):** if the install network has no DHCP
  server, StrataProx can be one. On the page, choose the network card in the install network (a
  card with the default route, most likely the LAN, is marked and warned about), a range of at
  most 64 addresses and, if needed, a gateway and DNS server. Before it starts, StrataProx asks on
  that network whether another DHCP server answers, and does not start if one does. It runs
  dnsmasq on that card only (`--interface`, `--bind-interfaces`), so in a container with a card in
  the LAN and one in the install network it never answers in the LAN. It stops when you stop it,
  when the deployment ends or when StrataProx stops. The ISO's address then defaults to
  StrataProx's address on that card. `install.sh --deploy` installs `dnsmasq-base` and gives the
  service three rights for it (`CAP_NET_BIND_SERVICE`, `CAP_NET_RAW`, `CAP_NET_ADMIN`, in
  `/etc/systemd/system/strataprox.service.d/dhcp.conf`); `--read` takes them away. With Docker
  it needs the network of the host or a macvlan: [the guide](DOCKER.md#dhcp-for-the-installer) has
  an example for both. The check for another DHCP server takes 8 seconds, as dnsmasq needs over 3 to
  answer.
- **Where the Proxmox VE ISOs are kept:** `isos` in the data folder, with Docker the volume
  `isos` (`/isos`). To keep them on a disk of your own, mount a folder there: with Docker
  `STRATAPROX_ISOS=/srv/proxmox-isos` in `.env` (writable by user 1000), in an LXC container a
  mount point at `/var/lib/strataprox/isos` writable by the user `strataprox`, or another folder
  set as `STRATAPROX_ISOS=` in `/etc/default/strataprox`. An ISO copied into it by hand shows up
  and is checked against Proxmox's list once.
- Downloading the ISO and Proxmox's list are the only connections to the internet, and only when
  you click.
- `/install/answer`, `/install/done` and `/install/first-boot/…` are the only addresses that answer
  without a login: the installer cannot sign in. Each needs its token, and at most 30 requests a
  minute from one address are taken. The token of the ISO can be read by anyone who has the ISO:
  it only lets a machine be listed and an assigned one get its answer, once.
- Report and first-boot script are taken up to a day after the answer, each with a token of its
  own server.

- The script bound to the key checks before every step that the server has no guests, is in no other
  cluster and has its planned name. It runs what the service sends as root. On the backup server it
  checks instead that it is a Proxmox Backup Server with no datastore besides the planned one.
- A newer service puts its version of that script on a server before the next step, so the block
  runs only once per server. Servers set up before this came need the block once more.
- A script that changes something runs on the server on its own: a lost connection or a restart of
  the service does not stop it. Its questions wait for an answer on the page. After a restart of
  the service, unlock the key and it follows the script again.
- “Choose disks to clear” appears on a server StrataProx installed in this deployment whose other
  disks still hold data. The script on the server lists them, clears only the chosen ones, and looks
  at each again right before. It never offers the disks of the running system, nor disks over a
  network, a SAN or USB, and it does nothing on a server in a cluster. It removes what marks the old
  data, it does not overwrite every sector.
- Before disks are erased, the page shows them with their serial numbers and wants the name of the
  server typed in. A disk that holds data is never used.
- Passwords asked for by a script are not written to the output.
- Joining needs no password: the first server gets the key of the joining one, which trusts only
  the host key confirmed on the page. The same holds for the QDevice: its witness gets no key of the
  deployment, only corosync-qnetd and the first server's key, by a block run there by hand or with
  its root password, used once. The cluster script then trusts only the witness's confirmed host key.
- So whoever controls the service while the key is unlocked controls the new servers. “Lock the key”
  or a restart of the service makes the passphrase necessary again.
- The output of the last 50 runs is kept in the data folder until the deployment ends.
- By hand: `bash /root/strataprox-deploy.sh --remove` on the server.

## Creating VMs and containers

With `--deploy`, the page of a planned guest can create it on a server that runs, also in a cluster
StrataProx did not set up.

- StrataProx signs in with the root password. It keeps no key on the server, and the password is
  used for these connections only and never stored. A server that takes only keys over SSH needs the
  commands on the page instead.
- First it checks the server and shows every command: the ID is free in the whole cluster, and
  storage, network, ISO, template and folders are there. It runs only what was just shown (at most
  30 minutes ago), and checks again right before.
- It creates; it never changes or removes a guest that is there. When a step fails it stops and shows
  what is left to do.
- The script goes on when the connection breaks. Its log is `/var/log/strataprox-create-<ID>.log`.
- Afterwards the servers are read once, so the project knows the guest.
- Confirmed host keys are kept in `guests/hosts.json` in the data folder; another one is reported.

## What protects it

- Without a login there are only the login page and, before the first login, the setup with its code.
  In a container that sets up servers, also the installer's addresses (see above).
- Password (scrypt) and a one-time code that works once. After five failed attempts an address has
  to wait, up to 15 minutes.
- A login lasts 12 hours and ends with a restart of the service.
- HTTPS only. The service runs as a user of its own and connects only to servers you
  read or set up.

Behind a reverse proxy, pass the `Host` header on unchanged. All visitors then have the address of
the proxy, so failed attempts count for all of them together.
