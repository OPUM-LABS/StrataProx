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
