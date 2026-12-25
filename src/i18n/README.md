# Translations

`en/*.ts` define every key; `de/*.ts` must match them (`Translation<typeof en>`), so a missing
key or a wrong function signature fails `tsc`. Components read texts with `const t = useT()`.

- Plain texts are strings; texts with numbers, names or plurals are functions:
  `capacity: (tb: string) => \`${tb} usable\``. Never build sentences by concatenating keys.
- Texts with inline markup (code, links, bold) are functions returning JSX in `.tsx` catalogs
  only if unavoidable; prefer splitting around the markup (`before` / `after` keys).
- Validation messages stay English in the schema (they also validate imported files);
  `t.common.validationError(message)` translates them for display.
- Documents (Markdown, Word, PDF) are translated too; they can have a language of their own.
- A text can hold lists: a line that begins with `- ` or `1. ` becomes one (`src/lib/textBlocks.ts`).

## German glossary

Follow the German Proxmox VE GUI. Product and protocol names stay as they are.

| English                  | Deutsch                                          |
| ------------------------ | ------------------------------------------------ |
| server (never “node”)    | Server                                           |
| storage (generic)        | Speicher                                         |
| datacenter               | Rechenzentrum                                    |
| high availability        | Hochverfügbarkeit (HA)                           |
| backup                   | Backup                                           |
| replication              | Replikation                                      |
| bond, bridge, VLAN, VNet | unchanged (der Bond, die Bridge, das VLAN)       |
| switch                   | Switch (der)                                     |
| NIC / interface          | NIC / Interface (Netzwerkschnittstelle in prose) |
| health check             | Prüfung                                          |
| finding                  | Befund                                           |
| risk / accept risk       | Risiko / Risiko akzeptieren                      |
| deployment plan          | Bereitstellungsplan                              |
| step (wizard)            | Schritt                                          |
| recommended              | empfohlen                                        |
| copies (Ceph size)       | Kopien                                           |
| usable / raw capacity    | nutzbare / Brutto-Kapazität                      |

Corosync, Ceph, OSD, ZFS, FRR, OpenFabric, OSPF, QDevice, Quorum, Fencing, SDN, EVPN, VXLAN,
MTU, LACP, MLAG and PBS stay as they are. Prefer the neutral infinitive style of the Proxmox GUI
("Name eingeben"); where a pronoun is unavoidable, use the informal "du" (du, dein, dir,
with the verb to match: "du wählst"), never "Sie". German UI text uses a decimal
comma (1,92 TB); generated configs and commands keep the dot.
