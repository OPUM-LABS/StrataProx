import type { OpenItem } from '../../engine/openItems.ts';
import { goToField } from '../../lib/focusField.ts';

/** To where something open is answered. */
export const goToOpenItem = (item: OpenItem): void =>
  item.kind === 'finding'
    ? goToField(item.finding.step, item.finding.field)
    : goToField(item.step, item.field);
