import type { OpenItem } from '../../engine/openItems.ts';
import { stepOfField } from '../../lib/designSteps.ts';
import { goToField } from '../../lib/focusField.ts';

/** To where something open is answered. */
export const goToOpenItem = (item: OpenItem): void =>
  item.kind === 'finding'
    ? goToField(stepOfField(item.finding.step, item.finding.field), item.finding.field)
    : goToField(stepOfField(item.step, item.field), item.field);
