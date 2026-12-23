import { isBuilt } from '../../engine/changePicture.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { JumpRail } from '../ui/JumpRail.tsx';

/**
 * The left column of the Operation page: its sections, and for an imported cluster the parts of
 * the deployment plan that it still needs, as the plan itself is not in the menu then.
 */
export function OperationRail({ current }: { current: 'operation' | 'check' }) {
  const t = useT();
  const o = t.output.operation;
  const v = t.output.view;
  const running = useProject((s) => s.config.meta.running === true);
  const backup = useProject((s) => s.config.backup.solution !== 'none');
  const plan = useDeploymentPlan();
  const built = useProject((s) => isBuilt(s.config, s.servers, s.checklistState));
  const logged = useProject((s) => (s.taskLog?.length ?? 0) > 0);
  const more = [
    { route: { view: 'security' }, title: t.security.title },
    { route: { view: 'health' }, title: t.health.title },
    { route: { view: 'check' }, title: o.against },
    { route: { view: 'output', tab: 'export' }, title: o.export },
    { route: { view: 'output', tab: 'overview' }, title: t.app.topBar.deploymentPlan },
  ] as const;
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      {built && (
        <JumpRail
          label={o.sections}
          page={toHash({ view: 'operation' })}
          items={[
            { id: 'op-today', title: o.today },
            { id: 'plan-routines', title: v.routines.title },
            ...(plan.operate.some((s) => !s.every && !s.own)
              ? [{ id: 'op-once', title: v.routines.once }]
              : []),
            { id: 'op-health', title: o.health },
            { id: 'op-updates', title: t.guided.updates.section },
            ...(backup ? [{ id: 'op-restore', title: t.guided.restore.section }] : []),
            { id: 'op-access', title: t.guided.access.title },
            ...(logged ? [{ id: 'op-log', title: o.log.title }] : []),
            ...(hasService
              ? [
                  { id: 'history', title: t.service.history.title },
                  ...(isAdmin ? [{ id: 'op-mail', title: t.service.mail.title }] : []),
                ]
              : []),
            { id: 'op-ready', title: t.projects.ready.title },
            { id: 'op-loss', title: t.projects.rebuild.section },
          ]}
        />
      )}
      {running && (
        <nav aria-label={o.more} className="print:hidden">
          <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
            {o.more}
          </p>
          <ul className="flex gap-1 overflow-x-auto lg:ml-3 lg:flex-col lg:border-l lg:border-slate-300 lg:dark:border-slate-700">
            {more.map((m) => (
              <li key={m.title} className="shrink-0">
                <a
                  href={toHash(m.route)}
                  aria-current={m.route.view === current ? 'page' : undefined}
                  className="block rounded-lg px-3 py-1.5 text-sm whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 lg:whitespace-normal dark:text-slate-400 dark:hover:bg-slate-900 aria-[current=page]:bg-slate-100 aria-[current=page]:font-medium aria-[current=page]:text-slate-900 dark:aria-[current=page]:bg-slate-900 dark:aria-[current=page]:text-slate-100"
                >
                  {m.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
