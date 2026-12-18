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
};
