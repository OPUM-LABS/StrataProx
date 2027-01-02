// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mayGoFirst } from './secondRepair.ts';
import { useDraft } from '../../store/useDraft.ts';
import { offNow } from '../../engine/serverState.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { repairNeeds } from '../../lib/repairNeeds.ts';
import { spaceForThem, onlyThere } from '../../lib/onlyThere.ts';
import {
  ArrowRightLeft,
  Cable,
  ArrowUpCircle,
  Ban,
  ChevronRight,
  Cpu,
  Database,
  HardDrive,
  Network,
  Pencil,
  RefreshCw,
  Server,
  ServerCrash,
  ServerOff,
  Vote,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { toHash, openPage } from '../../lib/hashNav.ts';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { changeNames } from '../../engine/changeNames.ts';
import { isBuilt } from '../../engine/changePicture.ts';
import {
  changeBlockers,
  QUICK_CHANGE_FIELD,
  quickChanges,
  removable,
  removalBlocker,
  repairKinds,
  type ChangeBlocker,
  type QuickChange,
} from '../../engine/changePlan.ts';
import { cardRows, renamesOf } from '../../engine/nicRename.ts';
import { allNodes, nodeInfo } from '../../engine/networkRenderer.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { canDeploy } from '../../lib/service.ts';
import { sayInUse } from '../../store/endSetup.ts';
import { useDeployment } from '../service/useDeployment.ts';
import { isInUse } from '../../lib/inUse.ts';
import { waitingChanges, canWait } from '../../lib/pausedChange.ts';
import { goToElement, goToField } from '../../lib/focusField.ts';
import { withFreeServers } from '../../model/serverOrder.ts';
import { ChangeSchema, type Change, type Repair } from '../../model/schema.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { PoolRepairCard } from './PoolRepairCard.tsx';
import { PreparedList } from './PreparedList.tsx';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Blocker } from './Blocker.tsx';
import { ChangeHistory } from './ChangeHistory.tsx';
import { useEditAnswers, usePendingEdits } from './usePendingEdits.ts';

const parseName = ChangeSchema.shape.name;

const REPAIR_ICON: Record<Repair['kind'], LucideIcon> = {
  osd: HardDrive,
  'boot-disk': HardDrive,
  'pool-disk': HardDrive,
  server: ServerCrash,
};
const QUICK_ICON: Record<QuickChange, LucideIcon> = {
  'guest-network': Network,
  'add-server': Server,
  'swap-server': RefreshCw,
  'remove-server': ServerOff,
  upgrade: ArrowUpCircle,
  qdevice: Vote,
  'ceph-disks': HardDrive,
  storage: Database,
  hardware: Cpu,
  ports: Cable,
};

/** No change is open: what has failed first, then the common changes, then any other. */
export function StartChange({
  initial,
  removing,
  onEditTarget,
}: {
  initial?: Repair | undefined;
  /** The server that is chosen to leave already. */
  removing?: number | undefined;
  onEditTarget: () => void;
}) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const ticks = useProject((s) => s.checklistState);
  const pending = usePendingEdits();
  const answers = useEditAnswers();
  const c = useT().projects.change;
  const there = useProject(isInUse);
  const built = there || isBuilt(config, servers, ticks);
  // First what the edits are: a change starts from the cluster as it runs. And before the
  // deployment has ended, its scripts carry out whatever the design says.
  const failed = pending ? c.firstEdits : undefined;
  const locked = failed ?? (there ? undefined : c.firstDeploy);
  return (
    <>
      {pending && (
        <Banner tone="warning" title={c.edits}>
          <p>{c.editsText}</p>
          <span className="mt-2 flex flex-wrap gap-2">
            <Button variant="primary" onClick={answers.plan}>
              {c.editsPlan}
            </Button>
            <Button onClick={answers.accept}>{c.editsAccept}</Button>
            <Button variant="ghost" onClick={answers.undo}>
              {c.editsUndo}
            </Button>
          </span>
        </Banner>
      )}
      {!there && !pending && <NotInUse formed={built} onEditTarget={onEditTarget} />}
      <Repairs initial={initial} locked={failed} folded={!built && !initial} />
      <CommonChanges locked={locked} folded={!built} removing={removing} />
      <PreparedList locked={locked} />
      <Moving />
      <OwnChange locked={locked} folded={!built} />
      <ChangeHistory />
    </>
  );
}

