// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useTasksOf } from '../operation/useOperation.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { HandDrift } from './HandDrift.tsx';
import { useShown } from '../../store/asItRuns.ts';
import { derive } from '../../model/derive.ts';
import { DesignUnfinished, LookAheadBar } from './DesignFirst.tsx';
import { OrderView } from './OrderView.tsx';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { disksToRead } from '../../engine/clusterScript.ts';
import {
  isDone,
  isTest,
  planProgress,
  shownProgress,
  stepsProgress,
  type DoneStep,
} from '../../engine/deploymentPlan.ts';
import { roleIp } from '../../engine/networkRenderer.ts';
import {
  chosenPath,
  deployGuide,
  installPath,
  leftCluster,
  readsOfBefore,
  fromIso,
} from '../../lib/deployGuide.ts';
import { goToGuide } from '../../lib/scroll.ts';
import { qdeviceGuide } from '../../engine/qdeviceGuide.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { OUTPUT_TABS, type OutputTab, openPage } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import { setDeployMode, useDeployMode } from '../../lib/deployMode.ts';
import { DeployView } from '../service/DeployView.tsx';
import { useInstallState } from '../service/useInstallState.ts';
import { DeployServers } from './DeployServers.tsx';
import { useDeployment } from '../service/useDeployment.ts';
import { FILED } from '../../lib/handover.ts';
import { useDeployReads } from '../service/useDeployReads.ts';
import { deployableBackup } from '../../engine/pbsScript.ts';
import { goToPart } from '../../lib/places.ts';
import { goToField } from '../../lib/focusField.ts';
import { goToSection } from '../../lib/sections.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { PlanGuide } from './PlanGuide.tsx';
import type { GoToPlan } from './usePlanTask.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';
import { usePlanTicks } from './usePlanTicks.ts';
import { Segmented } from '../ui/Segmented.tsx';
import { useProject } from '../../store/projectStore.ts';
import { InventoryButton } from '../wizard/InventoryDialog.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Button } from '../ui/Button.tsx';
import { FoldAll } from '../ui/FoldAll.tsx';
import { CheckPanel } from './CheckPanel.tsx';
import { OpenSteps } from './OpenSteps.tsx';
import { PassOnCard } from './PassOnCard.tsx';
import { ReadAgain } from './ReadAgain.tsx';
import { isHandedOver } from '../../lib/inUse.ts';
import { PlanEnded, StartOver } from './PlanEnded.tsx';
import { StepsLocked } from './stepsLocked.ts';
import { Drift } from '../wizard/DeploymentDrift.tsx';
import { HandoverCard } from './HandoverCard.tsx';
import { dueNow } from '../../lib/routines.ts';
import { serverState } from '../../lib/serverState.ts';
import { InstallCard } from './InstallCard.tsx';
import {
  AppSteps,
  CheckedSteps,
  HandSteps,
  PlanSteps,
  QDeviceSuggestion,
  ScriptCard,
} from './PlanSteps.tsx';
import { PrepareGroups } from './PrepareGroups.tsx';
import { ServerProgress } from './ServerProgress.tsx';
import { TestRuns } from './TestRuns.tsx';
import { notReady, toBeReady } from '../../lib/handProgress.ts';
import { openSteps } from '../../lib/handover.ts';
import { GuestsBack } from './GuestsBack.tsx';
import { RebuildNote } from '../operation/RebuildNote.tsx';
import { stageText } from './planStages.ts';
import { Summary } from './Summary.tsx';

/** These come before the script of their server, not with the other steps by hand. */
const PBS_INSTALL = 'backup.pbs-install';
const INSTALL = 'install.nodes';

/** How the servers are set up: one choice for the whole plan. */
const MODE_FIELD = 'deploy.mode';

/** Stages that set up new servers, so not for a cluster that was imported. */
const RUNNING_TABS: OutputTab[] = ['overview', 'prepare', 'node', 'cluster'];

