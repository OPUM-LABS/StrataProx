// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { addressesSaid } from '../../engine/haveAnswers.ts';
import { BeforeYouBegin } from './BeforeYouBegin.tsx';
import { Finished } from './Finished.tsx';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useExpert } from '../../lib/expert.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { goToField } from '../../lib/focusField.ts';
import { canRestore } from '../../engine/restoreScript.ts';
import { ArrowUp, Play, Plug, Square, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { PBS_SECRET_TAG } from '../../engine/clusterScript.ts';
import { DEPLOY_FILENAME, deployableWitness, deployScript } from '../../engine/deployScript.ts';
import { canClearDisks } from '../../engine/diskScript.ts';
import { DiskQuestion } from './DiskQuestion.tsx';
import { deployableBackup } from '../../engine/pbsScript.ts';
import { allNodes, roleIp } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import {
  answerQuestion,
  closeDeployment,
  connectDeployServer,
  endDeployment,
  keepReading,
  installDeployBlock,
  openDeployment,
  prepareWitness,
  releaseMachine,
  runOutput,
  runStep,
  scanDeployServer,
  ServiceFailure,
  startDeployment,
  deployments,
  stopStep,
  witnessBlock,
  witnessReady,
  backupLater,
} from '../../lib/serviceApi.ts';
import {
  backupProgress,
  deployProgress,
  guestsRestored,
  isMember,
  letsIn,
  oldDisks,
  type InstallMachine,
  mayApply,
  QDEVICE_SERVER,
  toRead,
  type DeployQuestion,
  type Deployment,
  type DeployRun,
  type DeployServer,
  type DeployStep,
  type ServerProgress,
} from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { serviceProjects, useProjectSync } from '../../store/serviceProjects.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { CheckResult } from '../output/CheckResult.tsx';
import { checkSummary } from '../output/checkSummary.ts';
import { ReadAgain } from '../output/ReadAgain.tsx';
import { useVerifyReport } from '../output/useVerifyReport.ts';
import { useNow } from '../operation/useOperation.ts';
import {
  deployGuide,
  leftCluster,
  guideSteps,
  INSTALL_PARTS,
  canConnect,
  chosenPath,
  FIRST_START,
  firstStart,
  fromIso,
  isoAgain,
  toInstall,
  type InstallState,
  installChoice,
  installPath,
  serverWay,
  type GuideState,
} from '../../lib/deployGuide.ts';
import { keepChoices, readChoices, readingOf, type GuideChoices } from '../../lib/guideChoices.ts';
import { serverState } from '../../lib/serverState.ts';
import { AutoInstallSection } from './AutoInstallSection.tsx';
import { Countdown } from './Countdown.tsx';
import { openPage } from '../../lib/hashNav.ts';
import { useInto } from './useInto.ts';
import { startReads, useReading } from './useReading.ts';
import { MachineFacts, MachineOf, NewMachines, ReleaseButton } from './Machines.tsx';
import { AlreadyInstalled, InstallLeftovers } from './AlreadyInstalled.tsx';
import { DeployGuide } from './DeployGuide.tsx';
import { Track } from '../ui/GuidePart.tsx';
import type { Install } from './useInstallState.ts';
import { asRunByApp } from '../../lib/scriptOutput.ts';
import { SameWay } from './SameWay.tsx';
import { answersItself, canFollow } from '../../lib/sameWay.ts';
import { sameQuestion, type SameQuestion } from '../../lib/sameWay.ts';
import { ScriptSummary } from './ScriptSummary.tsx';
import { goToGuide } from '../../lib/scroll.ts';
import { goToSection } from '../../lib/sections.ts';
import type { DeploymentLink } from './useDeployment.ts';
import { OpenDesignList } from '../output/DesignFirst.tsx';
import { useOpenItems } from '../wizard/useOpenItems.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { endSetup } from '../../store/endSetup.ts';
import { FormSection } from '../ui/FormSection.tsx';

const POLL_MS = 1000;
const muted = 'text-sm text-slate-600 dark:text-slate-400';
const bad = 'text-sm break-words text-red-700 dark:text-red-400';

type Act = DeploymentLink['act'];

const projectNow = () => serializeProject(pickProjectData(projectStore.getState()));
const NO_MACHINES: InstallMachine[] = [];
const NO_HOSTS: string[] = [];
const NO_ANSWERS = {};
/** Sends what changed here first, so the service makes the scripts from the newest copy. */
const sent = async () => {
  await serviceProjects()?.pass();
};
/** The project as it is now, once what was read is in it. */
const projectSent = async () => {
  await sent();
  return projectNow();
};

/**
 * Sets up new servers over SSH (PLAN.md v2.0 item 5), in the deployment plan when it is set
 * to “from the app”: connecting, dry runs, then the scripts.
 */
export function DeployView({
  link,
  install,
  problems,
}: {
  link: DeploymentLink;
  install: Install;
  /** Per server, what went wrong when its last read was put into the plan. */
  problems: Record<number, CheckLine[]>;
}) {
  const { state, act, error } = link;
  const deployed = useProject((s) => s.deployed);
  return (
    <>
      {/* It stays in sight: the button that was pressed can be far down the page. */}
      {error && (
        <div className="sticky top-[calc(var(--header-h,4rem)+var(--guide-room,0px)+0.5rem)] z-20 shadow-lg">
          <Banner tone="error" title={error} onDismiss={link.dismiss} />
        </div>
      )}
      {state === null &&
        (deployed ? (
          <Finished>
            <Start act={act} />
          </Finished>
        ) : (
          <Start act={act} />
        ))}
      {state && (
        <Started state={state} link={link} install={install} act={act} problems={problems} />
      )}
    </>
  );
}

function Secret({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id, described) => (
        <input
          id={id}
          type="password"
          autoComplete="off"
          aria-describedby={described}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} max-w-sm`}
        />
      )}
    </Field>
  );
}

function Start({ act }: { act: Act }) {
  const said = useT().service.failures;
  const t = useT().service.deploy;
  const setDeployed = useProject((s) => s.setDeployed);
  const deployed = useProject((s) => s.deployed);
  /** Only a lost cluster has guests to bring back. */
  const restore = useProject((s) => canRestore(s));
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  const [working, setWorking] = useState(false);
  const unfinished = useOpenItems().length > 0;
  const [sure, setSure] = useState(false);
  const different = repeat !== '' && repeat !== passphrase;
  const backup = deployableBackup(config);
  const witness = deployableWitness(config);
  const { local } = useProjectSync();
  const { activeId, projects } = useLibraryIndex();
  /** Which deployment already plans these servers, when starting was refused for that. */
  const [clash, setClash] = useState<string | null>(null);
  // Names the servers and where that deployment can be ended: the service only says "overlap".
  const clashOf = async (): Promise<string | null> => {
    const mine = new Set(allNodes(config).map((n) => n.hostname));
    if (backup?.named) mine.add(backup.hostname);
    const list = await deployments().catch(() => []);
    for (const d of list) {
      if (d.projectId === activeId) continue;
      const both = d.hosts.filter((h) => mine.has(h));
      if (both.length === 0) continue;
      const orphan = !projects.some((p) => p.id === d.projectId);
      return said.overlapIn(both.join(', '), d.project, orphan);
    }
    return null;
  };
  if (config.meta.running) return <Banner tone="warning" title={t.running} />;
  // A deployment belongs to a project the service keeps: its scripts are made from that copy.
  if (local.includes(activeId)) return <Banner tone="warning" title={t.start.notKept} />;
  const already = serverState(config) === 'installed';
  // Only announced where it can come: not for servers that have Proxmox VE.
  const isoComes = chosenPath(config.install, config.meta.mode) !== 'have';
  return (
    <>
      {already && <AlreadyInstalled />}
      <DeployGuide
        steps={guideSteps({
          cluster: allNodes(config).length > 1,
          restore,
          already,
        }).map((id) => ({ id, state: id === 'start' ? 'now' : 'later' }))}
        action="start"
        target={{ section: 'deploy-start' }}
      />
      <BeforeYouBegin />
      <FormSection
        id="deploy-start"
        title={`1. ${t.start.title}`}
        description={isoComes ? `${t.start.text} ${t.start.iso}` : t.start.text}
      >
        <div>
          <p className="text-sm font-medium">{t.start.servers}</p>
          {!addressesSaid(config) && (
            <p className="mt-1 text-sm font-medium text-amber-800 dark:text-amber-300">
              {t.start.example}
            </p>
          )}
          <ul className="mt-1 font-mono text-sm">
            {allNodes(config).map((n) => (
              <li key={n.index}>
                {n.hostname} · {roleIp(plan, 'management', n) ?? t.start.noAddress}
              </li>
            ))}
            {backup && (
              <li>
                {backup.named ? `${backup.hostname} · ` : ''}
                {backup.address}{' '}
                <span className="font-sans text-slate-600 dark:text-slate-400">
                  ({t.servers.backupServer})
                </span>
              </li>
            )}
            {witness && (
              <li>
                {witness.hostname} · {witness.address}{' '}
                <span className="font-sans text-slate-600 dark:text-slate-400">
                  ({t.witness.label})
                </span>
              </li>
            )}
          </ul>
        </div>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setWorking(true);
            setClash(null);
            void act(async () => {
              await sent();
              try {
                await startDeployment(projectNow(), passphrase);
                // A cluster that is in use stays so while something is added to it (round 32).
                if (!deployed?.complete) setDeployed(undefined);
              } catch (e) {
                const said =
                  e instanceof ServiceFailure && e.code === 'overlap' && (await clashOf());
                if (!said) throw e;
                setClash(said);
              }
            }).finally(() => setWorking(false));
          }}
        >
          {clash && <Banner tone="error" title={clash} onDismiss={() => setClash(null)} />}
          <Secret
            label={t.start.passphrase}
            hint={t.start.passphraseHint}
            value={passphrase}
            onChange={setPassphrase}
          />
          <Secret label={t.start.repeat} value={repeat} onChange={setRepeat} />
          {different && (
            <p role="alert" className={bad}>
              {t.start.different}
            </p>
          )}
          {unfinished && (
            <Banner tone="warning" title={t.start.unfinished}>
              <OpenDesignList />
              <label className="mt-2 flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={sure}
                  onChange={(e) => setSure(e.target.checked)}
                  className="h-4 w-4 accent-accent-500"
                />
                {t.start.anyway}
              </label>
            </Banner>
          )}
          <div>
            <Button
              type="submit"
              variant="primary"
              disabled={
                working || passphrase === '' || repeat !== passphrase || (unfinished && !sure)
              }
            >
              {working ? t.start.working : t.start.button}
            </Button>
          </div>
        </form>
      </FormSection>
    </>
  );
}

function Started({
  state,
  link,
  install,
  act,
  problems,
}: {
  state: Deployment;
  link: DeploymentLink;
  install: Install;
  act: Act;
  problems: Record<number, CheckLine[]>;
}) {
  const expert = useExpert();
  const t = useT().service.deploy;
  const { closed } = useT().service.failures;
  const config = useProject((s) => s.config);
  const pbs = config.backup.solution.startsWith('pbs');
  const { checked } = install;
  const machines = install.state?.machines ?? NO_MACHINES;
  // What only the person knows, kept per deployment.
  const [choices, setChoices] = useState(() =>
    readChoices(state.createdAt, readingOf(state.projectId ?? '')),
  );
  const choose = (part: Partial<GuideChoices>) => {
    const next = { ...choices, ...part };
    setChoices(next);
    keepChoices(state.createdAt, next);
  };
  const [dhcp, setDhcp] = useState(false);
  const [iso, setIso] = useState(false);
  const password = install.state?.password ?? false;
  const installConfig = useProject((s) => s.config.install);
  const updateInstall = useProject((s) => s.updateInstall);
  const answered = chosenPath(installConfig, config.meta.mode);
  const path = installPath(answered, state, { password, machines });
  // Under way before it was asked: the plan takes the way it went.
  useEffect(() => {
    if (checked > 0 && !answered && path) updateInstall(installChoice(path));
  }, [checked, answered, path, updateInstall]);
  const restore = useProject((s) => canRestore(s));
  // Installed from here, they are of course installed by now: the steps still count as they did.
  const already = serverState(config) === 'installed' && !fromIso(machines);
  const facts = useProject((s) => s.servers);
  const gone = leftCluster(state, Object.values(facts));
  // A question left empty is no problem for the script, but its step of the plan is still open.
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  const through = deployProgress(state).every((p) => p.stage === 'done') && toRead(state).length === 0; // prettier-ignore
  const later = through
    ? plan.cluster.filter((s) => s.kind === 'script' && !isDone(ticks, s.key) && !(state.backup?.later && s.phase === 'backup')).map((s) => s.title) // prettier-ignore
    : NO_HOSTS;
  /** Servers that are set up like the first one, without anybody clicking. */
  const [going, setGoing] = useState<readonly number[]>([]);
  const said = choices.answers ?? NO_ANSWERS;
  const guide = deployGuide({
    deployment: {
      ...state,
      runs: state.runs.map((r) => (answersItself(r, going, said) ? { ...r, question: null } : r)),
    },
    path,
    already,
    password,
    machines,
    network: dhcp || choices.ownDhcp,
    iso,
    restore,
    gone,
    later: later.length,
    now: checked,
  });
  // The installer pins the host key by itself: then the server below is ready to connect.
  const news = machines.map((m) => `${m.id} ${m.reported?.at} ${m.firstBootAt}`).join();
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (checked === 0) return;
    if (seen.current !== null && seen.current !== news) void act(async () => undefined);
    seen.current = news;
  }, [news, checked, act]);
  // Installed anew since it was read: what the plan knows of that server is of before.
  const forgetSetup = useProject((s) => s.forgetSetup);
  useEffect(() => {
    for (const m of machines) {
      if (!m.assigned || !m.reported) continue;
      const { server } = m.assigned;
      const since = Date.parse(m.reported.at);
      const known = facts[String(server)]?.collectedAt;
      // The server's own clock may be behind, so a read by StrataProx since then counts as well.
      const readSince = state.runs.some(
        (r) => r.server === server && r.step === 'read' && Date.parse(r.at) >= since,
      );
      if (known && Date.parse(known) < since && !readSince) forgetSetup(server);
    }
  }, [machines, facts, state.runs, forgetSetup]);
  const usable = (index: number) => canConnect(index, path, guide.installed, machines);
  const progress = deployProgress(state).map((p, i) =>
    usable(state.servers[i]!.index) ? p : { ...p, next: false },
  );
  const leftOn = state.servers.flatMap((s, i) => (progress[i]!.leftDisks ? [s.hostname] : []));
  const reading = toRead(state);
  /** Whether a read of the server could expect answers: every network was there before it. */
  const answers = (index: number) => {
    const read = state.runs.find((r) => r.server === index && r.step === 'read')?.n ?? 0;
    const built = state.runs.find((r) => r.step === 'setup' && r.apply)?.n ?? 0;
    return (
      read > built && deployProgress(state).every((p) => !['connect', 'setup'].includes(p.stage))
    );
  };
  const anyNext = progress.some((p) => p.next);
  const block = useMemo(
    () =>
      deployScript({
        publicKey: state.publicKey,
        cluster: state.cluster,
        hosts: state.servers.map((s) => s.hostname),
      }),
    [state.publicKey, state.cluster, state.servers],
  );
  const backup = state.backup ?? null;
  const backupBlock = useMemo(
    () =>
      backup &&
      deployScript({
        kind: 'pbs',
        publicKey: state.publicKey,
        cluster: '',
        hosts: backup.named ? [backup.hostname] : [],
        ...(backup.store && { store: backup.store }),
      }),
    [state.publicKey, backup],
  );
  const backupStage = backup && backupProgress(backup, state.runs);
  const { allDone, action, host } = guide;
  /** What is next can be done together with the others: the offer stands above the servers. */
  const offered =
    going.length === 0 &&
    canFollow(state, progress.map((p) => p.stage), said).some((s) => s.hostname === host); // prettier-ignore
  const last = guide.steps.length;
  const inInstall = guide.steps.find((s) => s.state === 'now')?.id === 'install';
  const target =
    action === 'unlock'
      ? { section: 'deploy-locked' }
      : action === 'finish'
        ? { section: 'deploy-finish' }
        : action === 'path'
          ? { section: 'deploy-auto' }
          : inInstall &&
              action !== 'machines' &&
              (INSTALL_PARTS as readonly string[]).includes(action)
            ? { section: 'deploy-auto', part: action }
            : {
                section: 'deploy-servers',
                part:
                  action === 'machines' || action === 'assign'
                    ? 'machines'
                    : offered
                      ? 'same'
                      : `host ${host}`,
              };
  const missing =
    path === 'iso' ? toInstall(state.servers, guide.installed, machines, checked) : null;
  // From the ISO on, everything about a server is in its card: also its installation.
  const notYet =
    path === null
      ? t.guide.locked.path
      : missing && guide.parts.machines === 'later' && machines.length === 0
        ? t.guide.locked.servers
        : undefined;
  return (
    <>
      {already && <AlreadyInstalled />}
      <DeployGuide steps={guide.steps} action={action} host={host} target={target} />
      {!state.open && <Locked act={act} />}
      {path === 'have' && <InstallLeftovers deployment={state} install={install} />}
      {!already && (
        <AutoInstallSection
          servers={state.servers}
          guide={guide}
          title={`2. ${path === 'iso' ? t.guide.prepare : t.guide.steps.install}`}
          path={path}
          onPath={(p) => updateInstall(installChoice(p))}
          install={install}
          ownDhcp={choices.ownDhcp}
          onOwnDhcp={(ownDhcp) => choose({ ownDhcp })}
          onDhcp={setDhcp}
          onIso={setIso}
        />
      )}
      <FormSection
        id="deploy-servers"
        title={`${missing || already ? 2 : 3}–${last - 1}. ${missing ? t.servers.titleIso : t.servers.title}`}
        description={t.servers.text}
        locked={notYet}
        aside={
          state.open && (
            <Button variant="ghost" disabled={link.busy} onClick={() => void act(closeDeployment)}>
              {t.lock}
            </Button>
          )
        }
      >
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t.order.title}</summary>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
            {(state.cluster ? t.order.cluster : t.order.single).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
          {backup && <p className="mt-2">{t.order.backupStep}</p>}
          {state.witness && <p className="mt-2">{t.order.witnessStep}</p>}
          <p className="mt-2">{t.order.hint}</p>
        </details>
        {pbs && !backup && (
          <p className="text-sm">
            {config.backup.pbsPlacement === 'vm'
              ? t.order.backupVm
              : !config.backup.pbsAddress
                ? t.order.backupNoAddress
                : t.order.backupLater}{' '}
            {config.backup.pbsPlacement !== 'vm' && !config.backup.pbsAddress && (
              <button
                type="button"
                onClick={() => goToField('backup', 'backup.pbsAddress')}
                className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
              >
                {t.order.backupGo}
              </button>
            )}
          </p>
        )}
        {!state.open && (
          <Banner tone="warning" title={closed}>
            <Button className="mt-1" onClick={() => goToSection('deploy-locked')}>
              {t.locked.go}
            </Button>
          </Banner>
        )}
        <SameWay
          state={state}
          stages={progress.map((p) => p.stage)}
          reading={reading}
          answers={said}
          going={going}
          onGoing={setGoing}
          text={projectSent}
          act={act}
        />
        {missing && (
          <NewMachines
            deployment={state}
            machines={machines}
            missing={missing}
            now={checked}
            act={install.act}
          />
        )}
        {state.servers.map((s, i) => (
          <ServerCard
            key={s.index}
            server={s}
            firstHost={state.servers[0]!.hostname}
            first={i === 0}
            leftOn={i === 0 ? leftOn : undefined}
            later={i === 0 ? later : undefined}
            onSaid={(q, yes) => choose({ answers: { ...choices.answers, [q]: yes } })}
            restore={restore}
            canClear={
              canClearDisks(config) &&
              machines.some((m) => m.assigned?.server === s.index && m.reported !== null)
            }
            cluster={state.cluster}
            progress={progress[i]!}
            installed={usable(s.index)}
            missing={missing?.get(s.index)}
            asked={machines.some((m) => !m.assigned)}
            machine={machines.find((m) => m.assigned?.server === s.index)}
            now={checked}
            onMachine={install.act}
            elsewhere={state.runs[0] !== undefined && state.runs[0].server !== s.index}
            starting={state.open ? firstStart(s.index, machines, checked) : 0}
            fromIso={machines.some((m) => m.assigned?.server === s.index && m.reported !== null)}
            isoIn={machines.some(
              (m) => m.assigned?.server === s.index && isoAgain(m, checked, state.runs),
            )}
            gone={gone.has(s.index)}
            keyMissing={machines.some((m) => m.assigned?.server === s.index && m.keyMissing)}
            dim={anyNext && !progress[i]!.next}
            reading={reading.includes(s.index)}
            problems={(problems[s.index] ?? []).filter((l) => !l.ping || answers(s.index))}
            open={state.open}
            runs={state.runs.filter((r) => r.server === s.index)}
            act={act}
          />
        ))}
        {backup && backupStage && backupStage.stage !== 'done' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="min-w-0 flex-1 basis-72">
              {backup.later ? t.servers.backupPut : t.servers.backupWait}
            </p>
            <Button onClick={() => void act(() => backupLater(!backup.later))}>
              {backup.later ? t.servers.backupNow : t.servers.backupLater}
            </Button>
          </div>
        )}
        {backup && backupStage && (
          <ServerCard
            server={backup}
            first={false}
            backup
            installed
            cluster=""
            progress={backupStage}
            dim={anyNext && !backupStage.next}
            reading={false}
            problems={[]}
            open={state.open}
            runs={state.runs.filter((r) => r.server === backup.index)}
            act={act}
          />
        )}
        {state.witness && (
          <WitnessCard
            witness={state.witness}
            open={state.open}
            firstConnected={letsIn(state.servers[0]!, state.runs)}
            next={progress[0]?.waits?.for === 'qdevice'}
            dim={anyNext && progress[0]?.waits?.for !== 'qdevice'}
            act={act}
          />
        )}
        {/* Connecting runs this block with the root password; by hand only without one. */}
        <details
          id="deploy-allow"
          open={expert || undefined}
          className="flex flex-col gap-3 text-sm"
        >
          <summary className="cursor-pointer font-medium">{t.allow.title}</summary>
          <div className="mt-2 flex flex-col gap-3">
            <p>{t.allow.text}</p>
            <CodeBlock title={t.allow.script} code={block} filename={DEPLOY_FILENAME} foldable />
            {backupBlock && (
              <>
                <p>{t.allow.backupText}</p>
                <CodeBlock
                  title={t.allow.backupScript}
                  code={backupBlock}
                  filename={DEPLOY_FILENAME}
                  foldable
                />
              </>
            )}
          </div>
        </details>
      </FormSection>
      <FormSection
        id="deploy-finish"
        title={`${last}. ${t.guide.steps.finish}`}
        locked={allDone ? undefined : t.guide.locked.finish}
      >
        <p className="text-sm">
          {guide.steps.some((x) => x.state === 'open') ? t.order.allRan : t.order.allDone}
        </p>
        {allDone && later.length > 0 && (
          <Banner tone="warning" title={t.order.laterTitle(later.length)}>
            <ul className="list-disc pl-5">
              {later.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <p className="mt-1">{t.order.laterText}</p>
            <Button
              className="mt-2"
              onClick={() => {
                goToSection('deploy-servers');
                goToGuide(`host ${state.servers[0]!.hostname}`);
              }}
            >
              {t.order.toFirst(state.servers[0]!.hostname)}
            </Button>
          </Banner>
        )}
        {allDone && <Finish link={link} state={state} act={act} />}
      </FormSection>
      {/* Before that it can only be broken off. */}
      {!allDone && <End act={act} state={state} ready={false} />}
    </>
  );
}

function Locked({ act }: { act: Act }) {
  const t = useT().service.deploy;
  const [passphrase, setPassphrase] = useState('');
  const [working, setWorking] = useState(false);
  return (
    <FormSection id="deploy-locked" title={t.locked.title} description={t.locked.text}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setWorking(true);
          void act(() => openDeployment(passphrase)).finally(() => setWorking(false));
        }}
      >
        <Secret label={t.start.passphrase} value={passphrase} onChange={setPassphrase} />
        <div>
          <Button type="submit" variant="primary" disabled={working || passphrase === ''}>
            {t.locked.button}
          </Button>
        </div>
      </form>
    </FormSection>
  );
}

function ServerCard({
  server: s,
  firstHost = '',
  leftOn = NO_HOSTS,
  later = NO_HOSTS,
  onSaid,
  first,
  restore = false,
  backup = false,
  canClear = false,
  cluster,
  progress: p,
  installed,
  missing,
  asked = false,
  machine,
  now = 0,
  onMachine,
  elsewhere = false,
  starting: startLeft = 0,
  fromIso: installedHere = false,
  isoIn = false,
  keyMissing = false,
  gone = false,
  dim,
  reading: toBeRead,
  problems,
  open,
  runs,
  act,
}: {
  server: DeployServer;
  /** The server that runs the cluster script. */
  firstHost?: string;
  /** Servers with disks somebody left out, for the one that runs the script. */
  leftOn?: string[];
  /** Steps of the plan its script left open, for example a password; for the same one. */
  later?: readonly string[];
  /** An answer to a question that the other servers are asked too. */
  onSaid?: (question: SameQuestion, yes: boolean) => void;
  first: boolean;
  /** The guests of a lost cluster come back, by a script on the first server. */
  restore?: boolean;
  /** The Proxmox Backup Server: only its check and its script. */
  backup?: boolean;
  /** StrataProx installed it in this deployment, so it may clear its old data disks. */
  canClear?: boolean;
  /** Name of the planned cluster; '' for a single server. */
  cluster: string;
  progress: ServerProgress;
  /** It has Proxmox VE; before that there is nothing to connect to. */
  installed: boolean;
  /** Not installed yet: what it waits for. */
  missing?: InstallState | undefined;
  /** A machine waits to be assigned. */
  asked?: boolean;
  /** The machine it became, when it was installed from the ISO. */
  machine?: InstallMachine | undefined;
  /** When the state of the machines was fetched. */
  now?: number;
  onMachine?: Install['act'];
  /** The last step ran on another server. */
  elsewhere?: boolean;
  /** On its first start after the ISO: how long it is only waited for (ms). */
  starting?: number;
  /** StrataProx installed it. */
  fromIso?: boolean;
  /** It started from the ISO again instead of its disk. */
  isoIn?: boolean;
  /** Its first start is over, and it did not let StrataProx in. */
  keyMissing?: boolean;
  /** It was in the cluster, which does not list it any more. */
  gone?: boolean;
  /** Another server's turn: shown faded, still usable. */
  dim: boolean;
  /** A script changed it, and the read that follows has not started yet. */
  reading: boolean;
  /** What went wrong when its last read was put into the plan. */
  problems: CheckLine[];
  open: boolean;
  /** Newest first. */
  runs: DeployRun[];
  act: Act;
}) {
  const t = useT().service.deploy;
  const reading = useT().service.reading;
  const locale = useLocale();
  const [found, setFound] = useState<{ hostKey: string; fingerprint: string } | null>(null);
  const [scanning, setScanning] = useState(false);
  const last = runs[0];
  // Reads follow every change by themselves, so they do not take the place of its output.
  const shown = runs.find((r) => r.step !== 'read');
  /** Expected the first time, and nobody's mistake: it only has to get to know StrataProx. */
  const unknown = last?.result === 'denied' || (keyMissing && !last);
  const read = runs.find((r) => r.step === 'read');
  const running = last !== undefined && !last.end;
  const connected = installed && letsIn(s, runs);
  const starting = startLeft > 0 && !connected && !running;
  // The button that started it spins until the read after it has finished too.
  const readRunning = running && last.step === 'read';
  const afterScript =
    shown?.apply && shown.end && (toBeRead || (readRunning && last.n > shown.n)) ? shown : null;
  const active = afterScript ?? (running ? last : null);
  /** Nothing to do here for now, and the work goes on at another server. */
  const aside = elsewhere && !p.next && !p.left && !running && !toBeRead;
  const spins = (id: DeployStep, apply: boolean) =>
    active?.step === id && (active.apply ?? false) === apply;
  const order = t.order;
  const bringBack =
    restore && first && p.stage === 'done' && !guestsRestored({ runs, servers: [s] });
  const nextStep: DeployStep | null =
    p.stage === 'setup'
      ? 'setup'
      : p.stage === 'create' || p.stage === 'services'
        ? 'cluster'
        : p.stage === 'join'
          ? 'join'
          : p.stage === 'backup'
            ? 'backup'
            : bringBack
              ? 'restore'
              : null;
  /** Its installation goes on only when somebody does something. */
  const needsYou = gone || missing === 'next' || missing === 'silent' || missing === 'occupied';
  /** What it did before is of the old machine, or it is known why it does not answer. */
  const away = gone || (isoIn && !starting);
  const inSetup = (p.open ?? []).filter((o) => o !== 'firewall');
  const here = [
    ...(p.missing ?? []).map((what) => order.missing(what)),
    ...(p.leftDisks ? [order.leftDisks(p.leftDisks.join(', '))] : []),
  ];
  const missed = [
    ...(p.problems ? [order.left(p.problems)] : []),
    ...here,
    ...(inSetup.length > 0 ? [order.open(inSetup.map((o) => order.parts[o]))] : []),
    ...(p.open?.includes('firewall') ? [order.firewallOff] : []),
    ...(p.disks ? [order.leftOut(p.disks, leftOn.join(', '))] : []),
    ...(later.length > 0 && !p.left?.services ? [order.later(later.join(', '))] : []),
  ];
  const status = gone
    ? order.gone
    : isoIn && !starting
      ? order.fromIso
      : !installed
        ? missing
          ? missing === 'next' && asked
            ? t.guide.asked
            : t.guide.missing[missing]
          : t.guide.notInstalled
        : starting
          ? t.guide.starting
          : unknown && !connected
            ? t.guide.needsPassword
            : bringBack
              ? order.next.restore
              : p.waits
                ? p.waits.for === 'setup' || p.waits.for === 'members'
                  ? order.waits[p.waits.for]
                  : order.waits[p.waits.for](p.waits.host)
                : p.stage === 'done' && missed.length > 0
                  ? order.through
                  : order.next[p.stage === 'services' && !cluster ? 'storage' : p.stage];
  const start = async (id: DeployStep, apply = false) => {
    await sent();
    return runStep(s.index, id, projectNow(), locale, apply);
  };
  /** On the label of the machine it was read from: who stands at the rack needs that, not the name. */
  const serial = useProject((x) => x.servers[String(s.index)]?.hardware.serial);
  /** The step whose dry run was repeated, as the plan had changed since the last one. */
  const [again, setAgain] = useState<DeployStep | null>(null);
  const startReal = async (id: DeployStep) => {
    setAgain(null);
    try {
      return await start(id, true);
    } catch (e) {
      if (!(e instanceof ServiceFailure && e.code === 'dryFirst')) throw e;
      setAgain(id);
      return start(id);
    }
  };
  /** What answers at its address is an older installation of this machine: take that one. */
  const keepOld = () => {
    setScanning(true);
    void act(async () => {
      const old = await scanDeployServer(s.index);
      if (machine) {
        // Takes the assignment back, then takes it off the list: it does not wait any more.
        await releaseMachine(machine.id);
        await releaseMachine(machine.id);
      }
      setFound(old);
    }).finally(() => setScanning(false));
  };
  // Connecting ends with the check, which shows whether the server takes the key.
  const scan = () => {
    setScanning(true);
    void act(async () => {
      const now = await scanDeployServer(s.index);
      if (now.fingerprint === s.fingerprint) await start('check');
      else setFound(now);
    }).finally(() => setScanning(false));
  };
  const step = (id: DeployStep, label: string, primary = false): ReactNode => (
    <Button
      variant={primary ? 'primary' : undefined}
      busy={spins(id, false)}
      disabled={!open || running}
      icon={<Play className="h-4 w-4" aria-hidden />}
      onClick={() => void act(() => start(id))}
    >
      {label}
    </Button>
  );
  /** The dry run, and next to it the real one once the dry run has worked. */
  const old = backup ? [] : oldDisks(runs, s.index, p.missing);
  // In the cluster they cannot be cleared here any more, so this is the last moment to say so.
  const withOld = (question: string) =>
    old.length > 0 && canClear
      ? `${t.servers.confirmOldDisks(s.hostname, old.join(', '))}\n\n${question}`
      : question;
  /** In the cluster, as far as the runs tell; the first one is once it has created it. */
  const member =
    !backup &&
    (first
      ? p.stage !== 'connect' && p.stage !== 'create' && p.stage !== 'setup' && cluster !== ''
      : isMember(runs, s.index) === true);
  /** Servers whose name was typed to erase a disk, by the run that asked. */
  const [named, setNamed] = useState<string[]>([]);
  const setupLeft = nextStep !== 'setup' && Boolean(p.left?.setup);
  const script = (
    id: 'setup' | 'cluster' | 'backup' | 'restore',
    label: string,
    applyLabel: string,
  ) => (
    <>
      {!spins(id, true) &&
        step(
          id,
          label,
          (p.next || id === 'restore') &&
            !active &&
            nextStep === id &&
            !mayApply(runs, s.index, id),
        )}
      {(mayApply(runs, s.index, id) || spins(id, true)) && (
        <Button
          variant={last?.step === id ? 'primary' : undefined}
          busy={spins(id, true)}
          disabled={!open || running}
          onClick={() =>
            window.confirm(
              (id === 'cluster' ? withOld : String)(t.servers.confirm(applyLabel, s.hostname)),
            ) && void act(() => startReal(id))
          }
        >
          {applyLabel}
        </Button>
      )}
      {again === id && !spins(id, true) && (
        <p role="status" className="basis-full text-sm font-medium">
          {t.servers.dryAgain}
        </p>
      )}
    </>
  );
  // Back from its restart, the script looks whether anything is left: it changes nothing, so nobody
  // has to know that this run is the last one.
  const lastSetup = runs.find((r) => r.step === 'setup');
  const back =
    connected &&
    open &&
    !running &&
    !toBeRead &&
    p.stage === 'setup' &&
    lastSetup?.apply === true &&
    lastSetup.reboot === true &&
    lastSetup.result === 'ok' &&
    runs.some((r) => r.step === 'read' && r.n > lastSetup.n && r.result === 'ok')
      ? lastSetup.n
      : null;
  const checkedAfter = useRef<number | null>(null);
  useEffect(() => {
    if (back === null || checkedAfter.current === back) return;
    checkedAfter.current = back;
    void act(async () => {
      await sent();
      return runStep(s.index, 'setup', projectNow(), locale, false);
    });
  }, [back, act, s.index, locale]);
  const names = t.servers.apply;
  // While the others still join, a script that is just being read back was the one that created.
  const services = p.stage === 'done' || (p.stage === 'services' && p.next);
  const clusterScript = () =>
    script(
      'cluster',
      !cluster ? t.servers.storage : services ? t.servers.services : t.servers.create,
      !cluster ? names.storage : services ? names.services : names.create,
    );
  const way = backup
    ? (['connect', 'backup'] as const).map((id) => ({
        id,
        state: (p.stage === id
          ? 'now'
          : id === 'connect' || p.stage === 'done'
            ? p.left && id === 'backup'
              ? 'open'
              : 'done'
            : 'later') as GuideState,
      }))
    : serverWay(gone ? { ...p, stage: 'join' } : p, first, cluster !== '', installed);
  const track = way.map(({ id, state }) => ({
    label: t.guide.track[id === 'services' && !cluster ? 'storage' : id],
    state,
  }));
  return (
    <article
      data-guide={`host ${s.hostname}`}
      className={`flex scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+4rem)] flex-col gap-3 bg-white dark:bg-slate-900 rounded-lg border p-4 transition-opacity ${p.next || bringBack || needsYou ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'} ${dim && !needsYou && !running && !afterScript ? 'opacity-60 focus-within:opacity-100 hover:opacity-100' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          {backup && <p className="text-xs font-medium">{t.servers.backupServer}</p>}
          <h3 className="font-mono text-sm font-semibold">
            {backup && !s.named ? s.address : `${s.hostname} · ${s.address}`}
          </h3>
          {serial && !connected && <p className="text-xs">{t.servers.serial(serial)}</p>}
          <p className="text-xs break-all text-slate-600 dark:text-slate-400">
            {connected
              ? t.servers.connected(s.fingerprint!)
              : s.fingerprint
                ? t.servers.noAccess(s.fingerprint)
                : t.servers.notConnected}
          </p>
          {/* Nothing to do, it says while it starts: not true with the ISO still in. */}
          {!(isoIn && starting) && (
            <p
              className={`mt-1 text-sm ${starting ? '' : p.next || bringBack || needsYou ? 'font-medium text-accent-700 dark:text-accent-400' : muted}`}
            >
              {status}
            </p>
          )}
          {gone && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <p className="basis-full">{order.goneText(machine !== undefined)}</p>
              {machine && onMachine && (
                <ReleaseButton
                  machine={machine}
                  hostname={s.hostname}
                  busy={running}
                  act={onMachine}
                />
              )}
            </div>
          )}
          {isoIn && !gone && (
            <p className="mt-0.5 flex items-start gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {t.auto.isoAgain.short}
            </p>
          )}
          {isoIn && !gone && machine && onMachine && (
            <div className="mt-1 flex flex-wrap items-center gap-2 pl-6 text-sm">
              <p className="basis-full">
                {member ? t.auto.isoAgain.member(s.hostname) : t.auto.isoAgain.replaced(s.hostname)}
              </p>
              {member ? (
                <Button
                  onClick={() =>
                    openPage({ view: 'change', repair: { kind: 'server', node: s.index } })
                  }
                >
                  {t.auto.isoAgain.toChange}
                </Button>
              ) : (
                <ReleaseButton machine={machine} hostname={s.hostname} act={onMachine} />
              )}
            </div>
          )}
          {(running ? [] : missed).map((text) => (
            <p
              key={text}
              className="mt-0.5 flex items-start gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300"
            >
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {text}
            </p>
          ))}
          {!running && !first && here.length > 0 && (
            <Button
              className="mt-1.5 ml-6"
              onClick={() => {
                goToSection('deploy-servers');
                goToGuide(`host ${firstHost}`);
              }}
            >
              {order.toFirst(firstHost)}
            </Button>
          )}
        </div>
        {missing === 'next' && (
          <Button
            variant="primary"
            icon={<ArrowUp className="h-4 w-4" aria-hidden />}
            onClick={() => {
              goToSection('deploy-servers');
              goToGuide('machines');
            }}
          >
            {t.guide.toMachines}
          </Button>
        )}
        {machine && onMachine && !connected && !starting && (
          <ReleaseButton machine={machine} hostname={s.hostname} act={onMachine} />
        )}
        {installed && !connected && !starting && (
          <Button
            variant={p.next && !unknown ? 'primary' : undefined}
            busy={scanning || (running && last.step === 'check')}
            disabled={!open || scanning || running || found !== null}
            icon={<Plug className="h-4 w-4" aria-hidden />}
            onClick={scan}
          >
            {scanning ? reading.checking : last ? t.servers.again : t.servers.connect}
          </Button>
        )}
      </div>
      <Track steps={track} />
      {missing === 'occupied' && !found && (
        <Banner tone="info" title={t.auto.occupied.title(s.address)}>
          <p>{t.auto.occupied.text}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>{t.auto.occupied.anew}</li>
            <li>{t.auto.occupied.keep}</li>
          </ul>
          <Button className="mt-3" busy={scanning} disabled={!open || scanning} onClick={keepOld}>
            {t.auto.occupied.connect}
          </Button>
        </Banner>
      )}
      {machine && missing !== 'occupied' && <MachineOf machine={machine} now={now} />}
      {starting && <Countdown left={startLeft} total={FIRST_START} atMost />}
      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {found && (
          <>
            <p className="text-sm">{t.servers.fingerprint.text}</p>
            <p className="font-mono text-sm break-all">{found.fingerprint}</p>
            <p className="text-sm">{t.servers.fingerprint.where}</p>
            <Commands text="ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" />
            <p className={muted}>{t.servers.fingerprint.trust}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() =>
                  void act(async () => {
                    await connectDeployServer(s.index, found.hostKey);
                    setFound(null);
                    await start('check');
                  })
                }
              >
                {t.servers.fingerprint.same}
              </Button>
              <Button onClick={() => setFound(null)}>{reading.cancel}</Button>
            </div>
          </>
        )}
      </div>
      {/* Only once it did not let the key in: the ISO brings the block with it. */}
      {installed && unknown && !starting && s.fingerprint && !running && found === null && (
        <PasswordInstall
          title={t.servers.password.title(s.hostname || s.address)}
          why={installedHere ? t.servers.password.fromIso : t.servers.password.first}
          without={t.servers.password.without}
          open={open}
          onRun={async (password) => {
            const r = await installDeployBlock(s.index, password);
            if (r.ok) await start('check');
            return r;
          }}
          act={act}
        />
      )}
      {(connected || running) && (
        <div className="flex flex-wrap gap-2">
          {/* Only what its turn is; what was done before is under “again”. */}
          {connected && nextStep === 'backup' && script('backup', t.servers.backup, names.backup)}
          {connected &&
            nextStep === 'restore' &&
            script('restore', t.servers.restore, names.restore)}
          {/* It has to run again once its problems are solved. */}
          {connected &&
            !nextStep &&
            backup &&
            p.left &&
            script('backup', t.servers.backup, names.backup)}
          {connected &&
            !nextStep &&
            first &&
            (p.left?.services || later.length > 0) &&
            clusterScript()}
          {/* What was refused is made up for here, whatever its next step is. */}
          {connected && setupLeft && script('setup', t.servers.setup, names.setup)}
          {connected && nextStep === 'setup' && script('setup', t.servers.setup, names.setup)}
          {connected && first && nextStep === 'cluster' && (p.next || active) && clusterScript()}
          {connected && nextStep === 'join' && (p.next || spins('join', true)) && (
            <Button
              variant="primary"
              busy={spins('join', true)}
              disabled={!open || running}
              onClick={() =>
                window.confirm(withOld(t.servers.confirmJoin(s.hostname, cluster))) &&
                void act(() => start('join', true))
              }
            >
              {t.servers.join}
            </Button>
          )}
          {running && (
            <Button
              variant="danger"
              icon={<Square className="h-4 w-4" aria-hidden />}
              disabled={!open}
              onClick={() => {
                if (!last.apply || window.confirm(t.servers.confirmStop(s.hostname)))
                  void act(() => stopStep(s.index));
              }}
            >
              {t.servers.stop}
            </Button>
          )}
        </div>
      )}
      {connected && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">{t.guide.again}</summary>
          <p className={`mt-1 ${muted}`}>{t.guide.againText}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {step('check', t.servers.check)}
            {!backup && step('read', t.servers.read)}
            {backup &&
              p.stage === 'done' &&
              !p.left &&
              script('backup', t.servers.backup, names.backup)}
            {!backup &&
              nextStep !== 'setup' &&
              !setupLeft &&
              script('setup', t.servers.setup, names.setup)}
            {first &&
              p.stage === 'done' &&
              !p.left?.services &&
              later.length === 0 &&
              clusterScript()}
            {restore &&
              first &&
              p.stage === 'done' &&
              !bringBack &&
              script('restore', t.servers.restore, names.restore)}
          </div>
          {machine && onMachine && (
            <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
              <MachineFacts
                machine={machine}
                hostname={s.hostname}
                member={member}
                busy={running}
                act={onMachine}
              />
            </div>
          )}
        </details>
      )}
      {connected && old.length > 0 && !(running && last.step === 'disks') && (
        <Banner tone="warning" title={t.disks.found(old.length)}>
          <p>
            {t.disks.text(old.join(', '))} {!canClear && t.disks.notHere}
          </p>
          {canClear && (
            <Button
              className="mt-2"
              disabled={!open || running}
              onClick={() => void act(() => start('disks', true))}
            >
              {t.disks.choose}
            </Button>
          )}
        </Banner>
      )}
      {running && last.question?.kind === 'disks' && (
        <DiskQuestion
          key={`${last.n}-disks`}
          question={last.question}
          open={open}
          waiting={last.waiting}
          onAnswer={(id, text) => act(() => answerQuestion(s.index, id, text))}
        />
      )}
      {running && last.question && last.question.kind !== 'disks' && (
        <Question
          key={`${last.n}-${last.question.id}`}
          question={last.question}
          open={open}
          waiting={last.waiting}
          named={named.includes(`${last.n} ${last.question.host}`)}
          onNamed={(host) => setNamed((all) => [...all, `${last.n} ${host}`])}
          onAnswer={(id, text) => {
            const q = last.question!;
            const known =
              last.step === 'setup' && q.kind === 'confirm' ? sameQuestion(q.text) : null;
            if (known) onSaid?.(known, text === 'y');
            return act(() => answerQuestion(s.index, id, text));
          }}
        />
      )}
      {read &&
        !(away && read.result !== 'ok') &&
        !(aside && read.result === 'ok') &&
        (read.n > (shown?.n ?? 0) || !read.end) && <Run key={read.n} run={read} />}
      {problems.length > 0 && (
        <div aria-live="polite">
          <CheckLines lines={problems} />
        </div>
      )}
      {shown && !gone && !(shown === last && unknown && !shown.apply) && (
        <Run key={shown.n} run={shown} folded={aside} />
      )}
    </article>
  );
}

