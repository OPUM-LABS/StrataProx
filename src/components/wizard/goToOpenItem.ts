import type { OpenItem } from '../../engine/openItems.ts';
import { goToField } from '../../lib/focusField.ts';
import type { ProjectConfig } from '../../model/schema.ts';

/** To where something open is answered. */
export const goToOpenItem = (item: OpenItem, mode: ProjectConfig['meta']['mode']): void =>
  item.kind === 'finding'
    ? goToField(item.finding.step, item.finding.field, mode)
    : goToField(item.step, item.field, mode);
