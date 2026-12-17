import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { checklistProgress, generateChecklist } from '../../engine/checklistGenerator.ts';
import { haReadiness } from '../../engine/haReadiness.ts';
import { roleLabel } from '../../engine/networkGenerator.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { NIC_SPEED_LABEL, describeNics } from '../../model/derive.ts';
import {
  BACKUP_SOLUTION_LABEL,
  MESH_MODE_LABEL,
  PBS_PLACEMENT_LABEL,
  PRIMARY_STORAGE_LABEL,
} from '../../model/labels.ts';
import { useProject } from '../../store/projectStore.ts';
import { ScoreRing } from '../health/ScoreRing.tsx';
import { SEVERITY_STYLE } from '../health/severity.ts';

const HA_STYLE = {
  'not-requested': { icon: ShieldCheck, cls: 'text-slate-500' },
  impossible: { icon: ShieldX, cls: 'text-red-500' },
  blocked: { icon: ShieldX, cls: 'text-red-500' },
  'ready-with-warnings': { icon: ShieldAlert, cls: 'text-amber-500' },
  ready: { icon: ShieldCheck, cls: 'text-emerald-500' },
} as const;

/** Architecture summary (PLAN.md §9). */
export function Summary() {
  const config = useProject((s) => s.config);
  const checklistState = useProject((s) => s.checklistState);
  const evaluation = useEvaluation();
  const plan = useNetworkPlan();
  const d = plan.derived;
  const ha = haReadiness(config, d, evaluation);
  const HaIcon = HA_STYLE[ha.status].icon;
  const steps = useMemo(() => generateChecklist(config, plan), [config, plan]);
  const progress = checklistProgress(steps, checklistState);

  const open = evaluation.findings.filter((f) => f.status === 'open' && f.severity !== 'info');
  const accepted = evaluation.findings.filter((f) => f.status === 'accepted');
  const { cluster, network, storage, backup } = config;
  const bonds = plan.links.filter((l) => l.kind === 'bond');
  const vlanIds = [
    ...new Set(plan.assignments.map((a) => a.vlan).filter((v): v is number => v !== null)),
  ].sort((a, b) => a - b);
  const corosyncLinks = plan.assignments.filter((a) => a.role.startsWith('corosync'));

  return (
    <div className="flex flex-col gap-5">
      {/* Verdicts */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <ScoreRing score={evaluation.score} hasCritical={evaluation.counts.critical > 0} />
        </Card>
        <Card>
          <div className="flex items-start gap-3">
            <HaIcon className={`h-8 w-8 shrink-0 ${HA_STYLE[ha.status].cls}`} aria-hidden />
            <div>
              <p className="text-sm font-semibold">{ha.label}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{ha.detail}</p>
            </div>
          </div>
        </Card>
        <Card>
          <p className="text-sm font-semibold">Checklist</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {progress.done} of {progress.total} steps done
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-accent-500"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </Card>
      </div>

      {/* Architecture */}
      <div className="grid gap-4 md:grid-cols-2">
        <FactCard
          title="Cluster & compute"
          facts={[
            [
              'Topology',
              d.isCluster
                ? `${d.nodeCount}-node cluster “${cluster.clusterName}”`
                : 'Standalone node',
            ],
            [
              'Nodes',
              `${network.addressing.nodeNamePrefix}1${d.nodeCount > 1 ? ` … ${network.addressing.nodeNamePrefix}${d.nodeCount}` : ''}.${network.addressing.domain}`,
            ],
            [
              'Quorum',
              d.isCluster
                ? `${d.expectedVotes} votes${d.hasQDevice ? ' (incl. QDevice)' : ''}, ${d.quorum} required`
                : '—',
            ],
            [
              'Tolerated failures',
              `${d.toleratedNodeFailures} node${d.toleratedNodeFailures === 1 ? '' : 's'}`,
            ],
            [
              'Proxmox VE',
              `${config.meta.pveVersion}.x · ${backup.repository === 'enterprise' ? 'enterprise' : 'no-subscription'} repository`,
            ],
          ]}
        />
        <FactCard
          title="Network"
          facts={[
            ['NICs per node', describeNics(config)],
            [
              'Bonds',
              bonds.length
                ? bonds
                    .map(
                      (b) =>
                        `${b.name} (2× ${NIC_SPEED_LABEL[b.members[0]!.speed]}, ${b.bondMode})`,
                    )
                    .join(', ')
                : 'none',
            ],
            [
              'VLANs',
              network.switch.vlan8021q
                ? vlanIds.length
                  ? vlanIds.join(', ')
                  : 'none used'
                : 'not available',
            ],
            [
              'Corosync',
              corosyncLinks.length
                ? corosyncLinks
                    .map((a) => `${roleLabel(a.role).replace('Corosync ', '')} on ${a.iface}`)
                    .join(', ')
                : '—',
            ],
            [
              'Stack',
              network.stack === 'sdn' ? 'Proxmox SDN on Linux bridges' : 'Linux bridges & bonds',
            ],
          ]}
        />
        <FactCard
          title="Storage"
          facts={[
            ['Primary', PRIMARY_STORAGE_LABEL[storage.primary]],
            ...(storage.primary === 'shared-block'
              ? ([
                  [
                    'SAN',
                    `${storage.sharedBlockProtocol === 'fc' ? 'Fibre Channel' : 'iSCSI'}, ${storage.multipathPaths} path${storage.multipathPaths === 1 ? '' : 's'}`,
                  ],
                ] as [string, string][])
              : []),
            ...(storage.primary === 'shared-file'
              ? ([['Protocol', storage.sharedFileProtocol.toUpperCase()]] as [string, string][])
              : []),
            [
              'Storage network',
              plan.mesh
                ? `Full mesh, ${MESH_MODE_LABEL[plan.mesh.mode]}`
                : storage.dedicatedStorageNetwork
                  ? 'Dedicated'
                  : 'Shared with other traffic',
            ],
            ['Boot disks', storage.bootDisk === 'zfs-mirror' ? 'ZFS RAID1 mirror' : 'Single disk'],
          ]}
        />
        <FactCard
          title="Backup & operations"
          facts={[
            ['Backup', BACKUP_SOLUTION_LABEL[backup.solution]],
            ...(d.usesPbs
              ? ([['PBS placement', PBS_PLACEMENT_LABEL[backup.pbsPlacement]]] as [
                  string,
                  string,
                ][])
              : []),
            [
              'Offsite copy',
              backup.solution === 'none'
                ? '—'
                : backup.offsiteCopy || (d.usesPbs && backup.pbsPlacement === 'remote')
                  ? 'Yes'
                  : 'No',
            ],
            [
              'Features',
              [
                backup.features.gpuPassthrough && 'GPU passthrough',
                backup.features.nestedVirt && 'nested virtualization',
                backup.features.vlanAwareBridges && 'VLAN-aware bridges',
              ]
                .filter(Boolean)
                .join(', ') || 'none',
            ],
          ]}
        />
      </div>

      {/* Findings */}
      <Card title={`Open issues (${open.length})`}>
        {open.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> No open critical issues or warnings.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {open.map((f) => {
              const Icon = f.severity === 'critical' ? AlertOctagon : AlertTriangle;
              return (
                <li key={f.ruleId} className="flex items-start gap-2 text-sm">
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${SEVERITY_STYLE[f.severity].text}`}
                    aria-label={SEVERITY_STYLE[f.severity].label}
                  />
                  <button
                    type="button"
                    onClick={() => goToField(f.step, f.field)}
                    className="text-left hover:underline"
                  >
                    {f.title}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {accepted.length > 0 && (
        <section className="rounded-xl border border-amber-400/60 bg-amber-50 p-5 dark:border-amber-500/40 dark:bg-amber-950/30">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4" aria-hidden />
            Accepted risks ({accepted.length}) — this design deviates from best practice
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {accepted.map((f) => (
              <li key={f.ruleId} className="text-sm">
                <p className="font-medium">
                  {f.title}{' '}
                  <span className="text-xs font-normal text-slate-500">({f.severity})</span>
                </p>
                <p className="mt-0.5 text-slate-700 italic dark:text-slate-300">
                  “{f.acceptance?.reason}”
                </p>
                <p className="text-xs text-slate-500">
                  Accepted {f.acceptance && new Date(f.acceptance.acceptedAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {evaluation.passed.length} of {evaluation.passed.length + evaluation.findings.length}{' '}
        best-practice checks passed · {evaluation.counts.info} recommendation
        {evaluation.counts.info === 1 ? '' : 's'} in the health sidebar.
      </p>
    </div>
  );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 break-inside-avoid dark:border-slate-800 dark:bg-slate-900/60">
      {title && <h2 className="mb-3 text-sm font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

function FactCard({ title, facts }: { title: string; facts: [string, string][] }) {
  return (
    <Card title={title}>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
