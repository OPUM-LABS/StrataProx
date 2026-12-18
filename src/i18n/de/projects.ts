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