/**
 * The QDevice witness: it gets no key of the deployment. Once its host key is confirmed, it is
 * prepared with its root password or a block by hand, so that it lets the first server in; the
 * cluster script then sets up the QDevice without a password.
 */
function WitnessCard({
  witness: w,
  open,
  firstConnected,
  next,
  dim,
  act,
}: {
  witness: DeployServer & { prepared: boolean };
  open: boolean;
  /** The block needs the first server's key, which only that server shows. */
  firstConnected: boolean;
  /** The storage step waits for it. */
  next: boolean;
  /** Another server's turn. */
  dim: boolean;
  act: Act;
}) {
  const t = useT().service.deploy;
  const reading = useT().service.reading;
  const [found, setFound] = useState<{ hostKey: string; fingerprint: string } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [block, setBlock] = useState<string | null>(null);
  const status = !w.fingerprint
    ? t.order.next.connect
    : w.prepared
      ? t.witness.ready
      : firstConnected
        ? t.witness.next
        : t.witness.waits;
  const scan = () => {
    setScanning(true);
    void act(async () => {
      const now = await scanDeployServer(QDEVICE_SERVER);
      if (now.fingerprint !== w.fingerprint) setFound(now);
    }).finally(() => setScanning(false));
  };
  return (
    <article
      data-guide={`host ${w.hostname || w.address}`}
      className={`flex scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+4rem)] flex-col gap-3 bg-white dark:bg-slate-900 rounded-lg border p-4 ${next ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'} ${dim && !w.prepared ? 'opacity-60 focus-within:opacity-100 hover:opacity-100' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-xs font-medium">{t.witness.label}</p>
          <h3 className="font-mono text-sm font-semibold">
            {w.hostname} · {w.address}
          </h3>
          <p className="text-xs break-all text-slate-600 dark:text-slate-400">
            {w.fingerprint ? t.witness.confirmed(w.fingerprint) : t.servers.notConnected}
          </p>
          <p
            className={`mt-1 text-sm ${next ? 'font-medium text-accent-700 dark:text-accent-400' : muted}`}
          >
            {status}
          </p>
        </div>
        <Button
          variant={!w.fingerprint ? 'primary' : undefined}
          busy={scanning}
          disabled={!open || scanning || found !== null}
          icon={<Plug className="h-4 w-4" aria-hidden />}
          onClick={scan}
        >
          {scanning ? reading.checking : w.fingerprint ? t.servers.again : t.servers.connect}
        </Button>
      </div>
      {found && (
        <div aria-live="polite" className="flex flex-col gap-2">
          <p className="text-sm">{t.servers.fingerprint.text}</p>
          <p className="font-mono text-sm break-all">{found.fingerprint}</p>
          <p className="text-sm">{t.witness.where}</p>
          <Commands text="ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" />
          <p className={muted}>{t.servers.fingerprint.trust}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() =>
                void act(async () => {
                  await connectDeployServer(QDEVICE_SERVER, found.hostKey);
                  setFound(null);
                })
              }
            >
              {t.servers.fingerprint.same}
            </Button>
            <Button onClick={() => setFound(null)}>{reading.cancel}</Button>
          </div>
        </div>
      )}
      {w.fingerprint && !w.prepared && found === null && firstConnected && (
        <>
          <p className="text-sm">{t.witness.text}</p>
          <div className="flex flex-col gap-2">
            {block === null ? (
              <div>
                <Button
                  disabled={!open}
                  onClick={() => void act(async () => setBlock(await witnessBlock()))}
                >
                  {t.witness.showBlock}
                </Button>
              </div>
            ) : (
              <>
                <CodeBlock title={t.witness.block} code={block} filename="strataprox-witness.sh" />
                <div>
                  <Button disabled={!open} onClick={() => void act(witnessReady)}>
                    {t.witness.done}
                  </Button>
                </div>
              </>
            )}
          </div>
          <PasswordInstall
            title={t.servers.password.title(w.hostname || w.address)}
            why={t.servers.password.witness}
            open={open}
            onRun={prepareWitness}
            act={act}
          />
          <p className={muted}>{t.witness.rootLogin}</p>
        </>
      )}
    </article>
  );
}

/** Runs the block with the root password, for a server whose fingerprint is confirmed. */
function PasswordInstall({
  title,
  why,
  without,
  open,
  onRun,
  act,
}: {
  title: string;
  /** Why it is needed, so nobody takes it for a mistake. */
  why: string;
  /** The way without the password. */
  without?: string;
  open: boolean;
  onRun: (password: string) => Promise<{ ok: boolean; output: string }>;
  act: Act;
}) {
  const t = useT().service.deploy.servers.password;
  const [password, setPassword] = useState('');
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const id = useId();
  return (
    <form
      className="flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-slate-800"
      onSubmit={(e) => {
        e.preventDefault();
        setWorking(true);
        void act(async () => {
          const r = await onRun(password);
          setFailed(r.ok ? null : r.output);
        }).finally(() => {
          // Kept nowhere: not in the page either once it was used.
          setPassword('');
          setWorking(false);
        });
      }}
    >
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-prose text-sm">{why}</p>
      <p className={muted}>
        {t.text} {without}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm">
            {t.label}
          </label>
          <input
            id={id}
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputClass} max-w-xs`}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          busy={working}
          disabled={!open || working || password === ''}
        >
          {t.button}
        </Button>
      </div>
      {failed !== null && (
        <div role="alert" className="flex flex-col gap-1">
          <p className={bad}>{t.failed}</p>
          <pre className="max-h-60 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-xs dark:bg-slate-800/60">
            {failed}
          </pre>
        </div>
      )}
    </form>
  );
}

