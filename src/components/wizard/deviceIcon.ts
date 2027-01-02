// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  Ban,
  BatteryCharging,
  Box,
  DatabaseBackup,
  HardDrive,
  Network,
  Server,
  type LucideIcon,
} from 'lucide-react';
import type { RackKind } from '../../engine/rackPlan.ts';

export const DEVICE_ICON: Record<RackKind, LucideIcon> = {
  ...{ server: Server, storage: HardDrive, backup: DatabaseBackup, switch: Network },
  ...{ ups: BatteryCharging, other: Box, taken: Ban },
};
