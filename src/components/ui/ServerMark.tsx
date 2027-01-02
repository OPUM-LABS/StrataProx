// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ServerCog, TriangleAlert } from 'lucide-react';
import { serverMarks, type FieldMark } from '../../engine/serverImport.ts';
import { useT } from '../../i18n/index.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import type { ServerFacts } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

let cache: {
  config: ProjectConfig;
  servers: Record<string, ServerFacts>;
  marks: Record<string, FieldMark>;
} | null = null;

/** Marks for the current project, computed once per change (every field asks). */
function marksFor(config: ProjectConfig, servers: Record<string, ServerFacts>) {
  if (cache?.config !== config || cache.servers !== servers)
    cache = { config, servers, marks: serverMarks(config, servers) };
  return cache.marks;
}

/** “From server” badge, or the value a server reports when the plan differs (PLAN.md v1.4). */
export function ServerMark({ field }: { field: string }) {
  const t = useT();
  const m = t.wizard.serverMark;
  const mark = useProject((s) => marksFor(s.config, s.servers)[field]);
  if (!mark) return null;
  const hosts = mark.hosts.join(', ');
  if (mark.state === 'from')
    return (
      <span
        title={m.fromTitle(hosts)}
        className="inline-flex items-center gap-1 rounded-sm bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-800 dark:bg-slate-950/60 dark:text-slate-300"
      >
        <ServerCog className="h-3 w-3" aria-hidden />
        {m.from}
        <span className="sr-only"> ({hosts})</span>
      </span>
    );
  const value =
    field === 'storage.bootDisk'
      ? (t.engine.inventory.bootDisks[mark.value as 'single'] ?? mark.value)
      : field === 'storage.ceph.media'
        ? mark.value?.toUpperCase()
        : mark.value;
  return (
    <span className="inline-flex items-center gap-1 rounded-sm bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
      <TriangleAlert className="h-3 w-3" aria-hidden />
      {m.differs(hosts, mark.hosts.length, value ?? '')}
    </span>
  );
}
