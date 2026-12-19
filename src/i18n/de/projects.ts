import type { projects as en } from '../en/projects.ts';
import type { Translation } from '../types.ts';

export const projects: Translation<typeof en> = {
  menu: 'Projekte',
  menuTitle: 'Projekte öffnen, anlegen oder vergleichen',
  list: 'Gespeicherte Projekte',
  open: 'Öffnen',
  current: 'jetzt offen',
  changed: (date) => `geändert ${date}`,
  create: 'Neues Projekt',
  duplicate: 'Als Variante duplizieren',
  duplicateName: (name) => `${name} – Variante`,
  compare: 'Varianten vergleichen…',
  compareNeedsTwo: 'Braucht zwei Projekte: dieses zuerst als Variante duplizieren.',
  remove: (name) => `${name} löschen`,
  removeConfirm: (name) =>
    `Das Projekt „${name}“ löschen? Es ist dann aus diesem Browser entfernt; vorher exportieren, falls es noch gebraucht wird.`,
  stored:
    'Nur in diesem Browser gespeichert. Ein Projekt exportieren, um es aufzubewahren oder weiterzugeben.',
  failed: 'Das Projekt konnte nicht gewechselt werden',
  failedBody: (reason) => `Es wurde nichts geändert. Grund: ${reason}`,
  imported: (name) => `„${name}“ wurde zu den Projekten hinzugefügt und geöffnet.`,
  share: {
    title: 'Als Link teilen',
    text: 'Das ganze Projekt in einem Link, für Kollegen oder ein Ticket. Das Projekt steckt im Link selbst: Nichts wird hochgeladen, und wer den Link hat, kann es lesen.',
    copy: 'Link kopieren',
    copied: 'Link kopiert',
    includeServers: 'Von den Servern gelesene Daten mitgeben',
    includeServersDescription:
      'Seriennummern, MAC- und IP-Adressen deiner Server. Ausgeschaltet lassen, wenn der Link das Team verlässt.',
    includeGuests: 'VMs und Container mitgeben',
    includeGuestsDescription:
      'Namen, IP-Adressen und geteilte Ordner deiner Gäste. Ausgeschaltet lassen, wenn der Link das Team verlässt.',
    length: (n) => `${n.toLocaleString('de-CH')} Zeichen`,
    long: 'Länger als etwa 2000 Zeichen: Manche Chat- und Mailprogramme schneiden solche Links ab. Kommt er nicht vollständig an, die Projektdatei schicken.',
    link: 'Link',
  },
  openLink: {
    title: 'Geteiltes Projekt öffnen',
    reading: 'Projekt wird aus dem Link gelesen…',
    found: (name) => `Dieser Link enthält das Projekt „${name}“.`,
    explain:
      'Es öffnet sich als neues Projekt; deine Projekte bleiben, wie sie sind. Nichts wurde irgendwohin gesendet: Das Projekt steckt im Link selbst.',
    withServers: 'Es enthält von Servern gelesene Daten (Seriennummern und Adressen).',
    open: 'Als neues Projekt öffnen',
    cancel: 'Nicht öffnen',
    failed: 'Dieser Link lässt sich nicht öffnen',
    damaged:
      'Der Link ist unvollständig oder beschädigt. Vermutlich wurde er beim Kopieren oder Senden abgeschnitten; den Link oder die Projektdatei nochmals anfordern.',
    version:
      'Der Link stammt von einer neueren StrataProx-Version. Die Seite neu laden oder die Projektdatei anfordern.',
    invalid: 'Der Link enthält ein Projekt, das diese Version nicht lesen kann:',
  },
  compareView: {
    title: 'Varianten vergleichen',
    intro: 'Kennzahlen zweier Projekte nebeneinander. Abweichende Zeilen sind markiert.',
    left: 'Variante A',
    right: 'Variante B',
    onlyDifferences: 'Nur Unterschiede zeigen',
    property: 'Eigenschaft',
    differs: 'abweichend',
    openThis: (name) => `${name} öffnen`,
    back: 'Zurück zum Plan',
    unreadable: 'Dieses Projekt konnte nicht gelesen werden.',
    health: 'Zustand',
    score: 'Zustandswert',
    findings: 'Kritisch · Warnungen · Empfehlungen',
    ha: 'HA-Bereitschaft',
    steps: 'Schritte im Bereitstellungsplan',
    stepsDone: (done, total) => `${done} von ${total} erledigt`,
    none: '—',
  },
  change: {
    banner: (name) => `Änderung „${name}“ ist offen`,
    bannerText:
      'Der Wizard bearbeitet das Ziel: wie der Cluster danach aussehen soll, nicht den Cluster, wie er heute läuft.',
    tabOpen: 'eine Änderung ist offen',
    open: 'Änderungsplan öffnen',
    title: 'Einen laufenden Cluster ändern',
    intro:
      'Server hinzufügen oder entfernen, Ceph-Disks ändern oder Proxmox VE aktualisieren, auf einem Cluster mit laufenden Gästen. Das Projekt, wie es jetzt ist, bleibt als Stand vor der Änderung erhalten; du bearbeitest das Projekt zum Ziel, und StrataProx plant den Weg vom einen zum anderen, mit Prüfungen davor und danach.',
    quickTitle: 'Eine häufige Änderung beginnen',
    quickHint:
      'Beginnt die Änderung, nimmt die Anpassung im Ziel vor und öffnet die Einstellung, wo du sie anpassen kannst.',
    quick: {
      'add-server': (host) => `Einen Server hinzufügen (${host})`,
      'remove-server': (host) => `Einen Server entfernen (${host})`,
      upgrade: () => 'Auf Proxmox VE 9 aktualisieren',
      qdevice: () => 'Ein QDevice einrichten',
      'ceph-disks': () => 'Die Ceph-Disks ändern',
      storage: () => 'Einen Speicher hinzufügen',
    },
    quickName: {
      'add-server': (host) => `${host} hinzufügen`,
      'remove-server': (host) => `${host} entfernen`,
      upgrade: () => 'Auf Proxmox VE 9 aktualisieren',
      qdevice: () => 'QDevice einrichten',
      'ceph-disks': () => 'Ceph-Disks ändern',
      storage: () => 'Speicher hinzufügen',
    },
    ownTitle: 'Oder deine eigene Änderung beschreiben',
    kindLabel: 'Art der Änderung',
    kinds: {
      plan: 'Den Plan ändern',
      osd: 'Ein ausgefallenes OSD ersetzen',
      'boot-disk': 'Eine ausgefallene Boot-Disk ersetzen',
      server: 'Einen ausgefallenen Server ersetzen',
    },
    serverLabel: 'Auf welchem Server?',
    repairText: {
      osd: 'Das Ziel bleibt, wie es ist: der Plan nimmt das ausgefallene OSD heraus, sobald Ceph sich erholt hat, und bringt die neue Disk ein.',
      'boot-disk':
        'Das Ziel bleibt, wie es ist: der Plan tauscht die ausgefallene Disk des ZFS-Boot-Spiegels und macht die neue bootfähig.',
      server:
        'Das Ziel bleibt, wie es ist: der Plan entfernt den toten Server ohne seine Mithilfe und installiert ihn unter seinem Namen neu.',
    },
    repairName: (kind, host) =>
      kind === 'osd'
        ? `Ein OSD auf ${host} ersetzen`
        : kind === 'boot-disk'
          ? `Eine Boot-Disk von ${host} ersetzen`
          : `${host} ersetzen`,
    nameLabel: 'Was ist die Änderung?',
    namePlaceholder: 'z. B. Einen vierten Server hinzufügen',
    nameHint: 'Ein kurzer Name; der Stand vorher wird später darunter aufbewahrt.',
    start: 'Änderung beginnen',
    started: (date) => `Begonnen ${date}`,
    editTarget: 'Das Ziel im Wizard bearbeiten',
    finish: 'Änderung abschließen',
    finishConfirm:
      'Die Änderung abschließen? Das Ziel bleibt dein Projekt; der Stand vorher bleibt als eigenes Projekt erhalten.',
    cancel: 'Änderung abbrechen',
    cancelConfirm:
      'Die Änderung abbrechen? Das Projekt geht zurück auf den Stand vorher; der Änderungsplan und seine Häkchen entfallen.',
    beforeName: (project, change) => `${project} (vor ${change})`,
    finished: (name) =>
      `Die Änderung ist abgeschlossen. Der Stand vorher bleibt als „${name}“ erhalten.`,
    differs: 'Was das Ziel ändert',
    nothing:
      'Das Ziel ist noch gleich wie der Cluster. Es im Wizard bearbeiten: Server, Ceph-Disks, die Proxmox-VE-Version, Benutzer, Backups, Benachrichtigungen.',
    unplanned: 'Auch geändert, aber nicht von StrataProx geplant',
    riskier: 'Das Ziel ist weniger sicher als der Cluster heute',
    riskierText:
      'Die Architektur-Prüfung findet dies im Ziel, aber nicht im laufenden Cluster. Vor dem Start klären oder bewusst in Kauf nehmen.',
    network: 'Netzwerkänderungen',
    storage: 'Speicheränderungen',
    order: 'Für das Ziel zu bestellen',
    rules: 'Was die Architektur-Prüfung zum Ziel sagt',
    rulesNew: 'Neu',
    rulesResolved: 'Nicht mehr gemeldet',
    stagesLabel: 'Etappen der Änderung',
    stages: {
      before: {
        title: 'Vorher',
        intro: 'Sicherstellen, dass du zurück kannst, und von einem gesunden Cluster aus beginnen.',
      },
      change: { title: 'Ändern', intro: 'Ein Schritt pro Unterschied, in dieser Reihenfolge.' },
      after: { title: 'Nachher', intro: 'Wieder gesund, und so, wie das Ziel sagt.' },
    },
    progress: (done, total) => `${done} von ${total} Schritten erledigt`,
  },
};
