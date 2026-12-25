# Say which VMs belong together

People do not call because `sql-erp` is off. They call because “the ERP does not work”. A **service** puts the VMs behind such
a name together, in the order they start. StrataProx then answers in its own words: what stands still, what has to run first,
and whom to call.

## Create one

1. Open **VMs & containers → Services**.
2. **“These look like one service”** shows groups StrataProx found by the names, the pools of Proxmox VE and your moves.
   Take one over, or enter a name and choose **“Add a service”**.
3. Put its VMs in order with the arrows: first what the others wait for, such as the database.
4. Say what it needs from other services, such as the domain controllers, and **whom to call**.

A VM can be in several services. Removing a service never touches its VMs.

A test system may be off without anybody missing it: switch on **“May be switched off”**, and it is not reported.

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
the project, and services are never part of a link you share.
