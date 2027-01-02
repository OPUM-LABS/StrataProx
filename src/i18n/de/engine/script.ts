// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { script as en } from '../../en/engine/script.ts';
import type { Translation } from '../../types.ts';

export const script: Translation<typeof en> = {
  title: (host, fqdn) => `StrataProx-Einrichtungsskript für ${host} (${fqdn})`,
  forWhom: (customer) => `Für: ${customer}`,
  project: (name, pve) => `Projekt: ${name} · Proxmox VE ${pve}`,
  intro: [
    'Ohne Optionen zeigt dieses Skript nur, was sich ändern würde; es wird nichts geschrieben.',
    'Mit --apply schreibt es die Dateien (die alten bleiben als *.strataprox-<Zeit>.bak erhalten)',
    'und fragt, bevor es Updates installiert, das Netzwerk neu lädt und neu startet.',
    'Nach einem Neustart erneut ausführen: Es macht mit dem Rest weiter.',
  ],
  usage: 'Aufruf',
  options: {
    apply: 'Dateien schreiben und Befehle ausführen',
    upgrade: 'alle Updates ohne Nachfrage installieren',
    yes: 'nicht nachfragen (für Automatisierung)',
    force: 'Host-Prüfungen überspringen (Hostname, Proxmox-VE-Version)',
  },
  sections: {
    checks: 'Prüfungen',
    dns: 'DNS-Server',
    time: 'Zeitserver',
    repos: 'Paketquellen',
    hosts: 'Hostnamen (/etc/hosts)',
    tools: 'Hilfsprogramme',
    iommu: 'PCIe-Passthrough (vfio)',
    nics: 'Netzwerkkarten',
    network: 'Netzwerkkonfiguration',
    frr: 'Full-Mesh-Routing (FRR)',
    upgrade: 'Updates',
    done: 'Ergebnis',
  },
  yes: 'jJyY',
  ask: '[j/N]',
  askKey: 'Subscription-Key dieses Servers (leer = später):',
  msg: {
    subscriptionActive: '= Die Subscription ist aktiv.',
    updateFailed:
      '! Die Paketlisten liessen sich nicht aktualisieren. Netzwerk und Paketquellen prüfen.',
    upToDate: '= Keine Updates zu installieren.',
    askUpgrade: 'Jetzt %s Updates installieren?',
    toolThere: '= %s ist installiert',
    toolFailed:
      '! %s liess sich nicht installieren. Nichts hängt davon ab; versuch es später noch einmal.',
    noController: '= Hier ist kein Management-Controller, also fragt ihn auch niemand',
    noIommu:
      '! Keine IOMMU-Gruppen: VT-d oder AMD-Vi im BIOS einschalten (ältere Intel-Systeme brauchen auch intel_iommu=on).',
    nicsFound: '= Alle %s geplanten Netzwerkkarten sind da.',
    nicSpeed:
      '! %s kann %s Mb/s, geplant sind %s. Die Namen passen nicht zum Plan: im Schritt Netzwerk korrigieren.',
    nicsMissing: '! Nicht auf diesem Server: %s. Vorhanden sind:',
    nicMap:
      '%s Die Karten dieses neuen Servers bekommen die Namen aus dem Plan, von der langsamsten zur schnellsten:',
    nicMapOrder:
      '%s Die Karten dieses neuen Servers bekommen die Namen aus dem Plan, in ihrer jetzigen Reihenfolge, denn virtuelle Karten nennen keine Geschwindigkeit. Welche welche ist, zeigen die MAC-Adressen:',
    askPin:
      'Den Netzwerkkarten die Namen des Plans geben (%s)? Sie gelten nach dem Neustart, und das geplante Netzwerk braucht sie.',
    namesLater: 'i Die Netzwerkkarten behalten vorerst ihre Namen.',
    nicsDiffer:
      '! Anzahl, Geschwindigkeit oder Namen der Karten weichen vom Plan ab. Die echten Namen im Schritt Netzwerk eintragen (oder den Server dort lesen), dann dieses Skript neu herunterladen.',
    networkAfterReboot:
      'Die Netzwerkkonfiguration folgt nach dem Neustart, wenn die Karten ihre Namen haben.',
    mgmtMoves:
      '! Das Management läuft jetzt über %s, im Plan aber über %s. Führt dieses Kabel nicht ins Management-Netz, ist der Server nicht mehr erreichbar.',
    askMgmt: 'Sind die Kabel wie geplant angeschlossen?',
    mgmtSkipped:
      '! Netzwerkkonfiguration nicht geschrieben. Die Kabel wie geplant anschliessen und dieses Skript erneut ausführen, oder die Ports im Schritt Netzwerk ändern und es neu herunterladen.',
    networkSkipped:
      '! Netzwerkkonfiguration nicht geschrieben: Sie würde Karten nennen, die es nicht gibt, und den Server vom Netz trennen.',
    reboot: 'Ein Neustart ist nötig.',
    runAgain: 'Dieses Skript danach erneut ausführen: Es macht mit dem Netzwerk weiter.',
    askReboot:
      '%s jetzt neu starten? Der neue Kernel oder die neuen Namen der Karten gelten erst danach.',
    unknownOption: 'Unbekannte Option: %s',
    needRoot: 'Als root ausführen: --apply schreibt nach /etc.',
    notPve:
      'Dies ist kein Proxmox-VE-Host (pveversion nicht gefunden). --force überspringt diese Prüfung.',
    wrongHost:
      'Dieses Skript ist für %s, dieser Host ist aber %s. --force überspringt diese Prüfung.',
    wrongVersion: 'Erwartet Proxmox VE %s, gefunden: %s. --force überspringt diese Prüfung.',
    modeDry:
      'Probelauf: Es wird nichts geschrieben. Mit --apply erneut ausführen, um die Änderungen vorzunehmen.',
    modeDryApp: 'Probelauf: Es wurde nichts geschrieben.',
    modeApply: 'Änderungen werden vorgenommen.',
    unchanged: '= %s: unverändert',
    wouldChange: '~ %s: würde sich ändern',
    written: '+ %s: geschrieben',
    backup: '  Sicherung: %s',
    wouldRun: '> würde ausführen: %s',
    running: '> %s',
    subscription:
      'Noch kein Subscription-Key: Ohne ihn gibt das Enterprise-Repository keine Updates. Später: dieses Skript erneut ausführen oder pvesubscription set <KEY>.',
    hostDiffers: '! %s steht mit einer anderen Adresse in /etc/hosts. Bitte von Hand prüfen.',
    sshWarning:
      'i Du bist per SSH verbunden. Das Neuladen des Netzwerks kann diese Sitzung trennen; Konsole oder BMC sind sicherer.',
    networkRemarks:
      'i Das Netzwerk-Werkzeug hat Anmerkungen. Sie hindern es nicht daran, die Datei zu laden:',
    networkMistake:
      '! Die neue /etc/network/interfaces hat einen Fehler (siehe oben). Nichts wurde geladen, und die alte Datei ist zurück.',
    noTimer:
      '! Der Rückweg liess sich nicht vorbereiten (systemd-run), darum blieb das Netzwerk, wie es war. Führ dieses Skript noch einmal aus.',
    wayBack:
      'i Kommt der Server nicht zurück, kehrt das alte Netzwerk nach %s Minuten von selbst zurück.',
    reloadErrors: '! ifreload hat Probleme gemeldet (siehe oben). Prüf, ob das Netzwerk geht.',
    networkWorks: '= Das Netzwerk geht: Der Gateway %s antwortet.',
    noGateway: '! Der Gateway %s antwortet nicht.',
    askKeep: 'Das neue Netzwerk trotzdem behalten? Ohne Antwort kommt das alte zurück.',
    networkBack:
      '! Das alte Netzwerk ist zurück. Prüf die Kabel, die Ports des Switches und die VLANs, dann führ dieses Skript noch einmal aus.',
    upgradeGuests:
      'i Auf diesem Server laufen Gäste, darum installiert --yes allein keine Updates. Mit Updates: --upgrade.',
    askReload:
      'Die neue Netzwerk-Konfiguration jetzt anwenden? Meldet sich der Server nicht zurück, kommt die alte nach ein paar Minuten von selbst wieder.',
    reloadLater: 'Nicht angewendet. Später: dieses Skript erneut ausführen, es fragt noch einmal.',
    upgradeHint: 'Updates nicht installiert. Später: dieses Skript erneut ausführen.',
    changed: 'Geändert: %s',
    nothingChanged: 'Es musste nichts geändert werden.',
    dnsRight: '= Der DNS-Server %s ist eingetragen',
    dnsManaged:
      '! Der DNS-Server ist nicht %s. Ein anderes Programm schreibt /etc/resolv.conf auf diesem Server: Trag ihn dort ein.',
    timeRight: '= chrony fragt diese Zeitserver schon',
    timeLater: 'i chrony hat es jetzt nicht übernommen; beim nächsten Start schon.',
    settled: 'Die Einstellungen sind wie geplant.',
    stillOpen: 'i Noch offen: %s. Zum Nachholen dieses Skript erneut ausführen.',
    open: { updates: 'die Updates', network: 'das neue Netzwerk', restart: 'der Neustart' },
    networkNeedsNames:
      'i Netzwerkkonfiguration nicht geschrieben: Sie braucht die Namen der Karten oben.',
    tick: 'Die passenden Schritte im StrataProx-Plan abhaken.',
  },
};
