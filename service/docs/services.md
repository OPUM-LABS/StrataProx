# Say which VMs belong together

People do not call because `sql-erp` is off. They call because “the ERP does not work”. A **service** puts the VMs behind such
a name together, in the order they start. StrataProx then answers in its own words: what stands still, what has to run first,
and whom to call.

## Create one

1. Open **VMs & containers → Services**.
2. **“These look like one service”** shows groups StrataProx found by the names, the pools of Proxmox VE, your moves, and
   by [who uses whom](#let-strataprox-look-into-the-guests). Take one over, or enter a name and choose
   **“Add a service”**.
3. Put its VMs in order with the arrows: first what the others wait for, such as the database.
4. Say what it needs from other services, such as the domain controllers, and **whom to call**.

A VM can be in several services. Removing a service never touches its VMs.

A test system may be off without anybody missing it: switch on **“May be switched off”**, and it is not reported.

## Let StrataProx look into the guests

StrataProx can see which programs run in a guest, such as SQL Server or nginx, and which guests use each other. From that
it suggests services, says what a service needs (**“Seen on the servers”**), and in which order its VMs should start.
You take each hint over or decline it. The name people use, and whom to call, only you know.

| Guest      | How StrataProx looks                                                                                    | Allowed by       |
| ---------- | ------------------------------------------------------------------------------------------------------- | ---------------- |
| Container  | from its server; nothing is run in it                                                                   | nothing to allow |
| Linux VM   | the guest agent hands out the open connections and the name servers; nothing is run in it               | a tag on the VM  |
| Windows VM | the guest agent **runs two commands**, `sc.exe query` and `netstat.exe`; they only show, change nothing | a tag on the VM  |

1. Unfold **“Look into VMs for better suggestions”** and choose the VMs. Each needs the QEMU guest agent.
2. Press the button for the server, or run the command shown. The VMs get the tag `strataprox-services`; the tags they
   have stay.
3. If the servers are connected, StrataProx reads them right away. Otherwise read them again.

To end it, take the tag away, on the same page or in Proxmox VE.

**Good to know**

- It is a look at one moment. What two VMs only do at night can be missing.
- Only IPv4 connections to private addresses count (10.x, 172.16 to 172.31, 192.168.x, 100.64 to 100.127).
- Remote access, monitoring and backup make no service, so they are left out.
- **Its guest agent does not allow it?** RHEL, AlmaLinux and Rocky Linux block reading files at first
  (`/etc/sysconfig/qemu-ga`). Whether to open that is up to you.
- **It says that no guest was looked into?** Then the script on your servers is from before: update it under
  **Operation → Connections**.

## Where it helps

| Page                             | What it says                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| Emergency                        | **“A service does not work”**: whom to call, what it needs, and its VMs with their state, in order |
| Today and the nightly report     | a service that is off, or runs only in part                                                        |
| Updates, and taking a server out | which services stand still during it, and whom to tell before                                      |
| A server                         | which services stop if it fails, and whether they start again by themselves                        |
| Ready for a loss                 | whether each service would come back whole, or which VM has no good backup                         |
| Emergency sheet                  | all services in their order, with whom to call; the other documents have them without the people   |
| Setting up again after a loss    | the VMs of the services are restored first, in this order                                          |

What StrataProx says of a service is as old as the last read of the servers. It is no live monitoring.

## Let Proxmox VE start them in this order

**“In which order everything starts”** can hand the order over to Proxmox VE, as `Start/Shutdown order` of each VM. StrataProx
sets it when you press the button for a server; the commands are there for whoever prefers them. It only sets this one
value, and waiting times you set yourself stay.

- The order counts on each server for itself: no server waits for the VMs of another.
- A VM only starts by itself when “Start at boot” is on. StrataProx says which ones are not, and changes nothing there.
- VMs under high availability are started without an order, so they are left out.

## Who sees it

Whoever may see a project sees its services. **Whom to call** and the note are hidden from people who may not read the notes of
the project, and services are never part of a link you share. Neither is who uses whom.
