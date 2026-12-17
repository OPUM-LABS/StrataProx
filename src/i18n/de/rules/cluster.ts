import type { cluster as en } from '../../en/rules/cluster.ts';
import type { Translation } from '../../types.ts';

export const cluster: Translation<typeof en> = {
  'quorum.ha-single-node': {
    label: 'HA hat einen Cluster zur Verfügung',
    title: 'HA erfordert einen Cluster',
    detail:
      'Hochverfügbarkeit startet Gäste auf anderen Knoten neu. Ein einzelner Host hat keinen weiteren Knoten und kein Quorum, ha-manager kann also nichts tun. Mindestens 3 Knoten (oder 2 + QDevice) einplanen oder HA deaktivieren.',
  },
  'quorum.two-node-no-qdevice': {
    label: '2-Knoten-Cluster hat einen Tie-Breaker',
    title: '2-Knoten-Cluster ohne QDevice',
    detailHa:
      'Bei zwei Stimmen braucht das Quorum beide Knoten: Fällt einer aus, verliert der andere das Quorum, /etc/pve wird schreibgeschützt und HA kann nichts übernehmen. Ein QDevice ergänzen (corosync-qnetd auf einem externen Host).',
    detailNoHa:
      'Fällt ein Knoten aus, verliert der andere das Quorum: /etc/pve wird schreibgeschützt und Gäste lassen sich erst nach einem manuellen `pvecm expected 1` starten. Ein QDevice verhindert das.',
  },
  'quorum.even-no-qdevice': {
    label: 'Gerade Knotenzahl hat einen Tie-Breaker',
    title: (nodes) => `Gerade Knotenzahl (${nodes}) ohne QDevice`,
    detail: (half) =>
      `Eine 50/50-Teilung (z. B. ein ausgefallener Link zwischen den Switches mit je ${half} Knoten auf jeder Seite) lässt beide Hälften ohne Quorum und stoppt HA im ganzen Cluster. Ein QDevice oder eine ungerade Knotenzahl dient als Tie-Breaker.`,
  },
  'quorum.qdevice-odd': {
    label: 'QDevice nur dort, wo es hilft',
    title: 'QDevice bei ungerader Knotenzahl',
    detail:
      'Proxmox rät bei ungerader Knotenzahl von einem QDevice ab: Der Cluster hat bereits eine klare Mehrheit, und das QDevice erhält dann (N−1) Stimmen – damit wird es zum Single Point of Failure für das Quorum. Entfernen oder einen Knoten hinzufügen bzw. entfernen.',
  },
  'quorum.qdevice-placement': {
    label: 'Platzierung des QDevice',
    title: 'QDevice außerhalb des Clusters betreiben',
    detail:
      'corosync-qnetd auf einem Host betreiben, der nicht vom Cluster abhängt (keine VM darin), idealerweise mit getrennter Stromversorgung und eigenen Netzwerkpfaden. Nötig ist nur TCP-Port 5403 zu allen Knoten, keine niedrige Latenz.',
  },
  'quorum.large-cluster': {
    label: 'Clustergröße in komfortablen Corosync-Grenzen',
    title: (nodes) => `Großer Cluster (${nodes} Knoten)`,
    detail:
      'Corosync-Verkehr und Mitgliedschaftsänderungen wachsen mit jedem Knoten. Ab etwa 16 Knoten eigene, redundante Corosync-Links auf eigenen Switches nutzen und eine Aufteilung in mehrere Cluster erwägen.',
  },
};
