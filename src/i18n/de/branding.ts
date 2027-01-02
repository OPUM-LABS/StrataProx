// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { branding as en } from '../en/branding.ts';

/** German texts — namespace "branding" (components/access/BrandingPanel.tsx). */
export const branding: Translation<typeof en> = {
  title: 'Dein Logo auf den Dokumenten',
  intro:
    'Jede Funktion von StrataProx ist kostenlos und bleibt es. Die Dokumente tragen am Ende das kleine Zeichen von StrataProx. Mit einer Lizenz tragen sie stattdessen dein eigenes Logo und deine Farbe. Das bezahlt die Weiterentwicklung.',
  how: 'So bekommst du eine Lizenz',
  licence: {
    title: 'Lizenz',
    none: 'Noch keine Lizenz. Lade die Datei, die du bekommen hast.',
    load: 'Lizenzdatei laden',
    replace: 'Andere Datei laden',
    remove: 'Lizenz entfernen',
    removeConfirm:
      'Lizenz entfernen? Neue Dokumente tragen dann wieder das Zeichen von StrataProx. Dein Logo und deine Farbe bleiben gespeichert.',
    holder: 'Für',
    until: 'Bis',
    state: {
      early: 'noch nicht gültig',
      valid: 'gültig',
      soon: 'läuft bald ab',
      ended: 'abgelaufen',
    },
    left: (days) =>
      days === 0
        ? 'Sie läuft heute ab.'
        : days === 1
          ? 'Sie läuft in 1 Tag ab.'
          : `Sie läuft in ${days} Tagen ab.`,
    ended:
      'Neue Dokumente tragen wieder das Zeichen von StrataProx. Dein Logo und deine Farbe bleiben gespeichert, und fertige Dokumente bleiben, wie sie sind.',
    checked: 'StrataProx prüft die Datei selbst und fragt niemanden im Internet.',
    added: (holder) => `Die Lizenz für ${holder} ist gültig.`,
    removed: 'Die Lizenz ist entfernt.',
  },
  look: {
    title: 'Logo und Farbe',
    locked: 'Zuerst die Lizenz',
    logo: 'Logo',
    logoHint:
      'PNG, JPG oder SVG. Es steht oben auf der ersten Seite, höchstens 6 cm breit. Das Notfallblatt bleibt ohne.',
    choose: 'Bild wählen',
    other: 'Anderes Bild wählen',
    noLogo: 'Noch kein Logo.',
    removeLogo: 'Logo entfernen',
    color: 'Farbe',
    colorHint: 'Für Titel und Linien, zum Beispiel #1d4f91. Leer = schwarz und grau.',
    colorBad: 'Ein # und sechs Ziffern oder Buchstaben von a bis f, zum Beispiel #1d4f91.',
    pale: 'Zu blass, um sie auf Papier zu lesen: Nur die Linien bekommen diese Farbe, die Titel bleiben schwarz.',
    saveColor: 'Farbe speichern',
    credit: '„Erstellt mit StrataProx“ schreiben',
    creditHint:
      'Eine kleine Zeile am Ende. Sie hilft anderen, StrataProx zu finden. Der Hinweis zur Gewährleistung bleibt, bis jemand den Plan geprüft und freigegeben hat.',
    preview: 'So sieht es aus',
    sampleTitle: 'Technisches Design',
    sampleText: 'Virtuelle Maschinen und Container',
    saved: 'Gespeichert. Es gilt ab jetzt für jedes Dokument.',
    see: 'Auf einem Dokument ansehen',
  },
  docs: {
    offer: 'Stattdessen oben dein eigenes Logo',
    soon: (days) =>
      `Die Lizenz für dein Logo läuft ${days === 0 ? 'heute' : days === 1 ? 'in 1 Tag' : `in ${days} Tagen`} ab.`,
    ended:
      'Die Lizenz für dein Logo ist abgelaufen, also tragen die Dokumente das Zeichen von StrataProx.',
    open: 'Zu den Einstellungen',
  },
};