/** The cluster is not there yet: whatever is to be different belongs into the design. */
function NotInUse({ formed, onEditTarget }: { formed: boolean; onEditTarget: () => void }) {
  const c = useT().projects.change;
  const locale = useLocale();
  const plan = useDeploymentPlan();
  const { state } = useDeployment(canDeploy);
  return (
    <Banner tone="info" title={formed ? c.notEnded : c.notBuilt}>
      <p>{formed ? c.notEndedText : c.notBuiltText}</p>
      <span className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="primary"
          icon={<Pencil className="h-4 w-4" aria-hidden />}
          onClick={onEditTarget}
        >
          {c.editDesign}
        </Button>
        {/* While one from the app is open, its key is still on the servers. */}
        {state ? (
          <Button
            onClick={() =>
              goToElement(toHash({ view: 'output', tab: 'node' }), ['[data-section="deploy-end"]'])
            }
          >
            {c.toEnd}
          </Button>
        ) : (
          (state === null || !canDeploy) && (
            <Button onClick={() => window.confirm(c.inUseConfirm) && sayInUse(plan, locale)}>
              {c.inUseAlready}
            </Button>
          )
        )}
      </span>
    </Banner>
  );
}

/** What fails does not wait for the open change: that one waits. `initial`: what a link names. */
export function FailedMeanwhile({
  change,
  initial,
}: {
  change: Change;
  initial?: Repair | undefined;
}) {
  const c = useT().projects.change.paused;
  const waits = canWait(change) ? undefined : change.paused!.change.name;
  return (
    <Repairs
      initial={initial}
      locked={waits === undefined ? undefined : c.one(waits)}
      folded={!initial}
      note={c.while(change.name)}
    />
  );
}

/** While one is open: what else there is, why it has to wait, and what was finished before. */
export function MeanwhileChanges({ name }: { name: string }) {
  return (
    <>
      <PreparedList />
      <CommonChanges prepares={name} folded />
      <ChangeHistory />
    </>
  );
}

/** VMs that come from elsewhere: no change to the servers, but looked for here. */
function Moving() {
  const m = useT().moves;
  return (
    <a
      href={toHash({ view: 'moves' })}
      className="flex items-start gap-3 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 p-4 text-sm hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-800"
    >
      <ArrowRightLeft
        className="mt-0.5 h-5 w-5 shrink-0 text-accent-700 dark:text-accent-400"
        aria-hidden
      />
      <span>
        <span className="block font-semibold">{m.card.title}</span>
        <span className="block text-slate-600 dark:text-slate-400">{m.card.text}</span>
      </span>
    </a>
  );
}

/** One change to start, with what it does and why it may not be possible. */
function Card({
  id,
  icon: Icon,
  title,
  text,
  action,
  onStart,
  ready = true,
  blocker = null,
  before,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  text: string;
  action: string;
  onStart: () => void;
  /** Everything it needs is chosen. */
  ready?: boolean;
  blocker?: ChangeBlocker | null;
  /** What to look at first, under the row. */
  before?: ReactNode;
  /** What to choose before it starts. */
  children?: ReactNode;
}) {
  const c = useT().projects.change;
  const heading = useId();
  return (
    <li
      data-change-card={id}
      aria-labelledby={heading}
      className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <Icon
          aria-hidden
          className="mt-0.5 h-4 w-4 shrink-0 text-accent-700 dark:text-accent-400"
        />
        <div className="min-w-0">
          <h3 id={heading} className="text-sm font-semibold">
            {title}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">{text}</p>
        </div>
      </div>
      {children}
      {blocker ? (
        <details className="group/why text-sm open:basis-full">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-sm py-1.5 font-medium text-amber-800 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-amber-300">
            <Ban aria-hidden className="h-4 w-4 shrink-0" />
            {c.notPossible}
            <ChevronRight
              aria-hidden
              className="h-3.5 w-3.5 transition-transform group-open/why:rotate-90"
            />
          </summary>
          <Blocker blocker={blocker} />
        </details>
      ) : (
        ready && (
          <Button aria-describedby={heading} onClick={onStart}>
            {action}
          </Button>
        )
      )}
      {before && <div className="basis-full">{before}</div>}
    </li>
  );
}

