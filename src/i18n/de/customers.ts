// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { customers as en } from '../en/customers.ts';
import type { Translation } from '../types.ts';

/** German texts — namespace "customers". */
export const customers: Translation<typeof en> = {
  title: 'Kunden',
  intro: 'Um wen du dich kümmerst, und wo dich jemand braucht.',
  needed: (n, all, unsure) =>
    n > 0
      ? `${n} von ${all} Kunden ${n === 1 ? 'braucht' : 'brauchen'} dich`
      : unsure > 0
        ? `Nichts Falsches gefunden, aber von ${unsure === 1 ? 'einem' : unsure} Kunden ist nicht alles bekannt`
        : 'Im Moment braucht dich kein Kunde',
  find: 'Nach Name oder Nummer suchen',
  notFound: (what) => `Kein Kunde hat „${what}“ als Name oder Nummer.`,
  first:
    'Bisher gehört alles dir. Füge einen Kunden hinzu und verschiebe dann seine Projekte auf der Seite „Projekte“ zu ihm.',
  onlyService: 'Kunden gibt es nur im selbst betriebenen StrataProx.',
  gone: 'Diesen Kunden gibt es nicht, oder du darfst ihn nicht sehen.',
  back: 'Alle Kunden',
  toProjects: 'Zu den Projekten',
  standing: {
    needs: 'braucht dich',
    unknown: 'Nicht alles ist bekannt: Manche Server wurden länger nicht oder nicht ganz gelesen.',
    well: 'Alles in Ordnung',
    planned: 'Noch nichts in Betrieb, nur Pläne',
    empty: 'Noch kein Projekt',
  },
  needsTitle: 'Was dich braucht',
  begun: 'etwas Begonnenes ist nicht fertig',
  oldRead: 'zuletzt vor zu langer Zeit gelesen',
  projects: 'Projekte',
  events: 'Was zuletzt geschah',
  settings: 'Einstellungen',
  settingsText:
    'Name, Nummer, Logo, Vorgaben für neue Projekte, wer Zugriff hat und der nächtliche Bericht. Das sehen nur Administratoren.',
  logo: {
    title: 'Logo',
    choose: 'Bild auswählen',
    other: 'Anderes auswählen',
    remove: 'Logo entfernen',
    hint: 'PNG, JPG, WebP oder SVG in jeder Grösse. Es wird verkleinert, bevor es gespeichert wird, und erscheint nur in StrataProx, nicht auf den Dokumenten.',
  },
};
