// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { cephRelease } from './cephCapacity.ts';
import type { Approval, ProjectConfig, ProjectData } from '../model/schema.ts';
import { documentConfig } from './report/documentProject.ts';
import { changedKeys } from './whatChanged.ts';

/**
 * Somebody has checked the plan and takes the responsibility for it (Documentation → “Checked and
 * approved”). The documents say so instead of “without warranty”, as long as what they tell is
 * what was approved: the design as it was then is kept, so any change of it ends the approval by
 * itself, and undoing that change brings it back. Pure.
 */

type Approved = Pick<ProjectData, 'config'> &
  Partial<Pick<ProjectData, 'guests' | 'change' | 'approval' | 'asRuns'>> & {
    /** The paper names the customer whose project it is: nobody wrote that into the design. */
    customerFilled?: true;
  };

/**
 * What an approval is about. Left out is what tells nothing about the design: name and dates, how
 * the documents look, how Proxmox VE is installed, the tasks of the operation, where parts are
 * delivered to and whether they are ordered. What somebody wrote into the documents counts: it stands above the approval.
 */
const ASIDE = ['meta', 'report', 'install', 'operations', 'order'];
function subject(config: ProjectConfig, guests: ProjectData['guests'] | undefined): ProjectData {
  const { meta, order } = config;
  const { storage } = config;
  // A change writes down which Ceph there is; that is no other design.
  const ceph = { ...storage.ceph, release: cephRelease(config) };
  const said = { ...config, storage: { ...storage, ceph } };
  const design = Object.fromEntries(Object.entries(said).filter(([k]) => !ASIDE.includes(k)));
  const { pveVersion, purpose, answers } = meta;
  const { intro, customer, company } = config.report;
  // Nothing but a delivery or a tick in it is the same as no order at all.
  const kept = Object.entries(order ?? {}).filter(
    ([k]) => k !== 'delivery' && k !== 'ordered' && k !== 'sent',
  );
  // What a cluster that runs is made of is there: a price on a list ends no approval of it (round 31).
  const parts = kept.length > 0 && !meta.running ? Object.fromEntries(kept) : undefined;
  return {
    config: {
      ...design,
      meta: { pveVersion, purpose, answers },
      order: parts,
      report: { intro, customer, company },
    },
    // The VMs of a running cluster come and go; whether a planned one is there says a read.
    guests: meta.running
      ? []
      : (guests ?? []).map((g) => ({ ...g, seen: undefined, adopted: undefined })),
  } as unknown as ProjectData;
}

/** The design an approval of today is about: with an open change, the cluster before it. */
export const approvalNow = (
  p: Approved,
  who: { name: string; company: string },
  at: string,
): Approval => ({
  ...{ name: who.name.trim(), company: who.company.trim(), at },
  // A copy: whatever changes the design later must not reach the approved one.
  config: structuredClone(documentConfig(p.config, p.change, p.asRuns)),
  guests: p.config.meta.running ? [] : structuredClone(p.guests ?? []),
});

export interface ApprovalState {
  approval: Approval;
  /** What is different since, as keys of whatChanged.ts; empty = it counts. */
  changed: string[];
}
/** null = nobody has approved anything. */
export function approvalOf(p: Approved): ApprovalState | null {
  const { approval } = p;
  if (!approval) return null;
  const doc = documentConfig(p.config, p.change, p.asRuns);
  const now = p.customerFilled ? { ...doc, report: { ...doc.report, customer: '' } } : doc;
  // Whether it runs already is no part of the design, but decides what counts.
  const then = {
    ...approval.config,
    meta: { ...approval.config.meta, running: now.meta.running },
  };
  return {
    approval,
    changed: changedKeys(subject(then, approval.guests), subject(now, p.guests)),
  };
}

/** The approval, if it still counts. */
export function validApproval(p: Approved): Approval | null {
  const state = approvalOf(p);
  return state && state.changed.length === 0 ? state.approval : null;
}

export const approvedBy = ({ name, company }: Pick<Approval, 'name' | 'company'>): string =>
  [name, company].filter(Boolean).join(', ');