/** A question of the running script. Erasing disks takes the typed name of the server. */
function Question({
  question: q,
  open,
  waiting = false,
  named = false,
  onNamed,
  onAnswer,
}: {
  question: DeployQuestion;
  open: boolean;
  /** The server cannot be reached at the moment: an answer would not arrive. */
  waiting?: boolean;
  /** The server's name was typed for another disk of this run: then a click is enough. */
  named?: boolean;
  onNamed?: (host: string) => void;
  onAnswer: (id: number, text: string) => Promise<void>;
}) {
  const t = useT().service.deploy.question;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  // Its button stands where that of the last question was: a double click must not answer both.
  const [early, setEarly] = useState(named);
  useEffect(() => {
    if (!early) return;
    const timer = window.setTimeout(() => setEarly(false), 800);
    return () => window.clearTimeout(timer);
  }, [early]);
  const id = useId();
  const off = !open || waiting || sending || early;
  /** Only the firewall has one: it goes off again by itself. */
  const over = q.left === 0;
  const send = (answer: string) => {
    setSending(true);
    void onAnswer(q.id, answer).finally(() => setSending(false));
  };
  const typed = q.kind !== 'confirm' && !(q.kind === 'erase' && named);
  return (
    <form
      role="group"
      aria-label={t.title}
      className={`flex flex-col gap-3 rounded-md border-2 p-4 ${waiting ? 'border-slate-300 dark:border-slate-700' : 'border-amber-500'}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (off) return;
        if (q.kind === 'erase') onNamed?.(q.host);
        send(q.kind === 'erase' || q.kind === 'confirm' ? 'y' : text.trim());
      }}
    >
      <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{t.title}</p>
      <label htmlFor={typed ? id : undefined} className="text-sm font-medium break-words">
        {over ? t.over : q.text.replace(/ \[[^\]]*\/N\]$/, '')}
        {q.kind === 'erase' && (
          <>
            <span className="mt-2 block font-normal">{t.keep}</span>
            {!named && <span className="mt-2 block font-normal">{t.erase(q.host)}</span>}
          </>
        )}
        {q.tag === PBS_SECRET_TAG && <span className="mt-2 block font-normal">{t.pbsSecret}</span>}
      </label>
      {typed && (
        <input
          id={id}
          type={q.kind === 'secret' ? 'password' : 'text'}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${inputClass} max-w-sm font-mono`}
        />
      )}
      {Boolean(q.left) && (
        <p className="text-sm tabular-nums">
          {t.time(`${Math.floor(q.left! / 60)}:${String(q.left! % 60).padStart(2, '0')}`)}
        </p>
      )}
      {!open && <p className="text-sm">{t.locked}</p>}
      {open && waiting && <p className="text-sm">{t.waiting}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={q.kind === 'erase' ? 'danger' : 'primary'}
          disabled={
            off ||
            (q.kind === 'erase' && !named && text.trim() !== q.host) ||
            (q.kind === 'secret' && text.trim() === '')
          }
        >
          {over
            ? t.goOn
            : q.kind === 'erase'
              ? t.eraseButton
              : q.kind === 'confirm'
                ? t.yes
                : t.send}
        </Button>
        {q.kind !== 'text' && !over && (
          <Button disabled={off} onClick={() => send(q.kind === 'secret' ? '' : 'n')}>
            {q.kind === 'secret' ? t.later : q.kind === 'erase' ? t.keepButton : t.no}
          </Button>
        )}
      </div>
    </form>
  );
}