const Cards = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y divide-slate-200 rounded-sm border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
    {children}
  </ul>
);

function ServerSelect({
  value,
  onChange,
  only,
}: {
  /** null = none is chosen yet. */
  value: number | null;
  onChange: (node: number) => void;
  /** The servers to choose from; missing = all. */
  only?: number[];
}) {
  const config = useProject((s) => s.change?.before ?? s.config);
  const servers = useProject((s) => s.servers);
  const c = useT().projects.change;
  const nodes = allNodes(config).filter((n) => !only || only.includes(n.index));
  const real = changeNames(servers);
  return (
    <label className="text-sm font-medium">
      <span className="sr-only">{c.serverLabel}</span>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-fit max-w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal dark:border-slate-700 dark:bg-slate-950"
      >
        {value === null && (
          <option value="" disabled>
            {c.noServer}
          </option>
        )}
        {nodes.map((n) => {
          // Every server tells of the guests of the whole cluster.
          const guests = real.guestsOf(n.hostname);
          return (
            <option key={n.index} value={n.index}>
              {guests ? c.serverWithGuests(n.hostname, guests.length) : n.hostname}
            </option>
          );
        })}
      </select>
    </label>
  );
}

interface SectionProps {
  locked: string | undefined;
  folded: boolean;
}

function Repairs({
  initial,
  locked,
  folded,
  note,
}: SectionProps & {
  initial?: Repair | undefined;
  /** What happens to the change that is open. */
  note?: string;
}) {
  const config = useProject((s) => s.change?.before ?? s.config);
  const c = useT().projects.change;
  const { rebuild } = useT().projects;
  return (
    <FormSection
      id="change-failed"
      title={c.failedTitle}
      question={c.failedText}
      locked={locked}
      startsFolded={folded}
    >
      {note && !locked && <p className="text-sm font-medium">{note}</p>}
      <Cards>
        {repairKinds(config).map((kind) => (
          <RepairCard
            key={kind}
            kind={kind}
            initial={initial?.kind === kind ? initial.node : undefined}
          />
        ))}
        <PoolRepairCard
          onStart={begin}
          {...(initial?.kind === 'pool-disk' ? { node: initial.node, named: initial.pool } : {})}
        />
      </Cards>
      <p className="text-sm">
        {rebuild.all}{' '}
        <a
          href={toHash({ view: 'rebuild' })}
          className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {rebuild.title}
        </a>
      </p>
    </FormSection>
  );
}

