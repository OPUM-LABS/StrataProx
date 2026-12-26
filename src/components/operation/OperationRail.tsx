import {
  CalendarCheck,
  Database,
  DownloadCloud,
  GitCompare,
  HeartPulse,
  LifeBuoy,
  ListTodo,
  Plug,
  Server,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import type { OperationView } from '../../lib/places.ts';
import { hasService } from '../../lib/service.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { useProject } from '../../store/projectStore.ts';
import { PageRail } from '../ui/PageRail.tsx';
import { useOperationCounts } from './useOperationCounts.ts';

/** The left column of everything under Operation: its pages, with what waits on each. */
export function OperationRail({ current }: { current: OperationView }) {
  const t = useT();
  const o = t.output.operation;
  const n = useOperationCounts(current);
  const ceph = useProject((s) => hasCeph(s.config));
  const holes = (n.security?.attacked ?? 0) + n.devices;
  return (
    <PageRail
      label={o.sections}
      current={current}
      pages={[
        {
          ...{ route: { view: 'operation' }, title: o.today, icon: CalendarCheck },
          ...{ count: n.today, countLabel: o.waiting(n.today) },
        },
        { route: { view: 'trouble' }, title: t.trouble.rail, icon: Siren },
        { route: { view: 'servers' }, title: t.servers.title, icon: Server },
        { route: { view: 'tasks' }, title: t.output.view.routines.title, icon: ListTodo },
        {
          ...{ route: { view: 'updates' }, title: t.guided.updates.section, icon: DownloadCloud },
          ...{ count: n.updates ?? 0, countLabel: o.glance.updates(n.updates ?? 0, n.servers) },
        },
        {
          ...{ route: { view: 'security' }, title: t.security.title, icon: ShieldCheck },
          ...{ count: holes, countLabel: o.waiting(holes) },
        },
        { route: { view: 'loss' }, title: o.loss, icon: LifeBuoy },
        { route: { view: 'status' }, title: o.health, icon: HeartPulse },
        ...(ceph
          ? [{ route: { view: 'ceph' as const }, title: t.ceph.title, icon: Database }]
          : []),
        { route: { view: 'check' }, title: o.against, icon: GitCompare },
        ...(hasService
          ? [
              {
                route: { view: 'connections' as const },
                title: t.service.reads.connections,
                icon: Plug,
              },
            ]
          : []),
      ]}
    />
  );
}