/** The result of a run and its output, which grows while it runs. */
function Run({
  run,
  folded = false,
}: {
  run: DeployRun;
  /** It went well and is over, and the work goes on at another server. */
  folded?: boolean;
}) {
  const t = useT().service.deploy;
  const dates = useDateLocale();
  const [text, setText] = useState('');
  const box = useRef<HTMLElement | null>(null);
  const ended = run.end !== null;
  const [full, setFull] = useState<boolean | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  useEffect(() => {
    const decoder = new TextDecoder();
    let from = 0;
    let timer = 0;
    let gone = false;
    const next = async () => {
      try {
        const chunk = await runOutput(run.n, from);
        if (gone) return;
        from += chunk.byteLength;
        const more = decoder.decode(chunk, { stream: true });
        setText((old) => (from === chunk.byteLength ? more : old + more));
      } catch {
        // The next attempt gets it; the state above reports a lost service.
      }
      if (!gone && !ended) timer = window.setTimeout(() => void next(), POLL_MS);
    };
    void next();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [run.n, ended]);
  // Follows the output unless the reader has scrolled up.
  const follow = useRef(true);
  useEffect(() => {
    if (box.current && follow.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, full]);

  const applied =
    run.apply && (run.step === 'setup' || run.step === 'cluster' || run.step === 'backup')
      ? t.applied[run.step]
      : null;
  const good = run.result === 'ok' || run.result === null;
  const why = run.refused
    ? run.refused === 'pve' || run.refused === 'pbs'
      ? t.refused[run.refused]
      : t.refused[run.refused](run.detail)
    : run.detail;
  // A run that went wrong opens with all of its output, as the reason may be in it.
  const whole = full ?? !good;
  const follows = (e: { currentTarget: HTMLElement }) => {
    const el = e.currentTarget;
    follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className={good ? 'text-sm' : bad}>
        <span className="font-medium">
          {
            t.results[
              run.waiting
                ? 'waiting'
                : run.restarting
                  ? 'restarting'
                  : run.reboot && run.result === 'ok'
                    ? 'reboot'
                    : (run.result ?? 'running')
            ]
          }
        </span>
        {why && `: ${why}`}
        <span className="block text-xs text-slate-600 dark:text-slate-400">
          {t.runAt(
            applied ?? t.steps[run.step],
            new Date(run.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
          )}
        </span>
      </p>
      {folded && good && ended && !unfolded && text !== '' && run.step !== 'read' ? (
        <div>
          <Button variant="ghost" onClick={() => setUnfolded(true)}>
            {t.summary.open}
          </Button>
        </div>
      ) : (
        run.step !== 'read' &&
        (text !== '' || !ended) && (
          <>
            {text !== '' && (
              <div>
                <Button variant="ghost" onClick={() => setFull(!whole)}>
                  {whole ? t.summary.show : t.summary.full}
                </Button>
              </div>
            )}
            {whole || text === '' ? (
              <pre
                ref={(el) => {
                  box.current = el;
                }}
                translate="no"
                tabIndex={0}
                aria-label={t.output}
                onScroll={follows}
                className="max-h-96 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-800/60 dark:text-slate-200"
              >
                {text || t.noOutput}
              </pre>
            ) : (
              <div
                ref={(el) => {
                  box.current = el;
                }}
                translate="no"
                tabIndex={0}
                role="region"
                aria-label={t.output}
                onScroll={follows}
                className="max-h-96 overflow-auto bg-white dark:bg-slate-900 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800"
              >
                <ScriptSummary text={asRunByApp(text)} going={!ended} />
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}

/** The result of all scripts beside the plan, and the end of the deployment: its last step. */
function Finish({ link, state, act }: { link: DeploymentLink; state: Deployment; act: Act }) {
  const report = useVerifyReport();
  const { fits } = checkSummary(report, useNow());
  return (
    <>
      <ReadAgain link={link} primary={false} />
      <CheckResult report={report} />
      <End act={act} state={state} ready main={fits} />
    </>
  );
}

function End({
  act,
  state,
  ready,
  main,
}: {
  act: Act;
  state: Deployment;
  ready: boolean;
  /** In the last step: whether ending is what comes next. A section of its own without it. */
  main?: boolean;
}) {
  const t = useT().service.deploy.end;
  const { open } = state;
  const [left, setLeft] = useState<string[]>([]);
  const into = useInto();
  const { known, cluster: connection } = useReading(into);
  /** Not when it is read already, and with its key locked nothing can be set up any more. */
  const canRead = known && !connection && open && Boolean(state.servers[0]?.fingerprint);
  const [keep, setKeep] = useState(true);
  const [notRead, setNotRead] = useState<string | null>(null);
  const hosts = new Map(
    [...state.servers, ...(state.backup ? [state.backup] : [])].map((s) => [s.index, s.hostname]),
  );
  const running = [
    ...new Set(state.runs.filter((r) => !r.end).map((r) => hosts.get(r.server) ?? '?')),
  ];
  const plan = useDeploymentPlan();
  const ticks = useProject((x) => x.checklistState);

  const locale = useLocale();
  /** What would be left for the hand: the output that names it goes with the deployment. */
  const undone = plan.cluster.filter((x) => x.kind === 'script' && !isDone(ticks, x.key));
  const confirm = [
    running.length ? t.confirmRunning(running.join(', ')) : t.confirm,
    undone.length > 0 && t.confirmOpen(undone.map((x) => `– ${x.title}`).join('\n')),
  ]
    .filter(Boolean)
    .join('\n\n');
  const end = (force: boolean) =>
    window.confirm(confirm) &&
    void act(async () => {
      let made: string | null = null;
      if (canRead && keep && !force) {
        const r = await keepReading();
        if ('output' in r) {
          setNotRead(r.output);
          setKeep(false);
          return;
        }
        made = r.id;
      }
      const still = await endDeployment(force);
      setLeft(still);
      if (made) void startReads([made], into).catch(() => undefined);
      if (still.length > 0) return;
      endSetup(ready, locale);
    });
  const body = (
    <>
      {running.length > 0 && <p className="text-sm">{t.running(running.join(', '))}</p>}
      {canRead && (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-1 accent-accent-500"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
          />
          <span>
            <span className="font-medium">{t.keepReading}</span>
            <span className="block text-slate-600 dark:text-slate-400">
              {t.keepReadingText(state.servers[0]!.hostname)}
            </span>
          </span>
        </label>
      )}
      {notRead !== null && (
        <Banner tone="warning" title={t.notRead}>
          <p>{t.notReadText}</p>
          {notRead && <p className="mt-1 font-mono text-xs break-all">{notRead}</p>}
        </Banner>
      )}
      {(left.length > 0 || !open) && (
        <div role="status">
          {open && <p className={bad}>{t.left(left.join(', '))}</p>}
          <p className="mt-1 text-sm">{open ? t.leftText : t.lockedText}</p>
          <Commands text={`bash /root/${DEPLOY_FILENAME} --remove`} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {open && (
          <Button variant={main ? 'primary' : 'danger'} onClick={() => end(false)}>
            {t.button}
          </Button>
        )}
        {(left.length > 0 || !open) && (
          <Button variant="danger" onClick={() => end(true)}>
            {open ? t.force : t.forget}
          </Button>
        )}
      </div>
    </>
  );
  return main === undefined ? (
    <FormSection id="deploy-end" title={t.title} description={t.text} startsFolded={!ready}>
      {body}
    </FormSection>
  ) : (
    <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
      <div>
        <h3 className="text-sm font-semibold">{t.title}</h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.text}</p>
      </div>
      {body}
    </div>
  );
}
