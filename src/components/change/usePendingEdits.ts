// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { haIsPending } from '../../engine/haChoice.ts';
import { useEffect, useMemo } from 'react';
import { diffProjects } from '../../engine/changePlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { nameOfEdits } from '../../lib/editFacts.ts';
import { openPage } from '../../lib/hashNav.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';

/** Whether the design of a running cluster was edited in what is work on its servers. */
export function usePendingEdits(): boolean {
  const config = useProject((s) => s.config);
  const asRuns = useProject((s) => s.asRuns);
  const change = useProject((s) => s.change);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  return useMemo(() => {
    if (change) return false;
    // Whom HA watches is work on the servers as well, though no setting of the design.
    if (haIsPending(guests, config, servers)) return true;
    if (!asRuns) return false;
    const { items, unplanned } = diffProjects(asRuns, config);
    return items.length + unplanned.length > 0;
  }, [asRuns, config, change, guests, servers]);
}

/** The answers to what such edits are. */
export function useEditAnswers() {
  const start = useProject((s) => s.startChange);
  const accept = useProject((s) => s.acceptEdits);
  const undo = useProject((s) => s.undoEdits);
  const T = useT();
  return {
    plan: () => {
      const { config, asRuns } = projectStore.getState();
      // What it changes says more than that something was edited.
      start(asRuns ? nameOfEdits(asRuns, config, T) : T.projects.change.editsName, {
        fromEdits: true,
        named: 'edits',
      });
      openPage({ view: 'change' });
    },
    accept,
    undo,
  };
}

/** A change nobody has named is called after its edits, also after the next one (round 28). */
export function useNameOfEdits(mayEdit: boolean) {
  const T = useT();
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const follows = useProject((s) => s.change?.named === 'edits' && !s.preparing);
  useEffect(() => {
    if (!follows || !mayEdit) return;
    // Not while somebody is typing.
    const later = setTimeout(() => {
      const { change, config, nameChange } = projectStore.getState();
      if (!change) return;
      const name = nameOfEdits(change.before, config, T);
      // Also once everything is taken back: the old name would say what is no longer so.
      if (name !== change.name) nameChange(name, true);
    }, 800);
    return () => clearTimeout(later);
  }, [config, follows, mayEdit, T, locale]);
}
