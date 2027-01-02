// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { startValues as en } from '../en/startValues.ts';
import type { Translation } from '../types.ts';

export const startValues: Translation<typeof en> = {
  title: 'Vorgaben für neue Projekte',
  intro:
    'Neue Projekte beginnen mit diesen Namen, dieser Domain und diesen Zeitservern. Im Projekt lässt sich jedes Feld weiter ändern, und bestehende Projekte bleiben, wie sie sind. Ein leeres Feld zeigt in Grau, was dann gilt. Ein Kunde kann andere haben: Kunden → der Kunde → Einstellungen.',
  customer: 'Vorgaben für neue Projekte',
  customerText:
    'Nur was bei diesem Kunden anders ist. Ein leeres Feld zeigt in Grau, was für alle Kunden gilt.',
  timeHint:
    'Cluster und Ceph brauchen auf jedem Server dieselbe Zeit. Leer: Es gilt, was grau dasteht. Trenn mehrere mit Kommas.',
  example: 'Ein neues Projekt beginnt mit:',
  pattern: 'Namensmuster der Server',
  startWrong: (max) => `Eine Zahl von 0 bis ${max}, oder leer`,
  asForAll: 'wie für alle Kunden',
  saved: 'Gespeichert.',
  begins: (servers) => `Wie in den Vorgaben heissen die Server ${servers} …`,
  take: 'Vorgaben übernehmen',
  takeText:
    'Setzt die Namensmuster, die Domain und die Zeitserver dieses Projekts so, wie sie in den Vorgaben für neue Projekte stehen. Server und Geräte mit eigenem Namen behalten ihn.',
};
