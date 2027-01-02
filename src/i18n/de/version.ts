// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { version as en } from '../en/version.ts';
import type { Translation } from '../types.ts';

export const version: Translation<typeof en> = {
  title: 'Version von StrataProx',
  text: 'Welche hier läuft, und ob es eine neuere gibt.',
  runs: 'Hier läuft',
  madeOn: (id, day) => `${id}, erstellt am ${day}`,
  noName: 'Dieser Build kennt seine Version nicht.',
  standing: {
    newest: 'Das ist die neuste Version.',
    older: (n) => (n === 1 ? '1 neuere Version' : `${n} neuere Versionen`),
    own: 'Ein eigener Build aus einer geänderten Kopie. Bekannt ist nur, was nach ihrem Ursprung kam.',
    ownNewer: (n) => `Seit ihrem Ursprung veröffentlicht: ${n}`,
    unlisted:
      'Nicht unter den letzten 500 veröffentlichten Versionen: viel älter, oder ein eigener Build.',
    unknown: 'Noch niemand hat nachgesehen, ob es eine neuere gibt.',
  },
  checked: (at) => `Nachgesehen am ${at}`,
  failed: (why) =>
    `Die Liste liess sich nicht holen (${why}). StrataProx braucht dafür das Internet. Was hier steht, ist vom letzten Mal, als es ging.`,
  look: 'Jetzt nachsehen',
  looking: 'Sieht nach …',
  daily: 'Einmal am Tag nach einer neueren Version sehen',
  dailyText:
    'StrataProx holt dann eine öffentliche Liste von der Seite des Projekts auf GitHub, und die Glocke meldet, wenn es etwas Neueres gibt. Nichts über dich, deine Server oder dieses StrataProx geht mit; GitHub sieht die Internetadresse, wie bei jeder Seite. Es aktualisiert sich nie selbst.',
  more: (n) => `und ${n} weitere`,
  how: 'So aktualisierst du',
  howBackup: 'Mach zuerst ein Backup von StrataProx.',
  howDocker: 'Auf dem Computer mit dem Container, im Ordner mit compose.yaml:',
  howDebian: 'Im Debian-Container die Befehle der Installation noch einmal ausführen:',
  howAfter: 'Projekte, Verbindungen und Login bleiben. Alle melden sich neu an.',
};
