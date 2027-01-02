// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { restoreScript as en } from '../../en/engine/restoreScript.ts';
import type { Translation } from '../../types.ts';

export const restoreScript: Translation<typeof en> = {
  title: 'StrataProx: die Gäste aus den Backups zurückholen',
  intro: [
    'Als root auf dem ersten Server ausführen, wenn Cluster, Speicher und Backups eingerichtet sind.',
    'Ohne Option zeigt es nur, was es tun würde; mit --apply tut es das.',
    'Es fasst keinen Gast an, der da ist, und startet keinen. Nach einem Fehler einfach erneut ausführen.',
  ],
  before: 'Nur Backups von vor der gewählten Nacht (Sekunden seit 1970).',
  newest: 'Keine Nacht gewählt: das neueste Backup jedes Gastes.',
  columns: 'Art und ID, Server, HA, Pool, Name; die ersten zuerst.',
  sections: {
    guests: 'Gäste und ihre Backups',
    restore: 'Zurückholen',
    access: 'Firewall-Regeln und Rechte',
  },
  access: {
    ask: '%s Rechte und %s Firewall-Dateien zurückbringen? Die Firewall bleibt aus.',
    nothing: '= Alles von vorher ist da.',
    notNow: 'Die Firewall-Regeln und Rechte wurden nicht zurückgebracht.',
    fileThere: '= %s ist schon da und bleibt, wie es ist',
    failed: '! Das hat nicht geklappt: %s',
    off: '! Die Firewall ist aus. Schau dir zuerst die Regeln an und schalte sie dann ein, mit einer offenen Konsole auf einem Server: Datacenter > Firewall > Options.',
    later:
      '! Das braucht ein Geheimnis, das StrataProx nie hatte. Mach es von Hand; ein API-Token bekommt einen neuen Wert, der dort eingetragen werden muss, wo er gebraucht wird:',
    factors: '! Zweite Faktoren müssen ihre Benutzer neu einrichten.',
  },
  ask: 'Jetzt %s Gäste zurückholen? Das kann Stunden dauern. Gestartet werden sie nicht.',
  msg: {
    needRoot: 'Als root ausführen: --apply holt Gäste zurück.',
    noBackupStorage:
      'Der Backup-Server ist nicht verbunden: Den Storage pbs1 gibt es nicht. Zuerst das Cluster-Skript ausführen.',
    noStorage: 'Den Storage %s gibt es noch nicht. Zuerst das Cluster-Skript ausführen.',
    noList: 'Der Backup-Server sagt nicht, welche Backups er hat. Ist er erreichbar?',
    noKey:
      'Diese Backups sind verschlüsselt, und ihr Schlüssel fehlt. Das Cluster-Skript erneut ausführen: Es fragt nach dem alten Schlüssel.',
    there: '= %s %s ist schon da',
    none: '! %s %s hat kein Backup',
    late: '! %s %s hat nur Backups von nach der gewählten Nacht, das älteste vom %s. Wenn du ihm traust, hol es von Hand zurück: %s',
    plan: '> %s %s: Backup vom %s, auf %s',
    otherStorage: '    sein Storage von früher fehlt: auf %s',
    would: '> würde %s Gäste zurückholen',
    notNow: 'Nichts wurde zurückgeholt.',
    restoring: '> %s von %s: %s %s auf %s',
    failed: '! %s %s wurde nicht zurückgeholt. Der Grund steht darüber.',
    bridges:
      '! Diese Gäste brauchen ein Netz, das es nicht gibt. Wähl in ihren Einstellungen ein anderes, bevor du sie startest:',
    someFailed:
      '! Nicht zurückgeholt. Löse, was die Ausgabe sagt, dann dieses Skript erneut ausführen:',
    missing: '! Ohne Backup, das sich zurückholen lässt:',
    done: 'Fertig. Starte die Gäste einzeln, die wichtigsten zuerst, und schau, ob sie laufen.',
  },
};
