import { useEffect, useMemo } from 'react';
import { newsOf, noticesOf } from '../../lib/notices.ts';
import { useActivity, forgetMarks } from '../../store/activity.ts';
import { useConnections } from '../../store/connections.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useAwayHost } from '../service/useAway.ts';
import { useActivityGroups } from './useActivityGroups.ts';

/** What the bell says: the groups of the panel, what needs somebody, and what of it is news. */
export function useNews(making: boolean) {
  const groups = useActivityGroups(making);
  const { seen, read, unsent, backup: own, newer, known } = useActivity();
  const { state } = useConnections();
  const canEdit = useMayEdit();
  const follows = useProject((s) => s.follows);
  const backup = useProject((s) => s.followsBackup);
  const devices = useProject((s) => s.devices);
  const through = state?.servers.find((s) => s.id === follows);
  const away = useAwayHost(through, through) ? (follows ?? '') : '';
  const all = useMemo(
    () => (state && known ? noticesOf(state.servers, unsent, own, newer, away) : null),
    [state, known, unsent, own, newer, away],
  );
  const notices = useMemo(() => {
    const mine = new Set([follows, backup, ...(devices ?? []).map((d) => d.connection)]);
    // Of the open project, and of StrataProx itself. Whoever only looks can do nothing about it.
    return (all ?? []).filter((n) => n.server === undefined || (!making && canEdit && mine.has(n.server))); // prettier-ignore
  }, [all, follows, backup, devices, making, canEdit]);
  useEffect(() => {
    if (all) forgetMarks(all);
  }, [all]);
  const news = useMemo(() => newsOf(groups, notices, { seen, read }), [groups, notices, seen, read]); // prettier-ignore
  return { ...groups, notices, news };
}
