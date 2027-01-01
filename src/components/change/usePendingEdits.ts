import { useEffect, useMemo } from 'react';
import { diffProjects } from '../../engine/changePlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { editFacts, nameOfEdits } from '../../lib/editFacts.ts';
import { openPage } from '../../lib/hashNav.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';

/** Whether the design of a running cluster was edited in what is work on its servers. */
export function usePendingEdits(): boolean {
  const config = useProject((s) => s.config);
  const asRuns = useProject((s) => s.asRuns);
  const change = useProject((s) => s.change);
  return useMemo(() => {
    if (!asRuns || change) return false;
    const { items, unplanned } = diffProjects(asRuns, config);
    return items.length + unplanned.length > 0;
  }, [asRuns, config, change]);
}

/** The answers to what such edits are. */
export function useEditAnswers() {
  const start = useProject((s) => s.startChange);
  const accept = useProject((s) => s.acceptEdits);
  const undo = useProject((s) => s.undoEdits);
  const T = useT();
  const locale = useLocale();
  return {
    plan: () => {
      const { config, asRuns, servers } = projectStore.getState();
      // What it changes says more than that something was edited.
      const facts = asRuns ? editFacts(asRuns, config, T, locale, servers) : [];
      start(nameOfEdits(facts, T), { fromEdits: true, named: 'edits' });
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
      const { change, config, servers, nameChange } = projectStore.getState();
      if (!change) return;
      const facts = editFacts(change.before, config, T, locale, servers);
      const name = nameOfEdits(facts, T);
      if (facts.length > 0 && name !== change.name) nameChange(name, true);
    }, 800);
    return () => clearTimeout(later);
  }, [config, follows, mayEdit, T, locale]);
}
