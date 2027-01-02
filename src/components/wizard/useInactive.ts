// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { inactiveReason, type InactiveOption } from '../../model/inactive.ts';
import { useProject } from '../../store/projectStore.ts';

/** The reason an option does nothing with the current choices, as text; undefined when it acts. */
export function useInactive(): (option: InactiveOption) => string | undefined {
  const config = useProject((s) => s.config);
  const t = useT();
  return (option) => {
    const reason = inactiveReason(config, option);
    return reason ? t.wizard.inactive[reason] : undefined;
  };
}
