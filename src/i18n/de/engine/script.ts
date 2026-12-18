import type { script as en } from '../../en/engine/script.ts';
import type { Translation } from '../../types.ts';

export const script: Translation<typeof en> = {
  title: (host, fqdn) => `StrataProx-Einrichtungsskript für ${host} (${fqdn})`,
  project: (name, pve) => `Projekt: ${name} · Proxmox VE ${pve}`,
  intro: [
    'Ohne Optionen zeigt dieses Skript nur, was sich ändern würde; es wird nichts geschrieben.',
    'Mit --apply schreibt es die Dateien (die alten bleiben als *.strataprox-<Zeit>.bak erhalten)',
    'und fragt, bevor es das Netzwerk neu lädt.',
  ],
  usage: 'Aufruf',
  options: {
    apply: 'Dateien schreiben und Befehle ausführen',
    upgrade: 'danach alle Updates installieren (apt full-upgrade)',
    yes: 'nicht nachfragen (für Automatisierung)',
    force: 'Host-Prüfungen überspringen (Hostname, Proxmox-VE-Version)',
  },
  sections: {
    checks: 'Prüfungen',
    repos: 'Paketquellen',
    hosts: 'Hostnamen (/etc/hosts)',
    network: 'Netzwerkkonfiguration',
    frr: 'Full-Mesh-Routing (FRR)',
    upgrade: 'Updates',
    done: 'Ergebnis',
  },
  yes: 'jJyY',
  ask: '[j/N]',
  msg: {
    unknownOption: 'Unbekannte Option: %s',
    needRoot: 'Als root ausführen: --apply schreibt nach /etc.',
    notPve:
      'Dies ist kein Proxmox-VE-Host (pveversion nicht gefunden). --force überspringt diese Prüfung.',
    wrongHost:
      'Dieses Skript ist für %s, dieser Host ist aber %s. --force überspringt diese Prüfung.',
    wrongVersion: 'Erwartet Proxmox VE %s, gefunden: %s. --force überspringt diese Prüfung.',
    modeDry:
      'Probelauf: Es wird nichts geschrieben. Mit --apply erneut ausführen, um die Änderungen vorzunehmen.',
    modeApply: 'Änderungen werden vorgenommen.',
    unchanged: '= %s: unverändert',
    wouldChange: '~ %s: würde sich ändern',
    written: '+ %s: geschrieben',
    backup: '  Sicherung: %s',
    wouldRun: '> würde ausführen: %s',
    running: '> %s',
    subscription:
      'Enterprise-Repository: zuerst den Subscription-Key eintragen (pvesubscription set <KEY>). Die Paketquellen bleiben unverändert.',
    hostDiffers: '! %s steht mit einer anderen Adresse in /etc/hosts. Bitte von Hand prüfen.',
    sshWarning:
      '! Sie sind per SSH verbunden. Das Neuladen des Netzwerks kann diese Sitzung trennen; Konsole oder BMC sind sicherer.',
    askReload: 'Neue Netzwerkkonfiguration jetzt anwenden (ifreload -a)?',
    reloadLater: 'Nicht angewendet. Später über die Konsole: ifreload -a',
    upgradeHint:
      'Als Nächstes: apt update && apt full-upgrade, dann neu starten (oder erneut mit --upgrade ausführen).',
    changed: 'Geändert: %s',
    nothingChanged: 'Es musste nichts geändert werden.',
    tick: 'Die passenden Schritte im StrataProx-Plan abhaken.',
  },
};
