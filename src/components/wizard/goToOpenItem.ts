import type { OpenItem } from '../../engine/openItems.ts';
import { stepOfField } from '../../lib/designSteps.ts';
import { goToElement, goToField } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';

/** To where something open is answered. */
export function goToOpenItem(item: OpenItem): void {
  if (item.kind === 'finding')
    return goToField(stepOfField(item.finding.step, item.finding.field), item.finding.field);
  // Where the page of the network begins with that question, it is answered there.
  if (item.id === 'ports')
    return goToElement(toHash({ view: 'wizard', step: 'network' }), [
      '[data-field="network.have"]',
      `[data-field="${item.field}"]`,
    ]);
  goToField(stepOfField(item.step, item.field), item.field);
}
