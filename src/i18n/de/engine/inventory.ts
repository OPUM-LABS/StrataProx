import type { Translation } from '../../types.ts';
import type { inventory as en } from '../../en/engine/inventory.ts';

const mediaLabel = { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' } as const;

export const inventory: Translation<typeof en> = {
  osdLayout: (count, sizeTb, media) => `${count} × ${sizeTb} TB ${mediaLabel[media]}`,
  hostDiffers: (host, planned) =>
    `Der Server nennt sich „${host}“; im Plan heißt dieser Server „${planned}“.`,
  ports: (plan, server) => `Ports: ${plan} im Plan → ${server} am Server`,
  portsSame: (ports) => `Ports wie geplant: ${ports}`,
  portLayoutReset:
    'Ihre eigene Port-Zuordnung beginnt neu, weil sie sich auf Ports bezieht, die sich ändern.',
  allServers: 'Der Plan nutzt auf jedem Server dieselben Ports, daher gilt das für alle.',
  names: (names) => `Port-Namen: ${names}`,
  namesSame: 'Port-Namen wie geplant',
  badName: (name) =>
    `„${name}“ kann StrataProx in der Netzwerkkonfiguration nicht verwenden (1–15 Buchstaben, Ziffern, - oder _).`,
  unknownSpeed: (name) =>
    `Die Geschwindigkeit von ${name} ist unbekannt (kein Link, keine unterstützten Modi); sie zählt als 1 GbE.`,
  slowLink: (name, now, max) =>
    `${name} läuft mit ${now}, unterstützt aber ${max}: Kabel oder Switch-Port prüfen.`,
  ceph: (plan, server) => `Ceph-Disks: ${plan} im Plan → ${server} frei am Server`,
  cephSame: (layout) => `Ceph-Disks wie geplant: ${layout}`,
  noFreeDisks:
    'Keine freien Disks für Ceph: Jede Disk hat Partitionen, ein Dateisystem oder LVM. Die Ceph-Disks bleiben wie geplant.',
  mixedDisks:
    'Die freien Disks unterscheiden sich in Größe oder Typ; die häufigste Art wird verwendet.',
  usedDisks: (names) => `Belegt, für Ceph nicht gezählt: ${names}`,
};