/** Stages where something is done to servers, and the page with the files for it. */
const WORK_TABS: OutputTab[] = ['prepare', 'node', 'cluster', 'export'];

interface OutputViewProps {
  tab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
  onPlanChange: () => void;
}

/** Goes to the first of these sections that is on the page, once it is there. */
function openSection(ids: string[]) {
  const until = Date.now() + 5000;
  const look = () => {
    const id = ids.find((x) => document.querySelector(`[data-section="${CSS.escape(x)}"]`));
    if (id) goToSection(id);
    else if (Date.now() < until) window.setTimeout(look, 100);
  };
  window.setTimeout(look, 0);
}

/** Moves the focus to the choice on the Overview, once it is there. */
function focusMode() {
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-field="${MODE_FIELD}"] input:checked`);
    el?.focus({ preventScroll: true });
    el?.closest('fieldset')?.scrollIntoView({ block: 'center' });
  }, 0);
}

/** Deployment plan: one ordered path from overview to verification (PLAN.md v1.2 item 8). */
export function OutputView(props: OutputViewProps) {
  // Each project has its own deployment: another project starts afresh.
  const { activeId } = useLibraryIndex();
  return <Plan key={activeId} {...props} />;
}

function Plan({ tab, onTabChange, onPlanChange }: OutputViewProps) {
  const { config } = useShown();
  const servers = useProject((s) => s.servers);
  const state = useProject((s) => s.checklistState);
  const reset = useProject((s) => s.resetChecklist);
  const plan = useDeploymentPlan();
  const network = useNetworkPlan();
  // Starts at the first server with something left; after that it is chosen.
  const [selected, setSelected] = useState(() => (notReady(plan, state)[0] ?? 0) + 1);
  const t = useT();
  const isCluster = plan.nodes.length > 1;
  const total = planProgress(plan, state);
  const shown = shownProgress(plan, state);
  /** A running cluster was not built from this plan: it is only opened to build another one. */
  const [second, setSecond] = useState(false);
  const closed = config.meta.running === true && !second && RUNNING_TABS.includes(tab);
  /** Its deployment has ended with everything done: these pages are a record then. */
  const ended = useProject((s) => s.deployed?.complete === true);
  const settled = ended && !config.meta.running;
  const over = useProject(isHandedOver);
  const nodeIndex = Math.min(selected, plan.nodes.length);
  const guide = useMemo(() => qdeviceGuide(config, network), [config, network]);
  const suggestGuide =
    !network.derived.hasQDevice &&
    (guide.applicability === 'required' || guide.applicability === 'recommended');
  const next = OUTPUT_TABS[OUTPUT_TABS.indexOf(tab) + 1];
  const mode = useDeployMode();
  const m = t.output.view.mode;
  const fromApp = canDeploy && !config.meta.running && mode === 'app';
  const toInstall = !plan.alreadyDone.some((d) => d.id === 'install.iso');
  /** Stages that differ by it; Prepare only for the installation. */
  const modeMatters = tab === 'node' || tab === 'cluster' || (tab === 'prepare' && toInstall);
  const critical = useEvaluation().counts.critical;
  const stage = stageText(t, tab, isCluster, fromApp, derive(config).hasBackup);

  const link = useDeployment(fromApp);
  const deployment = link.state ?? null;
  const problems = useDeployReads(deployment, link.act);
  const install = useInstallState(deployment !== null);
  const machines = install.state?.machines ?? [];
  const answered = chosenPath(config.install, config.meta.mode);
  const installs = { password: install.state?.password ?? false, machines };
  const path = deployment && installPath(answered, deployment, installs);
  // Only the page of the deployment knows its network and ISO; elsewhere they do not matter.
  const deploying =
    deployment &&
    deployGuide({
      deployment,
      path,
      already: serverState(config) === 'installed' && !fromIso(machines),
      ...installs,
      network: true,
      iso: true,
      gone: leftCluster(deployment, Object.values(servers)),
      now: install.checked,
    });

  // Reads of an installation that is being replaced say nothing about the new one.
  const setOutdated = useProject((s) => s.setOutdated);
  const known = install.checked > 0 && deployment && deploying;
  const before = known ? readsOfBefore(deployment, path, deploying.installed, machines) : [];
  const toMark = before.filter((n) => servers[String(n)] && !servers[String(n)]!.outdated).join();
  const toCount =
    known && path === 'have'
      ? Object.keys(servers)
          .filter((n) => servers[n]!.outdated)
          .join()
      : '';
  useEffect(() => {
    const nodes = (list: string) => list.split(',').map(Number);
    if (toMark)
      setOutdated(nodes(toMark), true, [
        ...nodes(toMark).flatMap((n) => (plan.perNode[n - 1] ?? []).map((s) => s.key)),
        ...plan.cluster.filter((s) => s.kind !== 'hand').map((s) => s.key),
        'cluster.create',
        'cluster.join',
      ]);
    if (toCount) setOutdated(nodes(toCount), false);
  }, [toMark, toCount, plan, setOutdated]);

  const { failing, reasons } = usePlanTicks(deployment);
  /** One next step at a time: first the design, as long as nothing is set up. */
  const unfinished = useOpenItems().length > 0;
  const designFirst = unfinished && !deployment && total.done === 0;
  const go: GoToPlan = (to, section, node) => {
    if (node) setSelected(node);
    if (to === 'operate')
      return goToPart(section === 'plan-routines' || section === 'op-once' ? section : 'op-today');
    onTabChange(to);
    // Once every server is done, the end stands with the comparison.
    if (section) openSection(section === 'deploy-end' ? [section, 'deploy-finish'] : [section]);
  };
  /** The deployment runs the backup server's script too. */
  const backupByApp = fromApp && (deployment ? !!deployment.backup : !!deployableBackup(config));
  /** Its scripts are through; a step of theirs still open was left out. */
  const signed = useProject((s) => s.recordSigned !== undefined);
  const ran = deployment ? (deploying?.allDone ?? false) : ended;
  const nodeLeft = openSteps(plan, state, false).filter((o) => o.stage === 'node').length;
  /** Reads the servers right where a step waits for it. */
  const readHere = <ReadAgain link={link} primary onServers={() => onTabChange('node')} />;
  const formed =
    plan.cluster.some((s) => s.kind === 'script') &&
    plan.cluster.every((s) => s.kind !== 'script' || isDone(state, s.key));

  const due = dueNow(useTasksOf(plan.operate));
  const setStep = useProject((s) => s.setChecklistStep);
  /** By hand: servers to finish before the cluster script; not once that has begun. */
  const waiting =
    fromApp ||
    config.meta.running ||
    plan.cluster.some((s) => s.script === plan.clusterScript.filename && isDone(state, s.key))
      ? []
      : notReady(plan, state);
  const hostsOf = (list: number[]) => list.map((i) => plan.nodes[i]!.hostname).join(', ');

  const unread = disksToRead(config, servers);
  const installStep = (plan.perNode[nodeIndex - 1] ?? []).filter((s) => s.id === INSTALL);
  const pbsInCluster = config.backup.pbsPlacement === 'vm';
  const backupServer = plan.pbsScript && (
    <>
      <PlanSteps steps={plan.cluster.filter((s) => s.id === PBS_INSTALL)} />
      {!backupByApp && (
        <ScriptCard
          kind="pbs"
          script={plan.pbsScript}
          host="<PBS-IP>"
          address={config.backup.pbsAddress}
          steps={plan.cluster}
        />
      )}
    </>
  );

  return (
    <StepsLocked value={settled && ['prepare', 'node', 'cluster'].includes(tab)}>
      <div className="flex flex-col gap-5">
        <header>
          <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
            {config.meta.running && tab === 'order' ? '' : `${t.output.view.eyebrow} · `}
            {config.meta.name}
            {!config.meta.running && ` · ${t.output.view.totalProgress(shown.done, shown.total)}`}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{stage.title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {settled && tab === 'overview'
              ? t.output.view.ended.intro
              : tab === 'order' && critical > 0
                ? t.output.view.orderNot
                : stage.intro}
          </p>
        </header>

        {tab === 'overview' && total.done === 0 && <RebuildNote />}

        {config.meta.running && RUNNING_TABS.includes(tab) && (
          <Banner tone="warning" title={t.output.view.runningTitle(config.cluster.clusterName)}>
            <p>{t.output.view.runningText}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="primary" onClick={onPlanChange}>
                {t.output.view.runningChange}
              </Button>
              {closed && (
                <Button onClick={() => setSecond(true)}>{t.output.view.runningSecond}</Button>
              )}
            </div>
          </Banner>
        )}

        {/* Once something is set up, its own notices say what a change means. */}
        {!config.meta.running &&
          (tab === 'overview' ||
            (WORK_TABS.includes(tab) &&
              // There the start of the deployment names it.
              !(tab === 'node' && fromApp) &&
              !deployment &&
              total.done === 0)) && (
            <DesignUnfinished
              short={tab !== 'overview'}
              late={Boolean(deployment) || total.done > 0 || Boolean(config.meta.running)}
            />
          )}

        {serverState(config) === 'planned' &&
          !config.meta.running &&
          !ended &&
          total.done === 0 &&
          ['prepare', 'node', 'cluster', 'verify'].includes(tab) && (
            <Banner tone="warning" title={t.output.view.notBought.title}>
              <p>{t.output.view.notBought.text}</p>
              <Button className="mt-2" onClick={() => goToField('servers', 'meta.mode')}>
                {t.home.next.ordered.go}
              </Button>
            </Banner>
          )}

        {settled && ['prepare', 'cluster'].includes(tab) && (
          <Banner tone="info" title={t.output.view.ended.record}>
            <p>{t.output.view.ended.recordText}</p>
          </Banner>
        )}

        {canDeploy && !config.meta.running && !settled && modeMatters && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>{m.set[mode]}</span>
            <button
              type="button"
              onClick={() => {
                onTabChange('overview');
                focusMode();
              }}
              className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {m.change}
            </button>
          </p>
        )}

        {tab !== 'export' && tab !== 'order' && (!fromApp || link.state === null) && <HandDrift />}

        {tab !== 'export' && !closed && <FoldAll />}

        {tab === 'overview' && !closed && (
          <>
            {settled && (
              <PlanEnded over={over}>
                {!over && <PlanGuide fromApp={fromApp} guide={null} failing={failing} onGo={go} />}
              </PlanEnded>
            )}
            {canDeploy && !config.meta.running && !settled && (
              <Segmented
                label={m.label}
                field={MODE_FIELD}
                variant="cards"
                value={mode}
                options={[
                  { value: 'hand', label: m.hand, description: m.handText },
                  { value: 'app', label: m.app, description: m.appText },
                ]}
                onChange={setDeployMode}
              />
            )}
            {!config.meta.running && !settled && link.state !== undefined && !designFirst && (
              <PlanGuide fromApp={fromApp} guide={deploying} failing={failing} onGo={go} />
            )}
            {config.meta.running && due.length > 0 && (
              <Banner tone="warning" title={t.output.view.guide.due(due.length)}>
                <p>{due.map((r) => r.step.title).join(' · ')}</p>
                <Button className="mt-2" onClick={() => go('operate', 'plan-routines')}>
                  {t.output.view.routines.open}
                </Button>
              </Banner>
            )}
            <Summary
              progress={shown}
              open={!config.meta.running && total.done > 0 && <OpenSteps onGo={go} tests="all" />}
              onResetProgress={
                settled
                  ? undefined
                  : () => window.confirm(t.output.checklist.confirmReset) && reset()
              }
            />
            <AlreadyDone steps={plan.alreadyDone} />
            {suggestGuide && !settled && <QDeviceSuggestion />}
            {settled && <StartOver onReset={reset} />}
          </>
        )}
        {tab === 'prepare' && !closed && (
          <>
            <AlreadyDone
              steps={plan.alreadyDone.filter(
                (d) => d.id === 'install.iso' || d.reason === 'disks' || d.reason === 'cpu',
              )}
            />
            <PrepareGroups
              steps={plan.prepare}
              // Asked first: the steps of the installation follow from the answer.
              unanswered={fromApp && chosenPath(config.install, config.meta.mode) === null}
              install={
                toInstall && (
                  <InstallCard
                    level={3}
                    onBuild={
                      fromApp
                        ? () => {
                            onTabChange('node');
                            openSection(['deploy-auto', 'deploy-start']);
                          }
                        : undefined
                    }
                  />
                )
              }
            />
          </>
        )}
        {tab === 'node' && !closed && (
          <>
            {fromApp && (
              <>
                {deployment && <Drift deployment={deployment} act={link.act} />}
                <DeployView link={link} install={install} problems={problems} />
              </>
            )}
            {!fromApp && <ServerProgress plan={plan} selected={nodeIndex} onSelect={setSelected} />}
            <ByHand
              folded={fromApp}
              // Folded it would hide that something in it is left.
              title={
                ran && nodeLeft > 0
                  ? `${m.byHand}: ${t.output.summary.stepsOpen(nodeLeft)}`
                  : m.byHand
              }
              text={m.byHandText}
            >
              {fromApp && plan.nodes.length > 1 && (
                <NodePicker
                  nodes={plan.nodes.map((n, i) => ({
                    index: n.index,
                    hostname: n.hostname,
                    progress: stepsProgress(plan.perNode[i]!, state),
                  }))}
                  selected={nodeIndex}
                  onSelect={setSelected}
                />
              )}
              <AlreadyDone
                steps={plan.alreadyDone
                  .filter((d) => d.id === 'install.nodes' || d.id === 'repos.configure')
                  .filter((d) => d.hosts.includes(plan.nodes[nodeIndex - 1]?.hostname ?? ''))
                  .map((d) => ({ ...d, hosts: [plan.nodes[nodeIndex - 1]!.hostname] }))}
              />
              {installStep.length > 0 && (
                <PlanSteps key={`install-${nodeIndex}`} steps={installStep} />
              )}
              {!fromApp && plan.scripts[nodeIndex - 1] && (
                <ScriptCard
                  key={`script-${nodeIndex}`}
                  kind="server"
                  steps={plan.perNode[nodeIndex - 1] ?? []}
                  script={plan.scripts[nodeIndex - 1]!}
                  host={plan.nodes[nodeIndex - 1]!.hostname}
                  address={roleIp(network, 'management', plan.nodes[nodeIndex - 1]!)}
                />
              )}
              {fromApp && (
                <AppSteps
                  key={`app-${nodeIndex}`}
                  ran={ran}
                  steps={plan.perNode[nodeIndex - 1] ?? []}
                />
              )}
              <HandSteps
                key={nodeIndex}
                steps={(plan.perNode[nodeIndex - 1] ?? []).filter((s) => s.id !== INSTALL)}
              />
              <CheckedSteps
                steps={plan.perNode[nodeIndex - 1] ?? []}
                reasons={reasons}
                ran={ran || (!fromApp && !waiting.includes(nodeIndex - 1))}
              >
                {readHere}
              </CheckedSteps>
            </ByHand>
          </>
        )}
        {tab === 'cluster' && !closed && (
          <>
            {/* From the app, the list of the servers shows it. */}
            {!deployment && (
              <AlreadyDone steps={plan.alreadyDone.filter((d) => d.reason === 'cluster')} />
            )}
            {/* A backup server inside the cluster needs the cluster first. */}
            {fromApp && (
              <Banner
                tone={formed ? 'success' : ran ? 'warning' : 'info'}
                title={formed ? m.formed : ran ? m.leftOut : m.cluster}
              >
                <p>
                  {formed
                    ? plan.cluster.some((s) => s.kind === 'hand' && !isDone(state, s.key))
                      ? m.formedText
                      : m.formedAll
                    : ran
                      ? m.leftOutText
                      : `${m.clusterText}${plan.cluster.some((s) => s.kind === 'hand') ? ` ${m.clusterHand}` : ''}`}
                </p>
                {!formed && (
                  <Button className="mt-2" onClick={() => onTabChange('node')}>
                    {m.toServers}
                  </Button>
                )}
              </Banner>
            )}
            {deployment && deploying && (
              <DeployServers
                deployment={deployment}
                guide={deploying}
                path={path}
                machines={machines}
              />
            )}
            {!pbsInCluster && backupServer}
            {!fromApp && !settled && unread && (
              // Stays once all are read: the dialog is in here, and a server can be read again.
              <Banner
                tone={unread.length > 0 ? 'warning' : 'success'}
                title={unread.length > 0 ? t.output.view.disks.title : t.output.view.disks.known}
              >
                <div className="flex flex-col items-start gap-2">
                  <p>
                    {unread.length > 0
                      ? t.output.view.disks.text(unread.join(', '))
                      : t.output.view.disks.again}
                  </p>
                  <InventoryButton />
                </div>
              </Banner>
            )}
            {waiting.length > 0 && (
              <Banner tone="info" title={m.waitingTitle(hostsOf(waiting))}>
                <p>{m.waitingText}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button onClick={() => go('node', undefined, waiting[0]! + 1)}>
                    {m.toServer(plan.nodes[waiting[0]!]!.hostname)}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      waiting.forEach((i) =>
                        toBeReady(plan.perNode[i]!).forEach((s) => setStep(s.key, true)),
                      )
                    }
                  >
                    {m.areReady}
                  </Button>
                </div>
              </Banner>
            )}
            {!fromApp && (
              <ScriptCard
                kind={isCluster ? 'cluster' : 'single'}
                script={plan.clusterScript}
                host={plan.nodes[0]!.hostname}
                address={roleIp(network, 'management', plan.nodes[0]!)}
                steps={plan.cluster}
                locked={waiting.length > 0 ? m.waiting(hostsOf(waiting)) : undefined}
              />
            )}
            {pbsInCluster && backupServer}
            {fromApp && (
              <AppSteps
                // Those of the backup server's script are with that script when it is run by hand.
                steps={plan.cluster.filter(
                  (s) => backupByApp || s.script !== plan.pbsScript?.filename,
                )}
                ran={ran}
                // Once it has ended there is nothing there that runs a script (round 30).
                {...(link.state !== null && {
                  onServers: () => {
                    // To the server that runs the script, not to the top of the page.
                    go('node', 'deploy-servers');
                    goToGuide(`host ${plan.nodes[0]!.hostname}`, 5000);
                  },
                })}
              />
            )}
            <HandSteps steps={plan.cluster.filter((s) => s.id !== PBS_INSTALL)} />
            <CheckedSteps steps={plan.cluster} reasons={reasons} ran={ran || formed}>
              {readHere}
            </CheckedSteps>
            <GuestsBack byHand={!fromApp} onServers={() => onTabChange('node')} />
          </>
        )}
        {tab === 'verify' && (
          <>
            {config.meta.running ? (
              <FormSection id="plan-check" title={t.output.check.title}>
                <div>
                  <Button onClick={() => openPage({ view: 'check' })}>
                    {t.output.check.toPage}
                  </Button>
                </div>
              </FormSection>
            ) : (
              <CheckPanel link={link} onServers={() => onTabChange('node')} />
            )}
            <GuestsBack byHand={!fromApp} onServers={() => onTabChange('node')} />
            <TestRuns steps={plan.verify.filter(isTest)} />
            <PlanSteps
              steps={plan.verify.filter((s) => !isTest(s) && s.id !== FILED)}
              none={false}
            />
            {/* What is filed is the signed record. */}
            <PlanSteps
              steps={plan.verify.filter((s) => s.id === FILED)}
              now={signed ? FILED : null}
              none={false}
            />
          </>
        )}
        {tab === 'order' && <OrderView />}
        {tab === 'export' && (
          <>
            <PassOnCard />
            <HandoverCard onGo={go} />
          </>
        )}

        {next && !closed && !config.meta.running && (
          <div>
            <Button
              variant={tab === 'overview' ? 'primary' : 'secondary'}
              icon={<ArrowRight className="h-4 w-4" />}
              onClick={() => onTabChange(next)}
            >
              {t.output.view.next(stageText(t, next, isCluster, fromApp).title)}
            </Button>
          </div>
        )}
        <LookAheadBar />
      </div>
    </StepsLocked>
  );
}

interface PickerNode {
  index: number;
  hostname: string;
  progress: { done: number; total: number };
}

/** Which server's steps and files are shown; each shows its own progress. */
function NodePicker({
  nodes,
  selected,
  onSelect,
}: {
  nodes: PickerNode[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const t = useT();
  if (nodes.length > 10)
    return (
      <label className="flex items-center gap-2 text-sm">
        <span className="text-slate-600 dark:text-slate-400">{t.output.view.server}</span>
        <select
          value={selected}
          onChange={(e) => onSelect(Number(e.target.value))}
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          {nodes.map((n) => (
            <option key={n.index} value={n.index}>
              {n.hostname} ({n.progress.done}/{n.progress.total})
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <div
      role="group"
      aria-label={t.output.view.server}
      className="flex flex-wrap items-center gap-2"
    >
      <span className="text-sm text-slate-600 dark:text-slate-400" aria-hidden>
        {t.output.view.server}
      </span>
      {nodes.map((n) => {
        const on = n.index === selected;
        const complete = n.progress.total > 0 && n.progress.done === n.progress.total;
        return (
          <button
            key={n.index}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(n.index)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3.5 font-mono text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent-500 ${
              on
                ? 'border-accent-500 bg-accent-500/10 font-semibold'
                : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            {n.hostname}
            <span
              className={`text-xs font-normal ${complete ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <span aria-hidden>
                {n.progress.done}/{n.progress.total}
              </span>
              <span className="sr-only">
                {t.output.view.progress(n.progress.done, n.progress.total)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Steps left out because the servers show they are done (PLAN.md v1.4 item 3). */
export function AlreadyDone({ steps }: { steps: DoneStep[] }) {
  const t = useT();
  const d = t.output.view.alreadyDone;
  if (steps.length === 0) return null;
  // One line per reason, with the servers it applies to.
  const reasons = [...new Set(steps.map((s) => s.reason))];
  return (
    <section
      aria-label={d.title}
      className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
    >
      <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <h2 className="font-medium">{d.title}</h2>
        <ul className="mt-1 list-disc pl-4">
          {reasons.map((r) => {
            const hosts = [...new Set(steps.filter((s) => s.reason === r).flatMap((s) => s.hosts))];
            return <li key={r}>{d[r](hosts.join(', '))}</li>;
          })}
        </ul>
      </div>
    </section>
  );
}

/** The steps of each server: the way itself by hand, and only to look up when the app does them. */
function ByHand({
  folded,
  title,
  text,
  children,
}: {
  folded: boolean;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return folded ? (
    <Fold title={title} text={text}>
      <div className="flex flex-col gap-5">{children}</div>
    </Fold>
  ) : (
    children
  );
}
