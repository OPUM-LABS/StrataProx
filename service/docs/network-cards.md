# Rename the network cards

Proxmox VE used to take the names of the network cards from Linux: `enp34s0f0`, `eno1`. They come from the place of the card
in the server, so an update of the kernel or a new card can change them, and then the server has no network. Proxmox VE 9
has a tool that pins names like `nic0` to the card itself. StrataProx leads you through it on servers that run already.
New servers get such names when StrataProx sets them up.

You find it under **Change → Common changes → Rename the network cards**, or with the search: “rename”.

## What StrataProx adds to the tool

- **The same name for the same network.** The tool numbers the cards in the order Linux found them, so `nic1` can be another
  network on each server. StrataProx looks at which bridge or bond a card is in and proposes one name for all servers. You can
  change every name.
- **One server at a time**, as with updates: its guests move away, it gets the new names and restarts, StrataProx reads it
  and checks it, and the guests come back.
- **A look before.** The script only looks at first. It stops when changes to the network wait already, when a card is another
  one than expected, or when a file uses the old names that the tool does not change.
- **A way back.** Before and after the restart, one command takes the old names back. When the server reaches neither the
  gateway nor another server within 5 minutes after its restart, it does that by itself and restarts once more.

## StrataProx does it, or you do

When StrataProx [may change servers](new-servers.md), an administrator has a button for every step: move the guests away,
prepare the names, restart, bring the guests back. After the restart StrataProx waits for the server, reads it and shows the
check. Under each button are the commands, if you would rather run them yourself. The same goes for **Install updates** and
**Test a restore**.

- It asks for the root password of the server. The password stays in the open page for 30 minutes at most, so that you enter
  it once, and is stored nowhere. A server that takes only keys over SSH needs the commands.
- A step runs on the server by itself. If the connection breaks, or you leave the page, it goes on, and StrataProx finds it
  again.
- It does not restart a server as long as a guest runs there.
- **Back** leads to the step before, also to an earlier server or to the choice of the names. That changes nothing on the
  servers; every step can be run again. To give a server its old names back, use **Take it back**.

## What you need

- Proxmox VE 9 on every server that gets new names
- a read of the servers, not older than a day
- a way to the server that does not need its network: the console of its remote maintenance, or a screen and a keyboard

> [!WARNING]
> Between the preparation and the restart, do not use **Apply Configuration** or **Revert** under System → Network, and do
> not apply the SDN of the datacenter. The names are in the settings by then, but not on the cards yet: the server would lose
> its network. If it happened, `bash /root/strataprox-nic-names.sh --undo` at the console puts it right.

## What stays for you

The script names the places where an old name still stands and that nobody changes for you: firewall rules of the datacenter,
`post-up` lines, your own scripts, and settings of a monitoring. A card that is named `nic…` already keeps its name, as the
tool pins each card only once.

It does not work on a server where the SDN uses a card directly (a fabric), or where files in `/etc/network/interfaces.d`
name one. The script says so and changes nothing.

<details>
<summary>Technical details</summary>

- The script runs `pve-network-interface-pinning generate --interface … --target-name …` for each card, and checks what came
  out: a `.link` file for each card, and no old name left in `/etc/network/interfaces.new`.
- The files from before are in `/root/strataprox-nic-names` until you tidy up with `--done`.
- The service `strataprox-nic-names` does the check after the restart. It removes itself when the network is there.

</details>
