// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { cluster as en } from '../../en/rules/cluster.ts';
import type { Translation } from '../../types.ts';

export const cluster: Translation<typeof en> = {
  'cluster.pve-eol': {
    label: 'Der Plan nutzt eine unterstützte Version',
    title: 'Proxmox VE 8 wird nicht mehr unterstützt',
    detail:
      'Es bekommt seit August 2026 keine Updates mehr, auch keine Sicherheitskorrekturen. Neue Server mit Proxmox VE 9 planen.',
  },
  'quorum.site-loss': {
    detailQdeviceWay: (letter) =>
      `Fällt Raum ${letter} aus, erreichen die übrigen Server das QDevice nicht mehr: Ihr Management-Netz hängt am Switch dort. Damit fehlen auch seine Stimmen, und es gibt keine Mehrheit. Verbinde das Management-Netz mit einem Switch in jedem Raum.`,
    detailQdeviceSwitch: (letter) =>
      `Das QDevice hängt nur an einem Switch, und der steht in Raum ${letter}: Fällt der Raum aus, fehlen seine Server und die Stimmen des QDevice, und dem anderen Raum fehlt die Mehrheit. Verbinde das QDevice mit einem Switch in jedem Raum.`,
    detailSwitches: (letter, count) =>
      `${count > 1 ? 'Beide Switches stehen' : 'Der einzige Switch steht'} in Raum ${letter}. Ohne ihn verlieren die Server im anderen Raum das Netz und einander, egal was die Stimmen sagen. Stell in jeden Raum einen Switch.`,
    label: 'Der Cluster übersteht den Verlust eines Raums',
    titleBoth: 'Der Verlust jedes Raums stoppt den Cluster',
    detailBothNoQdevice:
      'Mit gleich verteilten Servern hat kein Raum allein die Mehrheit: Fällt ein Raum aus oder nur die Verbindung zwischen ihnen, steht der ganze Cluster. Ein QDevice in einem dritten Raum hinzufügen, von beiden Räumen über einen eigenen Weg erreichbar.',
    detailBoth:
      'Kein Raum behält allein die Mehrheit der Stimmen, auch nicht mit dem QDevice. Server so verschieben, dass die Räume gleich gross sind und das QDevice im dritten Raum entscheidet.',
    detailOneOdd: (letter) =>
      `Raum ${letter} hält die Mehrheit der Stimmen: Der Cluster übersteht nur den Verlust des kleineren Raums. Ein QDevice in einem dritten Raum hinzufügen, von beiden Räumen über einen eigenen Weg erreichbar: Bei ungerader Serverzahl hält es eine Stimme weniger, als es Server gibt, und hält jeden Raum beschlussfähig.`,
    detailQdeviceHere: (letter) =>
      `Das QDevice steht in Raum ${letter}: Fällt dieser Raum aus, fehlen seine Server und die Stimmen des QDevice, und dem anderen Raum fehlt die Mehrheit. Das QDevice in Raum C stellen, von beiden Räumen über einen eigenen Weg erreichbar.`,
    titleOne: (letter) => `Der Verlust von Raum ${letter} stoppt den Cluster`,
    detailOne: (letter) =>
      `Raum ${letter} hält die Mehrheit der Stimmen: Der Cluster übersteht nur den Verlust des kleineren Raums. Um jeden Raum zu überstehen, die Server gleich verteilen und ein QDevice in einem dritten Raum hinzufügen.`,
  },
  'quorum.ha-single-node': {
    label: 'HA hat einen Cluster zur Verfügung',
    title: 'HA erfordert einen Cluster',
    detail:
      'Hochverfügbarkeit startet Gäste auf anderen Servern neu. Ein einzelner Host hat keinen weiteren Server und kein Quorum, ha-manager kann also nichts tun. Mindestens 3 Server (oder 2 + QDevice) einplanen oder HA deaktivieren.',
  },
  'quorum.two-node-no-qdevice': {
    label: '2-Server-Cluster hat ein QDevice',
    title: '2-Server-Cluster ohne QDevice',
    detailHa:
      'Bei zwei Stimmen braucht das Quorum beide Server: Fällt einer aus, verliert der andere das Quorum, /etc/pve wird schreibgeschützt und HA kann nichts übernehmen. Ein QDevice ergänzen (corosync-qnetd auf einem externen Host).',
    detailNoHa:
      'Fällt ein Server aus, verliert der andere das Quorum: /etc/pve wird schreibgeschützt und Gäste lassen sich erst nach einem manuellen `pvecm expected 1` starten. Ein QDevice verhindert das.',
  },
  'quorum.even-no-qdevice': {
    label: 'Bei gerader Serverzahl gibt es ein QDevice',
    title: (nodes) => `Gerade Serverzahl (${nodes}) ohne QDevice`,
    detail: (half) =>
      `Eine 50/50-Teilung (z. B. ein ausgefallener Link zwischen den Switches mit je ${half} Servern auf jeder Seite) lässt beide Hälften ohne Quorum und stoppt HA im ganzen Cluster. Ein QDevice oder eine ungerade Serverzahl gibt einer Hälfte die Mehrheit.`,
  },
  'quorum.qdevice-odd': {
    label: 'QDevice nur dort, wo es hilft',
    title: 'QDevice bei ungerader Serverzahl',
    detail:
      'Proxmox rät bei ungerader Serverzahl von einem QDevice ab: Der Cluster hat bereits eine klare Mehrheit, und das QDevice erhält dann (N−1) Stimmen. Fällt es aus, hängt die Mehrheit an jedem einzelnen Server. Entfernen oder einen Server hinzufügen bzw. entfernen.',
  },
  'quorum.qdevice-room': {
    label: 'Das QDevice hat einen eigenen Raum',
    title: 'QDevice im Raum der Server',
    detail:
      'Das QDevice steht im selben Raum wie die Server: Ein Stromausfall oder eine Netzstörung dort nimmt es mit. Ein eigener Raum (Raum C) mit getrennter Stromversorgung hält seine Stimme unabhängig.',
  },
  'quorum.qdevice-placement': {
    label: 'Platzierung des QDevice',
    title: 'QDevice ausserhalb des Clusters betreiben',
    detail:
      'corosync-qnetd auf einem Host betreiben, der nicht vom Cluster abhängt (keine VM darin), idealerweise mit getrennter Stromversorgung und eigenen Netzwerkpfaden. Nötig ist nur TCP-Port 5403 zu allen Servern, keine niedrige Latenz.',
  },
  'quorum.qdevice-single-uplink': {
    label: 'QDevice an beiden Switches',
    title: 'Das QDevice hängt an einem Switch',
    detail:
      'Fällt dieser Switch aus, verliert der Cluster die Stimme des QDevice genau dann, wenn er sie brauchen könnte. Gib dem QDevice-Host eine zweite NIC am anderen Switch (Server → Stimmen → „QDevice angeschlossen an“).',
  },
  'quorum.large-cluster': {
    label: 'Clustergrösse in komfortablen Corosync-Grenzen',
    title: (nodes) => `Grosser Cluster (${nodes} Server)`,
    detail:
      'Corosync-Verkehr und Mitgliedschaftsänderungen wachsen mit jedem Server. Ab etwa 16 Server eigene, redundante Corosync-Links auf eigenen Switches nutzen und eine Aufteilung in mehrere Cluster erwägen.',
  },
  'cluster.ha-off': {
    label: 'VMs starten von selbst auf einem anderen Server',
    title: 'Die Hochverfügbarkeit ist aus',
    detail:
      'Fällt ein Server aus, stehen seine VMs still, bis sie jemand von Hand auf einem anderen startet. Mit dem Speicher dieser Planung könnten sie dort innert Minuten von selbst starten, ausser denen mit einer Disk in nur einem Server: Schalte sie für die wichtigen ein, oder nimm es in Kauf, wenn immer jemand erreichbar ist.',
  },
  'windows.edition': {
    label: 'Die Edition von Windows Server passt zur Zahl der VMs',
    title: 'Windows Server Datacenter wäre günstiger',
    detail: (perServer, standard, datacenter) =>
      `Standard deckt zwei VMs pro Satz Kernlizenzen. Für bis zu ${perServer} auf einem Server sind das ${standard} Lizenzen; Datacenter deckt beliebig viele mit ${datacenter}. Nach den Listenpreisen von Microsoft ist hier Datacenter günstiger. Frag deinen Lieferanten nach beidem, bevor du bestellst.`,
  },
  'windows.kms-count': {
    label: 'Genug Windows-Server für KMS',
    title: (vms) => `KMS aktiviert mit ${vms} Windows-${vms === 1 ? 'Server' : 'Servern'} nicht`,
    detail: (min) =>
      `Ein KMS-Host aktiviert Server erst, wenn ${min} davon angefragt haben. Nutze die Aktivierung über Active Directory, die kein solches Minimum kennt, oder einen MAK. Akzeptiere das, wenn ein vorhandener KMS-Host schon genug bedient.`,
  },
  'windows.after-failure': {
    label: 'Windows-Lizenzen reichen auch nach einem Serverausfall',
    title: 'Zu wenige Windows-Lizenzen, wenn ein Server ausfällt',
    detail: (perServer, vms, needed) =>
      `Jeder Server ist für ${perServer} Windows-VMs lizenziert, nach einem Ausfall müssen die übrigen aber alle ${vms} betreiben: mindestens ${needed} pro Server. Windows-Lizenzen dürfen einer VM nicht kurzfristig folgen.`,
  },
  'compute.ram-fit': {
    label: 'Geplanter Gast-RAM passt auf die Server',
    titleNoFit: (planned, available) => `${planned} Gast-RAM passen nicht (${available} verfügbar)`,
    titleTight: (use) => `Gast-RAM zu ${use} belegt`,
    detail: (reserved) =>
      `Jeder Server behält etwa ${reserved} für Proxmox VE, den ZFS-Cache und Ceph; der Rest steht den Gästen zur Verfügung. Mehr RAM oder weniger Gäste einplanen. Ballooning und KSM holen nur Speicher zurück, den Gäste nicht wirklich nutzen.`,
  },
  'compute.room-headroom': {
    label: 'Die Gäste passen in einen Raum',
    title: (letter) => `Fällt Raum ${letter} aus, reicht der RAM nicht für alle Gäste`,
    detail: (share) =>
      `Die Server im anderen Raum bräuchten ${share} ihres RAM für alle Gäste, HA kann dort also nicht jeden starten. Plane mehr RAM oder weniger Gäste, oder leg fest, welche aus bleiben dürfen.`,
  },
  'compute.ha-headroom': {
    label: 'Gäste passen auch mit einem ausgefallenen Server',
    titleNoFit: (use) =>
      `Mit einem ausgefallenen Server brauchen die Gäste ${use} des verbleibenden RAM`,
    detailNoFit:
      'HA startet die Gäste des ausgefallenen Servers auf den anderen neu. Ohne genug freien RAM lassen sich einige nicht starten. RAM oder einen Server ergänzen oder weniger Gäste einplanen.',
    titleTight: (use) => `Wenig RAM übrig mit einem ausgefallenen Server (${use})`,
    detailTight:
      'Nach einem Ausfall passen die Gäste noch, aber fast ohne Reserve für Spitzen oder Wachstum. Etwa 10 % Reserve einplanen.',
  },
  'compute.load-list': {
    label: 'Die Planung rechnet mit jeder VM der Liste',
    ram: (list, own) => `Die VMs der Liste brauchen ${list} RAM, die Planung rechnet mit ${own}`,
    cpu: (list, own) => `Die VMs der Liste haben ${list} vCPUs, die Planung rechnet mit ${own}`,
    detail: (n) =>
      `${n === 1 ? 'Eine VM ist' : `${n} VMs sind`} eingetragen, und zusammen brauchen sie mehr als die Zahl, die für alle angegeben ist. Ob die Server gross genug sind, wird mit der kleineren gesagt.`,
  },
  'compute.guest-fit': {
    label: 'Jeder Gast passt auf einen Server',
    title: (n) =>
      n === 1
        ? 'Ein Gast ist grösser als jeder Server'
        : `${n} Gäste sind grösser als jeder Server`,
    titleHa: (n) =>
      n === 1
        ? 'Ein HA-Gast passt nur auf einen einzigen Server'
        : `${n} HA-Gäste passen nur auf einen einzigen Server`,
    detail: (largest) =>
      `Ein Gast läuft auf einem Server, nie auf mehreren zugleich. Der grösste Server hat ${largest} RAM für Gäste. Den Gast verkleinern oder mehr RAM pro Server einplanen.`,
    detailHa:
      'Fällt dieser Server aus, kann HA den Gast nirgends sonst starten. Den Gast verkleinern oder einen zweiten Server dieser Grösse einplanen.',
    memory: (gb) => `${gb} RAM`,
    cores: (cores, threads) => `${cores} Kerne, ein Server hat ${threads} Threads`,
  },
  'compute.vcpu-ratio': {
    label: 'vCPUs pro physischem Kern sind moderat',
    title: (ratio) => `${ratio} vCPUs pro physischem Kern`,
    detail: (afterFailure) =>
      `${afterFailure ? 'Mit einem ausgefallenen Server trägt jeder' : 'Jeder'} physische Kern so viele vCPUs. Bis etwa 4 : 1 ist bei gemischter Last üblich; CPU-lastige Gäste brauchen weniger. Die tatsächliche CPU-Last der Gäste prüfen.`,
  },
};
