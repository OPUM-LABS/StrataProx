// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { markdown as en } from '../../en/engine/markdown.ts';
import type { Translation } from '../../types.ts';

export const markdown: Translation<typeof en> = {
  inUse: {
    generated: (app, date) =>
      `Dokumentation eines Proxmox-VE-Clusters in Betrieb · erzeugt von ${app} am ${date}`,
    noSetup:
      'Dieser Cluster ist in Betrieb. Die Dateien beschreiben ihn, wie er geplant wurde; was das letzte Lesen der Server anders fand, steht am Anfang von `documentation.md`. Die Skripte zum Einrichten neuer Server fehlen absichtlich: Sie würden sein Netzwerk überschreiben.',
    change: (name) => `Eine Änderung ist offen: „${name}“.`,
    changeText:
      'Die Dateien zeigen den Cluster, wie er heute läuft. Was sich ändern soll, steht im Ordner `change`; folge den Schritten dort der Reihe nach.',
    changePlan:
      'Die Schritte vom Cluster, wie er läuft, zum Ziel, in ihrer Reihenfolge. Ein Einrichtungsskript in diesem Ordner ist nur für den Server, dessen Namen es trägt.',
    files: {
      documentation: 'die vollständige Dokumentation',
      emergency: 'was zu tun ist, wenn etwas ausfällt; zum Ausdrucken',
      pictures: 'die Übersicht und die Topologie',
      network: 'IP-Adressen und Switch-Ports als Tabellen',
      change:
        'der Plan der offenen Änderung, mit seinen Dateien und dem, was noch zu bestellen ist',
      collector: 'liest die Server; es ändert nichts',
      project: 'das Projekt, um es wieder in StrataProx zu öffnen',
    },
  },
  package: {
    folder: 'uebergabe',
    readme: '0-zuerst-lesen',
    files: {
      page: '0-zusammenfassung',
      overview: '1-ueberblick',
      design: '2-technisches-konzept',
      full: '3-vollstaendige-dokumentation',
      emergency: '4-notfallblatt',
      record: '5-uebergabeprotokoll',
    },
    network: 'netzwerk',
    configuration: 'konfiguration',
    generated: (app, date) => `Übergabepaket, erstellt mit ${app} am ${date}`,
    what: {
      page: 'die ganze Installation auf einer Seite, für alle, die entscheiden',
      overview: 'die Installation in einfachen Worten, für die Geschäftsleitung',
      design: 'Netzwerk, Adressen, Ports und Prüfungen, für das IT-Team',
      full: 'alles in einem Dokument, mit allen Routinen',
      emergency: 'was zu tun ist, wenn etwas ausfällt: ausdrucken, ausfüllen, aufhängen',
      record: 'Ergebnisse der Tests, offene Punkte und Zeilen zum Unterschreiben',
      project: 'das Projekt, um es in StrataProx zu öffnen',
      network: 'IP-Adressen und Switch-Ports als Tabellen, für Excel',
      configuration: 'die Netzwerkkonfiguration und weitere Dateien der Server, wie geplant',
    },
    change: (name) =>
      `Die Änderung „${name}“ ist noch offen. Die Dokumente zeigen den Cluster, wie er davor lief.`,
    signed: 'Das Protokoll hier ist nicht unterschrieben. Leg das unterschriebene dazu.',
    scan: 'das unterschriebene Protokoll, wie es eingescannt wurde',
    wentOn:
      'Das Projekt hat sich geändert, seit der unterschriebene Text entstand: Die anderen Dokumente hier zeigen, wie es jetzt ist.',
    signedHere: (day) =>
      `Das Protokoll wurde am ${day} unterschrieben: Es liegt hier als Text und so, wie es unterschrieben wurde.`,
    signedElsewhere: (day) =>
      `Das Protokoll hier ist das, das am ${day} unterschrieben wurde, ohne die Unterschriften. Leg das unterschriebene Papier dazu.`,
    signedUnknown: (day) =>
      `Am ${day} wurde ein Protokoll unterschrieben. Was darin stand, hat StrataProx nicht behalten: Leg das unterschriebene Papier dazu. Das Protokoll hier sagt, wie es heute ist.`,
    copyOfSigned: (day) =>
      `Dies ist der Text, der am ${day} unterschrieben wurde. Die Unterschriften sind auf dem Papier.`,
    passwords: 'Hier sind keine Passwörter oder Schlüssel enthalten. Übergib sie getrennt.',
  },
  generated: (pve, app, date) =>
    `Bereitstellungsplan Proxmox VE ${pve} · erstellt mit ${app} am ${date}`,
  status: (score, ha, haDetail, done, total) =>
    `**Gesundheit:** ${score}/100 · **${ha}** — ${haDetail} · **Fortschritt:** ${done} von ${total} Schritten erledigt`,
  summary: 'Zusammenfassung',
  review: 'Prüfung',
  wrongNow: (at) => `Beim Lesen der Server nicht in Ordnung (${at})`,
  reviewCounts: (passed, total, critical, warnings, tips, accepted) =>
    `${passed} von ${total} Prüfungen bestanden · ${critical} kritisch · ${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'} · ${tips} ${tips === 1 ? 'Empfehlung' : 'Empfehlungen'} · ${accepted} ${accepted === 1 ? 'akzeptiertes Risiko' : 'akzeptierte Risiken'}`,
  critical: 'Kritisch',
  warnings: 'Warnungen',
  recommendations: 'Empfehlungen',
  unchecked: 'Noch nicht geprüft, weil etwas nicht bekannt ist',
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
  untagged: 'ungetaggt',
  bridges: 'Bridges',
  bridgesHead: ['Bridge', 'Port', 'VLANs', 'Wofür'],
  shares: (role) => `teilt ${role}`,
  ports: 'Physische Ports (pro Server)',
  shared: 'Gateway, DNS und Zeitserver',
  sockets: 'Buchsen hinten an den Servern',
  socketsHead: ['Server', 'Buchse', 'Port', 'Geschwindigkeit', 'Teil von', 'Switch', 'Switch-Port'],
  portsHead: ['Port', 'Geschwindigkeit', 'Teil von', 'MTU'],
  mesh: (mode) => `Mesh-Verkabelung — ${mode}`,
  meshHead: ['Kabel', 'Von', 'Nach'],
  meshCarrier: (ports) => `Full Mesh: ${ports}`,
  notes: 'Hinweise',
  qdevice: 'QDevice- & 2-Server-HA-Anleitung',
  onHost: (host) => `Auf \`${host}\`:`,
  alreadyDone: 'Weggelassen: auf den Servern bereits erledigt',
  setupScript: (file) =>
    `Einrichtungsskript \`${file}\`: führt die mit (Skript) markierten Schritte aus. \`bash ${file}\` zeigt, was sich ändern würde, \`bash ${file} --apply\` nimmt die Änderungen vor.`,
  clusterScript: (file, host) =>
    `Cluster- und Speicher-Skript \`${file}\`, auf ${host} ausführen: führt die mit (Skript) markierten Schritte aus und fragt, was der Plan nicht weiss. Es darf beliebig oft laufen: Es macht mit dem Rest weiter.`,
  check: 'Mit der Planung vergleichen',
  checkIntro:
    'Wenn der Aufbau fertig ist, dies auf einem Server ausführen und die geschriebene Datei in StrataProx laden (Prüfen): Es vergleicht jeden Server mit der Planung.',
  kind: { script: '(Skript)', check: '(Prüfung)' },
  pbsScript: (file) =>
    `Skript für den Backup-Server \`${file}\`, auf dem installierten Proxmox Backup Server ausführen: legt den Datastore, den Zugriff für den Cluster und die Pruning- und Prüf-Jobs an. Das Token-Secret und den Fingerprint aufbewahren, die es zeigt: Das Cluster-Skript fragt danach.`,
  files: (names) => `Dateien: ${names}`,
  seeNetwork: 'Siehe Netzwerk in der Übersicht.',
  seeGuide: 'Siehe die QDevice-Anleitung in der Übersicht.',
  filesLeftOut:
    'Dateien und Skripte sind in diesem Dokument weggelassen; „Alle Dateien herunterladen“ enthält sie.',
};
