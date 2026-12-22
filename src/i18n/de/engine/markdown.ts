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
  unknown: 'Nicht bekannt: Die Server sagen es nicht',
  homelab:
    'Als Homelab oder Testumgebung bewertet: Fehlende Redundanz steht unter den Empfehlungen. In der Produktion wäre sie eine Warnung oder kritisch.',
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
  setupScript: (file) =>
    `Einrichtungsskript \`${file}\`: führt die mit (Skript) markierten Schritte aus. \`bash ${file}\` zeigt, was sich ändern würde, \`bash ${file} --apply\` nimmt die Änderungen vor.`,
  clusterScript: (file, host) =>
    `Cluster- und Speicher-Skript \`${file}\`, auf ${host} ausführen: führt die mit (Skript) markierten Schritte aus und fragt, was der Plan nicht weiss. Es darf beliebig oft laufen: Es macht mit dem Rest weiter.`,
  check: 'Den Aufbau gegen den Plan prüfen',
  checkIntro:
    'Wenn der Aufbau fertig ist, dies auf einem Server ausführen und die geschriebene Datei in StrataProx laden (Prüfen): Es vergleicht jeden Server mit dem Plan.',
  kind: { script: '(Skript)', check: '(Prüfung)' },
  pbsScript: (file) =>
    `Skript für den Backup-Server \`${file}\`, auf dem installierten Proxmox Backup Server ausführen: legt den Datastore, den Zugriff für den Cluster und die Pruning- und Prüf-Jobs an. Das Token-Secret und den Fingerprint aufbewahren, die es zeigt: Das Cluster-Skript fragt danach.`,
  files: (names) => `Dateien: ${names}`,
  seeNetwork: 'Siehe Netzwerk in der Übersicht.',
  seeGuide: 'Siehe die QDevice-Anleitung in der Übersicht.',
  filesLeftOut:
    'Dateien und Skripte sind in diesem Dokument weggelassen; „Alle Dateien herunterladen“ enthält sie.',
};
