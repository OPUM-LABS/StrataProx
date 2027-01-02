// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { validApproval } from '../engine/approval.ts';
import { waitingChanges } from './pausedChange.ts';
import type { Change, ProjectData } from '../model/schema.ts';

/** Who did something, and what colleagues wrote down for each other. */
const PERSONAL = new Set(['who', 'by', 'note', 'contact']);

function blank(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(blank);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      k,
      // `read`: nobody did it, a read of the servers showed it.
      PERSONAL.has(k) && typeof v === 'string' && v !== 'read' ? '' : blank(v),
    ]),
  );
}

/**
 * A project for somebody who looks at it from outside, such as the customer it is about: without
 * names of colleagues, whom to call, their notes, and what was offered or ordered. Pure.
 */
export function withoutNotes(project: ProjectData): ProjectData {
  const p = blank(project) as ProjectData;
  // Without the order nobody could see that it ended because of one.
  if (!validApproval(project)) delete p.approval;
  // What nobody has signed yet is a draft of colleagues.
  if (!p.recordSigned && p.handover) delete p.handover.kept;
  const waits = waitingChanges(p.change);
  if (p.change) delete p.change.prepared;
  for (const w of waits) delete (w.change as Change).prepared;
  for (const c of [
    p.config,
    p.asRuns,
    p.change?.before,
    ...waits.flatMap((w) => [w.config, w.change.before]),
    p.approval?.config,
  ]) {
    if (!c) continue;
    delete c.order;
    delete c.report.help;
  }
  return p;
}
