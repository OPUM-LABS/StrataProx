// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useMemo } from 'react';
import { problemsOf } from '../../lib/operation.ts';
import { useClusterState } from '../operation/useOperation.ts';
import { newsOf, noticesOf, troubleNotice } from '../../lib/notices.ts';
import { useActivity, forgetMarks } from '../../store/activity.ts';
import { useConnections } from '../../store/connections.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useAwayHost, useAway } from '../service/useAway.ts';
import { useReading } from '../service/useReading.ts';
import { useActivityGroups } from './useActivityGroups.ts';

/** What the bell says: the groups of the panel, what needs somebody, and what of it is news. */
export function useNews(making: boolean) {
  const { seen, read, unsent, backup: own, newer, known } = useActivity();
  const { state } = useConnections();
  const canEdit = useMayEdit();
  const follows = useProject((s) => s.follows);
  const backup = useProject((s) => s.followsBackup);
  const devices = useProject((s) => s.devices);
  const through = state?.servers.find((s) => s.id === follows);
  // Here, as the bell is on every page: it goes on asking whichever of them is open.
  const reading = useReading('state');
  const asking = useAway(reading);
  // While it is asked again the last attempt still counts: else the fault was red for that moment.
  const before = useAwayHost(reading.cluster, reading.cluster?.error ? reading.cluster : undefined);
  const away = asking || before ? (follows ?? '') : '';
  const groups = useActivityGroups(making, away);
  const today = useClusterState();
  const of = useProject((s) => s.config.meta.createdAt);
  const connected = through !== undefined;
  const trouble = useMemo(
    () => (connected ? troubleNotice(problemsOf(today), of, today.readAt) : []),
    [connected, today, of],
  );
  const all = useMemo(
    () =>
      state && known ? [...trouble, ...noticesOf(state.servers, unsent, own, newer, away)] : null,
    [state, known, trouble, unsent, own, newer, away],
  );
  const notices = useMemo(() => {
    const mine = new Set([follows, backup, ...(devices ?? []).map((d) => d.connection)]);
    // Of the open project, and of StrataProx itself. Whoever only looks can do nothing about it.
    return (all ?? []).filter((n) => (n.kind === 'today' ? !making : n.server === undefined) || (!making && canEdit && mine.has(n.server))); // prettier-ignore
  }, [all, follows, backup, devices, making, canEdit]);
  useEffect(() => {
    if (all) forgetMarks(all);
  }, [all]);
  const news = useMemo(() => newsOf(groups, notices, { seen, read }), [groups, notices, seen, read]); // prettier-ignore
  return { ...groups, notices, news };
}
