// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { notThere } from './notThere.ts';
import { nicSpeed, nicSummary } from './inventory.ts';

/** The ports every server read has; '' where they differ, or are as the design says. */
export function otherPorts(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): string {
  const all = Object.values(currentReads(servers)).map((f) => nicSummary(f.nics.flatMap((n) => nicSpeed(n) ?? []).map((speed) => ({ count: 1, speed })), locale)); // prettier-ignore
  const [first = ''] = all;
  return all.some((x) => x !== first) || first === nicSummary(config.network.nicGroups, locale) ? '' : first; // prettier-ignore
}

/**
 * Parts of a running cluster's list that stand there from the design and were read otherwise, in
 * words; '' = none. A list of hardware that nobody has must say so. Pure.
 */
export function designOnly(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): string {
  if (!config.meta.running) return '';
  const t = MESSAGES[locale].engine.bom;
  const ports = otherPorts(config, servers, locale);
  const storages = [...notThere(config, plan, servers).storages];
  const what = [
    ...(ports ? [t.othersHave(ports)] : []),
    ...(storages.length > 0 ? [t.notThere(storages.join(', '))] : []),
  ];
  return what.length > 0 ? t.designOnly(what.join('; ')) : '';
}
