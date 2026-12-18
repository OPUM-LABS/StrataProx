import type { markdown as en } from '../../en/engine/markdown.ts';
import type { Translation } from '../../types.ts';

export const markdown: Translation<typeof en> = {
  generated: (pve, app, date) =>
    `Bereitstellungsplan Proxmox VE ${pve} · erstellt mit ${app} am ${date}`,
  status: (score, ha, haDetail, done, total) =>
    `**Zustandswert:** ${score}/100 · **${ha}** — ${haDetail} · **Fortschritt:** ${done} von ${total} Schritten erledigt`,
  summary: 'Zusammenfassung',
  review: 'Architektur-Prüfung',
  reviewCounts: (passed, total, critical, warnings, tips, accepted) =>
    `${passed} von ${total} Prüfungen bestanden · ${critical} kritisch · ${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'} · ${tips} ${tips === 1 ? 'Empfehlung' : 'Empfehlungen'} · ${accepted} ${accepted === 1 ? 'akzeptiertes Risiko' : 'akzeptierte Risiken'}`,
  critical: 'Kritisch',
  warnings: 'Warnungen',
  recommendations: 'Empfehlungen',
  acceptedRisks: 'Akzeptierte Risiken',
  acceptedNote: 'Diese Abweichungen von bewährter Praxis wurden bewusst akzeptiert.',
  reason: 'Begründung',
  acceptedAt: 'Akzeptiert',
  docs: 'Doku',
  network: 'Netzwerk',
  traffic: 'Verkehr & VLANs',
  trafficHead: ['Verkehr', 'Interface', 'Träger', 'VLAN', 'Subnetz', 'Server-Adressen', 'MTU'],
  untagged: 'untagged',
  shares: (role) => `teilt ${role}`,
  ports: 'Physische Ports (pro Server)',
  portsHead: ['Port', 'Geschwindigkeit', 'Teil von', 'MTU'],
  mesh: (mode) => `Mesh-Verkabelung — ${mode}`,
  meshHead: ['Kabel', 'Von', 'Nach'],
  meshCarrier: (ports) => `Full Mesh: ${ports}`,
  notes: 'Hinweise',
  qdevice: 'QDevice- & 2-Knoten-HA-Anleitung',
  onHost: (host) => `Auf \`${host}\`:`,
  alreadyDone: 'Weggelassen: auf den Servern bereits erledigt',
  install: 'Basisinstallation',
  installIntro:
    'Eine Antwortdatei pro Server für die automatische Installation. Den root-Passwort-Hash und die Boot-Disks eintragen, dann pro Server ein ISO bauen:',
  setupScript: (file) =>
    `Einrichtungsskript \`${file}\`: führt die mit (Skript) markierten Schritte aus. \`bash ${file}\` zeigt, was sich ändern würde, \`bash ${file} --apply\` nimmt die Änderungen vor.`,
  clusterScript: (file, host) =>
    `Cluster- und Speicher-Skript \`${file}\`, auf ${host} ausführen: führt die mit (Skript) markierten Schritte aus. Nach dem Anlegen des Clusters hält es an, bis die anderen Server beigetreten sind; dann erneut ausführen.`,
  check: 'Den Aufbau gegen den Plan prüfen',
  checkIntro:
    'Wenn der Aufbau fertig ist, dies auf einem Server ausführen und die geschriebene Datei in StrataProx laden (Prüfen): Es vergleicht jeden Server mit dem Plan.',
  scripted: '(Skript)',
  files: (names) => `Dateien: ${names}`,
  seeNetwork: 'Siehe Netzwerk in der Übersicht.',
  seeGuide: 'Siehe die QDevice-Anleitung in der Übersicht.',
  filesLeftOut:
    'Dateien und Skripte sind in diesem Dokument weggelassen; „Alle Dateien herunterladen“ enthält sie.',
};