function RepairCard({ kind, initial }: { kind: Repair['kind']; initial?: number | undefined }) {
  // While a change is open, what failed is part of the cluster as it runs, not of the target.
  const config = useProject((s) => s.change?.before ?? s.config);
  const change = useProject((s) => s.change);
  const start = useProject((s) => s.startRepair);
  const c = useT().projects.change;
  const nodes = allNodes(config);
  // Never a server by itself: the plan begins with taking it out for good.
  const [chosen, setNode] = useState<number | null>(initial ?? (nodes.length > 1 ? null : 1));
  const node = chosen === null ? null : Math.min(chosen, nodes.length);
  const host = node === null ? '' : nodes[node - 1]!.hostname;
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const locale = useLocale();
  /** To be at hand before it begins, not to be read in its first step. */
  const needs = useMemo(
    () => (kind === 'server' && node !== null ? repairNeeds({ config, servers, guests, change }, node, locale) : []), // prettier-ignore
    [kind, node, config, servers, guests, change, locale],
  );
  /** The very same part is being replaced already, now or once the open repair is done. */
  const going = (change ? [change, ...waitingChanges(change).map((w) => w.change)] : []).find((x) => x.repair?.node === node && (x.repair.kind === kind || x.repair.kind === 'server')); // prettier-ignore
  return (
    <Card
      id={kind}
      icon={REPAIR_ICON[kind]}
      title={c.kinds[kind]}
      text={c.repairText[kind]}
      action={c.repairName(kind, host)}
      ready={node !== null && !going}
      blocker={changeBlockers(config, config, { kind, node: node ?? 1 })[0] ?? null}
      before={
        kind === 'server' &&
        node !== null && (
          <div className="rounded-md bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800/60">
            <p className="font-medium">{c.dead.title}</p>
            <ol className="mt-1 list-decimal pl-5">
              {c.dead.steps.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
            <p className="mt-1">{c.dead.back}</p>
            {needs.length > 0 && (
              <>
                <p className="mt-2 font-medium">{c.dead.needs}</p>
                <ul className="list-disc pl-5">
                  {needs.map((x) => (
                    <li key={x.item}>{`${x.count} × ${x.item}`}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )
      }
      onStart={() =>
        node !== null &&
        mayGoFirst(change, c.paused) &&
        begin(() => start(c.repairName(kind, host), { kind, node }))
      }
    >
      {nodes.length > 1 && <ServerSelect value={node} onChange={setNode} />}
      {going && <p className="text-sm font-medium">{c.repairGoing(going.name)}</p>}
    </Card>
  );
}

/** The page of the open change starts at its top. */
function begin(start: () => void) {
  start();
  window.scrollTo({ top: 0 });
}

function CommonChanges({
  locked,
  folded,
  prepares,
  removing,
}: Partial<SectionProps> & {
  removing?: number | undefined;
  folded?: boolean;
  /** The change that runs: these are only prepared then. */
  prepares?: string;
}) {
  const config = useProject((s) => s.config);
  const begins = useProject((s) => s.startChange);
  const prepare = useProject((s) => s.prepareChange);
  const { me } = useProjectSync();
  const start = (name: string, more?: Parameters<typeof begins>[1]) =>
    prepares ? void prepare(name, me) : begins(name, more);
  const remove = useProject((s) => s.startRemoval);
  const updateCluster = useProject((s) => s.updateCluster);
  const updateMeta = useProject((s) => s.updateMeta);
  const c = useT().projects.change;
  const { nics, maintenance } = useT().guided;
  /** The one that is replaced while it still runs. */
  const [old, setOld] = useState<number | null>(null);
  /** Storages only that one has: the new server needs disks for them as well. */
  const only = old === null ? [] : onlyThere(config, old);
  const all = useT().common;
  const tb = (x: number) => all.num(formatTb(x));
  /** The server that goes into maintenance. */
  const [away, setAway] = useState<number | null>(null);
  const servers = useProject((s) => s.servers);
  const off = useMemo(() => offNow(servers), [servers]);
  /** Said before anybody buys a server: whether what lies on them would fit elsewhere. */
  const lies = useMemo(() => (old === null ? null : spaceForThem(config, servers, old)), [config, servers, old]); // prettier-ignore
  const naming = useProject((s) => s.nicRound !== undefined);
  const cards = useMemo(
    () => Object.keys(renamesOf(cardRows(config, servers))).length,
    [config, servers],
  );
  const n = config.cluster.nodeCount;
  const can = removable(config);
  const [chosen, setLeaving] = useState<number | null>(removing ?? null);
  const leaving = chosen !== null && can.includes(chosen) ? chosen : can.at(-1)!;
  const grown = {
    ...config,
    cluster: { ...config.cluster, deployment: 'cluster' as const, nodeCount: n + 1 },
  };
  const hostOf = (q: QuickChange) =>
    q === 'add-server'
      ? nodeInfo(withFreeServers(grown, n), n + 1).hostname
      : q === 'swap-server'
        ? old === null
          ? ''
          : nodeInfo(config, old).hostname
        : q === 'remove-server'
          ? nodeInfo(config, leaving).hostname
          : '';
  const run = (q: QuickChange) =>
    begin(() => {
      const name = c.quickName[q](hostOf(q));
      if (q === 'remove-server') return remove(name, leaving);
      if (q === 'swap-server') {
        if (old === null) return;
        start(name, { then: { remove: old } });
        return updateCluster({ nodeCount: n + 1 });
      }
      // Its name goes along with what is edited further (round 31).
      start(name, q === 'add-server' ? { named: 'edits' } : {});
      // The edit is made; the plan shows at once.
      if (q === 'add-server') return updateCluster({ nodeCount: n + 1 });
      if (q === 'upgrade') return updateMeta({ pveVersion: 9 });
      if (q === 'qdevice') updateCluster({ qdevice: 'available' });
      const at = QUICK_CHANGE_FIELD[q];
      const field = at.field;
      const { step } = at;
      // Servers that differ have their hardware in a list of its own.
      goToField(step, field, ['cluster.compute.nodes', 'storage.extra']);
    });
  return (
    <FormSection
      id="change-quick"
      title={prepares ? c.prepared.quickTitle : c.quickTitle}
      question={prepares ? c.prepared.quickText(prepares) : c.quickHint}
      locked={locked}
      startsFolded={folded}
    >
      <Cards>
        {quickChanges(config)
          // These two put the servers in another order, which only works on the cluster as it is.
          .filter((q) => !prepares || (q !== 'remove-server' && q !== 'swap-server'))
          .map((q) => (
            <Card
              key={q}
              id={q}
              icon={QUICK_ICON[q]}
              title={c.quick[q]}
              text={c.quickText[q]}
              action={c.quickName[q](hostOf(q))}
              ready={
                q !== 'swap-server' || (old !== null && !off.has(nodeInfo(config, old).hostname))
              }
              blocker={q === 'remove-server' ? removalBlocker(config, leaving) : null}
              before={
                q === 'swap-server' &&
                old !== null &&
                (off.has(nodeInfo(config, old).hostname) ? (
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                    {c.swapOff(nodeInfo(config, old).hostname, c.kinds.server)}
                  </p>
                ) : (
                  only.length > 0 && (
                    <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                      {c.swapOnly(nodeInfo(config, old).hostname, only.join(', '))}
                      {lies &&
                        ` ${c.swapSpace(tb(lies.dataTb), lies.most?.id ?? '', tb(lies.most?.freeTb ?? 0), (lies.most?.freeTb ?? 0) > lies.dataTb)}`}
                    </p>
                  )
                ))
              }
              onStart={() => run(q)}
            >
              {q === 'swap-server' && <ServerSelect value={old} onChange={setOld} />}
              {q === 'remove-server' && can.length > 1 && (
                <ServerSelect value={leaving} only={can} onChange={setLeaving} />
              )}
            </Card>
          ))}
        {!prepares && n > 1 && config.cluster.deployment === 'cluster' && (
          <Card
            id="maintenance"
            icon={Wrench}
            title={maintenance.card}
            text={maintenance.cardText}
            action={maintenance.short}
            ready={away !== null}
            onStart={() => away !== null && openPage({ view: 'maintenance', node: away })}
          >
            <ServerSelect value={away} onChange={setAway} />
          </Card>
        )}
        {!prepares && (naming || cards > 0) && (
          <Card
            id="nic-names"
            icon={Network}
            title={nics.title}
            text={nics.short}
            action={naming ? nics.goOn : nics.open}
            onStart={() => openPage({ view: 'nic-names' })}
          />
        )}
      </Cards>
    </FormSection>
  );
}

function OwnChange({ locked, folded }: SectionProps) {
  const start = useProject((s) => s.startChange);
  const [name, setName, saved] = useDraft('change');
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const c = t.projects.change;
  const id = useId();
  return (
    <FormSection
      id="change-own"
      title={c.ownTitle}
      question={c.ownText}
      locked={locked}
      startsFolded={folded}
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const r = parseName.safeParse(name);
          if (r.success) {
            begin(() => start(r.data));
            saved();
          } else setError(t.common.validationError(r.error.issues[0]?.message ?? ''));
        }}
      >
        <label htmlFor={id} className="text-sm font-medium">
          {c.nameLabel}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={id}
            value={name}
            maxLength={80}
            placeholder={c.namePlaceholder}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-hint`}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            className="min-w-64 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <Button type="submit">{c.start}</Button>
        </div>
        <p id={`${id}-hint`} className="text-xs text-slate-600 dark:text-slate-400">
          {error ?? c.nameHint}
        </p>
      </form>
    </FormSection>
  );
}
