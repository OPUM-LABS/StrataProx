import { useMemo } from 'react';
import { diffProjects } from '../../engine/changePlan.ts';
import { changePicture } from '../../engine/changePicture.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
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
  const t = useT().projects.change;
  const locale = useLocale();
  return {
    plan: () => {
      const { config, asRuns } = projectStore.getState();
      // What it changes says more than that something was edited.
      const fact = asRuns && changePicture(asRuns, config, [], {}, locale).facts[0];
      const name = fact ? `${fact.label}: ${fact.to ?? '–'}` : t.editsName;
      start(name.length > 80 ? `${name.slice(0, 78)} …` : name, { fromEdits: true });
      window.location.hash = toHash({ view: 'change' });
      window.scrollTo({ top: 0 });
    },
    accept,
    undo,
  };
}
