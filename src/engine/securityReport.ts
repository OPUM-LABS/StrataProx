// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { AcceptedHole, CheckedMachine, SecurityReport } from '../model/securityFacts.ts';
import { acceptanceOf, urgentHoles } from './securityAccept.ts';

/** The page “Security” as text: lines for the mail at night, rows for a table. Pure. */

const MAX_LINES = 15;
const whereOf = (m: CheckedMachine) =>
  m.kind === 'app'
    ? `${m.name} (${[m.image, m.inside || m.node].filter(Boolean).join(', ')})`
    : m.id === undefined
      ? m.name
      : `${m.name} (${m.id})`;

/** One line for each urgent hole; `key` stays the same, whatever machines come and go. */
export function urgentLines(
  machines: readonly CheckedMachine[],
  locale: Locale,
): { key: string; text: string }[] {
  const t = MESSAGES[locale].security;
  const all = urgentHoles(machines);
  return all.map(({ package: name, hole, finding, machines: hit }, i) => {
    const on = hit.slice(0, 5).map(whereOf).join(', ');
    const text = [
      `${hole.id} (${name})`,
      hole.attacked ? t.attackedNow : '',
      `${on}${hit.length > 5 ? ' …' : ''}`,
      t.state[finding.state],
    ]
      .filter(Boolean)
      .join(' · ');
    // The rest is only counted, but each one is known, so that a new one is noticed.
    return {
      key: `hole:${name}:${hole.id}`,
      text: i < MAX_LINES ? text : i === MAX_LINES ? t.mailMore(all.length - MAX_LINES) : '',
    };
  });
}

/** Everything that was found, a row for each hole on each machine, also what is accepted. */
export function securityRows(
  reports: readonly SecurityReport[],
  accepted: readonly AcceptedHole[],
  locale: Locale,
  now: string,
): { header: string[]; rows: (string | number)[][] } {
  const t = MESSAGES[locale].security;
  const c = t.table;
  const rows = reports
    .flatMap((r) => r.machines)
    .flatMap((m) =>
      m.findings.flatMap((f) =>
        f.holes.map((h) => {
          const a = acceptanceOf(accepted, f, h, now);
          return [
            ...[m.name, m.id ?? '', m.node, m.image ?? '', m.system, f.package, f.installed],
            ...[t.state[f.state], f.fixed ?? '', h.id, (h.cves ?? []).join(' ')],
            ...[h.attacked ? c.yes : '', h.likely === undefined ? '' : Math.round(h.likely * 1000) / 10], // prettier-ignore
            ...[h.since?.slice(0, 10) ?? '', a?.until.slice(0, 10) ?? '', a?.reason ?? '', h.url],
          ];
        }),
      ),
    );
  return { header: c.columns, rows };
}
