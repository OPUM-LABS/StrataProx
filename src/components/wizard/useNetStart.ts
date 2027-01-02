// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isInUse } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * Whether the Networking page starts with what is there and a way to choose: of a cluster that runs
 * all of that is known, and it is changed where it stands.
 */
export const useNetStart = (): boolean => !useProject(isInUse);
