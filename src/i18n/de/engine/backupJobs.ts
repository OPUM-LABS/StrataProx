// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { backupJobs as en } from '../../en/engine/backupJobs.ts';
import type { Translation } from '../../types.ts';

export const backupJobs: Translation<typeof en> = {
  all: 'Alle Gäste',
  allBut: (list) => `Alle Gäste ausser ${list}`,
  some: (count, list) => `${count} ${count === 1 ? 'Gast' : 'Gäste'}: ${list}`,
  pool: (pool) => `Die Gäste im Pool ${pool}`,
  onNode: (what, node) => `${what}, nur auf ${node}`,
  keepAll: 'Alle',
  keepElsewhere: 'Wie es der Storage oder der Backup-Server vorgibt',
  keep: {
    last: (c) => `${c} neueste`,
    daily: (c) => `${c} tägliche`,
    weekly: (c) => `${c} wöchentliche`,
    monthly: (c) => `${c} monatliche`,
    yearly: (c) => `${c} jährliche`,
  },
  defaultStorage: 'Standard-Storage',
};
