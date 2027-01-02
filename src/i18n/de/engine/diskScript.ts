// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { diskScript as en } from '../../en/engine/diskScript.ts';
import type { Translation } from '../../types.ts';

export const diskScript: Translation<typeof en> = {
  onlyApp: 'Dieses Skript läuft nur aus StrataProx, das fragt, welche Disks geleert werden.',
  inCluster:
    'Dieser Server ist in einem Cluster, dessen Einstellungen sich nicht lesen lassen: Welche Disks dazugehören, ist nicht bekannt, also wird nichts geleert.',
  kept: '= Nicht angeboten: %s. Sie gehört zu diesem Cluster, oder niemand kann sagen, dass sie es nicht tut.',
  noSystem:
    'Die Disks des laufenden Systems liessen sich nicht sicher erkennen, darum wird nichts geleert.',
  none: '= Keine andere Disk enthält Daten.',
  nothing: '= Keine Disk gewählt, nichts wurde geändert.',
  unknown: '! %s ist keine der angezeigten Disks.',
  changed:
    '! %s ist nicht mehr so, wie angezeigt, oder wird jetzt verwendet. Nichts wurde daran geändert.',
  busy: '! %s liess sich nicht leeren: Etwas verwendet die Disk noch, oder sie meldet einen Fehler.',
  cleared: '> %s ist jetzt leer (Seriennummer %s).',
};
