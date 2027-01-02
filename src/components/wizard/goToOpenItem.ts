// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { projectStore } from '../../store/projectStore.ts';
import { openGateways } from '../../engine/addressPlan.ts';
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
  // A line of the table of networks, whose settings are there once it is open.
  if (item.id === 'vmGateway') {
    const { config } = projectStore.getState();
    const [first] = openGateways(config);
    const row = `[data-network="vnet:${Math.max(
      0,
      config.network.sdn.vnets.findIndex((v) => v.id === first?.id),
    )}"]`;
    goToElement(toHash({ view: 'wizard', step: 'network' }), [row]);
    window.setTimeout(() => document.querySelector<HTMLElement>(`${row} button[aria-expanded="false"]`)?.click(), 400); // prettier-ignore
    return;
  }
  goToField(stepOfField(item.step, item.field), item.field);
}
