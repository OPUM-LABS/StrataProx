// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isBuilt } from '../../engine/changePicture.ts';
import type { Into } from '../../lib/pendingReads.ts';
import { useProject } from '../../store/projectStore.ts';

/** Of a cluster that is there a read tells how it is; before, it is about the design. */
export const useInto = (): Into =>
  useProject((s) =>
    isBuilt(s.config, s.servers, s.checklistState, s.deployed) ? 'state' : 'design',
  );
