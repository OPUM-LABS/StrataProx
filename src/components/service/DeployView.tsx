import { Play, Plug, Square } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { PBS_SECRET_TAG } from '../../engine/clusterScript.ts';
import { DEPLOY_FILENAME, deployableWitness, deployScript } from '../../engine/deployScript.ts';
import { deployableBackup } from '../../engine/pbsScript.ts';
import { allNodes, roleIp } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import {
  answerQuestion,
  closeDeployment,
  connectDeployServer,
  deployment,
  endDeployment,
  installDeployBlock,
  openDeployment,
  prepareWitness,
  runOutput,
  runStep,
  scanDeployServer,
  ServiceFailure,
  startDeployment,
  stopStep,
  witnessBlock,
  witnessReady,
} from '../../lib/serviceApi.ts';
import {
  backupProgress,
  deployProgress,
  letsIn,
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
import { AutoInstallSection } from './AutoInstallSection.tsx';
import { ScriptSummary } from './ScriptSummary.tsx';
import { useDeployReads } from './useDeployReads.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const POLL_MS = 1000;
const muted = 'text-sm text-slate-600 dark:text-slate-400';
const bad = 'text-sm break-words text-red-700 dark:text-red-400';

type Act = (work: () => Promise<unknown>) => Promise<void>;

const projectNow = () => serializeProject(pickProjectData(projectStore.getState()));
/** Sends what changed here first, so the service makes the scripts from the newest copy. */
const sent = async () => {
  await serviceProjects()?.pass();
};

/**
 * Sets up new servers over SSH (PLAN.md v2.0 item 5), in the deployment plan when it is set
 * to “from the app”: connecting, dry runs, then the scripts.
 */
export function DeployView({ onCheck }: { onCheck: () => void }) {
  // Each project has its own deployment: another project starts afresh.
  const { activeId } = useLibraryIndex();
  return <Deploying key={activeId} onCheck={onCheck} />;
}

function Deploying({ onCheck }: { onCheck: () => void }) {
  const t = useT().service;
  const [state, setState] = useState<Deployment | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const failures = t.failures;

  const refresh = useCallback(async () => setState(await deployment()), []);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const act = useCallback<Act>(
    async (work) => {
      try {
        await work();
        setError(null);
        await refresh();
      } catch (e) {
        fail(e);
      }
    },
    [fail, refresh],
  );
  useEffect(() => {
    deployment().then(setState, fail);
  }, [fail]);
  const busy = state?.runs.some((r) => !r.end) ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh().catch(() => undefined), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  return (
    <>
      {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
      {state === null && <Start act={act} />}
      {state && <Started state={state} act={act} busy={busy} onCheck={onCheck} />}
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
  const t = useT().service.deploy;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  const [working, setWorking] = useState(false);
  const different = repeat !== '' && repeat !== passphrase;
  const backup = deployableBackup(config);
  const witness = deployableWitness(config);
  const { local } = useProjectSync();
  const { activeId } = useLibraryIndex();
  if (config.meta.running) return <Banner tone="warning" title={t.running} />;
  // A deployment belongs to a project the service keeps: its scripts are made from that copy.
  if (local.includes(activeId)) return <Banner tone="warning" title={t.start.notKept} />;
  return (
    <FormSection id="deploy-start" title={t.start.title} description={t.start.text}>
      <div>
        <p className="text-sm font-medium">{t.start.servers}</p>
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
          void act(async () => {
            await sent();
            await startDeployment(projectNow(), passphrase);
          }).finally(() => setWorking(false));
        }}
      >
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
        <div>
          <Button
            type="submit"
            variant="primary"
            disabled={working || passphrase === '' || repeat !== passphrase}
          >
            {working ? t.start.working : t.start.button}
          </Button>
        </div>
      </form>
    </FormSection>
  );
}

function Started({
  state,
  act,
  busy,
  onCheck,
}: {
  state: Deployment;
  act: Act;
  busy: boolean;
  onCheck: () => void;
}) {
  const t = useT().service.deploy;
  const { closed } = useT().service.failures;
  const pbs = useProject((s) => s.config.backup.solution.startsWith('pbs'));
  const problems = useDeployReads(state, act, true);
  const progress = deployProgress(state);
  const reading = toRead(state);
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
      }),
    [state.publicKey, backup],
  );
  const backupStage = backup && backupProgress(backup, state.runs);
  const allDone =
    progress.every((p) => p.stage === 'done') &&
    (!backupStage || backupStage.stage === 'done') &&
    (!state.witness || state.witness.prepared);
  return (
    <>
      {!state.open && <Locked act={act} />}
      <AutoInstallSection deployment={state} />
      <FormSection
        id="deploy-servers"
        title={t.servers.title}
        description={t.servers.text}
        aside={
          state.open && (
            <Button variant="ghost" disabled={busy} onClick={() => void act(closeDeployment)}>
              {t.lock}
            </Button>
          )
        }
      >
        <details className="text-sm" open>
          <summary className="cursor-pointer font-medium">{t.order.title}</summary>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
            {(state.cluster ? t.order.cluster : t.order.single).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
          {backup && <p className="mt-2">{t.order.backupStep}</p>}
          {state.witness && <p className="mt-2">{t.order.witnessStep}</p>}
          <p className="mt-2">{t.order.hint}</p>
          {pbs && !backup && <p className="mt-2">{t.order.backup}</p>}
        </details>
        {!state.open && <Banner tone="warning" title={closed} />}
        {state.servers.map((s, i) => (
          <ServerCard
            key={s.index}
            server={s}
            first={i === 0}
            cluster={state.cluster}
            progress={progress[i]!}
            dim={anyNext && !progress[i]!.next}
            reading={reading.includes(s.index)}
            problems={problems[s.index] ?? []}
            open={state.open}
            runs={state.runs.filter((r) => r.server === s.index)}
            act={act}
          />
        ))}
        {backup && backupStage && (
          <ServerCard
            server={backup}
            first={false}
            backup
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
        {allDone && <p className="text-sm font-medium">{t.order.allDone}</p>}
        <div>
          <Button variant={allDone ? 'primary' : undefined} onClick={onCheck}>
            {t.order.check}
          </Button>
        </div>
        {/* Connecting runs this block with the root password; by hand only without one. */}
        <details id="deploy-allow" className="flex flex-col gap-3 text-sm">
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
      <End act={act} state={state} />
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
  first,
  backup = false,
  cluster,
  progress: p,
  dim,
  reading: toBeRead,
  problems,
  open,
  runs,
  act,
}: {
  server: DeployServer;
  first: boolean;
  /** The Proxmox Backup Server: only its check and its script. */
  backup?: boolean;
  /** Name of the planned cluster; '' for a single server. */
  cluster: string;
  progress: ServerProgress;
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
  const read = runs.find((r) => r.step === 'read');
  const running = last !== undefined && !last.end;
  const connected = letsIn(s, runs);
  // The button that started it spins until the read after it has finished too.
  const readRunning = running && last.step === 'read';
  const afterScript =
    shown?.apply && shown.end && (toBeRead || (readRunning && last.n > shown.n)) ? shown : null;
  const active = afterScript ?? (running ? last : null);
  const spins = (id: DeployStep, apply: boolean) =>
    active?.step === id && (active.apply ?? false) === apply;
  const order = t.order;
  const nextStep: DeployStep | null =
    p.stage === 'setup'
      ? 'setup'
      : p.stage === 'create' || p.stage === 'services'
        ? 'cluster'
        : p.stage === 'join'
          ? 'join'
          : p.stage === 'backup'
            ? 'backup'
            : null;
  const status = p.waits
    ? p.waits.for === 'setup' || p.waits.for === 'members'
      ? order.waits[p.waits.for]
      : order.waits[p.waits.for](p.waits.host)
    : order.next[p.stage === 'services' && !cluster ? 'storage' : p.stage];
  const start = async (id: DeployStep, apply = false) => {
    await sent();
    return runStep(s.index, id, projectNow(), locale, apply);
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
  const script = (id: 'setup' | 'cluster' | 'backup', label: string, applyLabel: string) => (
    <>
      {step(id, label, p.next && !active && nextStep === id && !mayApply(runs, s.index, id))}
      {(mayApply(runs, s.index, id) || spins(id, true)) && (
        <Button
          variant={last?.step === id ? 'primary' : undefined}
          busy={spins(id, true)}
          disabled={!open || running}
          onClick={() =>
            window.confirm(t.servers.confirm(applyLabel, s.hostname)) &&
            void act(() => start(id, true))
          }
        >
          {applyLabel}
        </Button>
      )}
    </>
  );
  const names = t.servers.apply;
  const services = p.stage === 'services' || p.stage === 'done';
  return (
    <article
      className={`flex flex-col gap-3 rounded-lg border p-4 transition-opacity ${p.next ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'} ${dim && !running && !afterScript ? 'opacity-60 focus-within:opacity-100 hover:opacity-100' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          {backup && <p className="text-xs font-medium">{t.servers.backupServer}</p>}
          <h3 className="font-mono text-sm font-semibold">
            {backup && !s.named ? s.address : `${s.hostname} · ${s.address}`}
          </h3>
          <p className="text-xs break-all text-slate-600 dark:text-slate-400">
            {connected
              ? t.servers.connected(s.fingerprint!)
              : s.fingerprint
                ? t.servers.noAccess(s.fingerprint)
                : t.servers.notConnected}
          </p>
          <p
            className={`mt-1 text-sm ${p.next ? 'font-medium text-accent-700 dark:text-accent-400' : muted}`}
          >
            {status}
          </p>
        </div>
        {!connected && (
          <Button
            variant={p.next ? 'primary' : undefined}
            busy={scanning || (running && last.step === 'check')}
            disabled={!open || scanning || running || found !== null}
            icon={<Plug className="h-4 w-4" aria-hidden />}
            onClick={scan}
          >
            {scanning ? reading.checking : s.fingerprint ? t.servers.again : t.servers.connect}
          </Button>
        )}
      </div>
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
      {s.fingerprint && !connected && !running && found === null && (
        <PasswordInstall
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
          {connected && backup && (
            <>
              {step('check', t.servers.check)}
              {script('backup', t.servers.backup, names.backup)}
            </>
          )}
          {connected && !backup && (
            <>
              {step('check', t.servers.check)}
              {script('setup', t.servers.setup, names.setup)}
              {first &&
                script(
                  'cluster',
                  !cluster ? t.servers.storage : services ? t.servers.services : t.servers.create,
                  !cluster ? names.storage : services ? names.services : names.create,
                )}
              {!first && cluster && (
                <Button
                  variant={p.next ? 'primary' : undefined}
                  busy={spins('join', true)}
                  disabled={!open || running || p.stage !== 'join' || !p.next}
                  onClick={() =>
                    window.confirm(t.servers.confirmJoin(s.hostname, cluster)) &&
                    void act(() => start('join', true))
                  }
                >
                  {p.stage === 'done' ? t.servers.joined : t.servers.join}
                </Button>
              )}
              <Button
                busy={spins('read', false)}
                disabled={!open || running}
                onClick={() => void act(() => start('read'))}
              >
                {t.servers.read}
              </Button>
            </>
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
      {running && last.question && (
        <Question
          key={`${last.n}-${last.question.id}`}
          question={last.question}
          open={open}
          onAnswer={(id, text) => act(() => answerQuestion(s.index, id, text))}
        />
      )}
      {read && (read.n > (shown?.n ?? 0) || !read.end) && <Run key={read.n} run={read} />}
      {problems.length > 0 && (
        <div aria-live="polite">
          <CheckLines lines={problems} />
        </div>
      )}
      {shown && <Run key={shown.n} run={shown} />}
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
      className={`flex flex-col gap-3 rounded-lg border p-4 ${next ? 'border-accent-500' : 'border-slate-200 dark:border-slate-800'} ${dim && !w.prepared ? 'opacity-60 focus-within:opacity-100 hover:opacity-100' : ''}`}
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
          <PasswordInstall open={open} onRun={prepareWitness} act={act} />
          <p className={muted}>{t.witness.rootLogin}</p>
        </>
      )}
    </article>
  );
}

/** Runs the block with the root password, for a server whose fingerprint is confirmed. */
function PasswordInstall({
  open,
  onRun,
  act,
}: {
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
      <p className="text-sm font-medium">{t.title}</p>
      <p className={muted}>{t.text}</p>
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
        <Button type="submit" busy={working} disabled={!open || working || password === ''}>
          {t.button}
        </Button>
      </div>
      {failed !== null && (
        <div role="alert" className="flex flex-col gap-1">
          <p className={bad}>{t.failed}</p>
          <pre className="max-h-60 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-[11px] dark:bg-slate-950">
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
  onAnswer,
}: {
  question: DeployQuestion;
  open: boolean;
  onAnswer: (id: number, text: string) => Promise<void>;
}) {
  const t = useT().service.deploy.question;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const id = useId();
  const off = !open || sending;
  const send = (answer: string) => {
    setSending(true);
    void onAnswer(q.id, answer).finally(() => setSending(false));
  };
  const typed = q.kind !== 'confirm';
  return (
    <form
      role="group"
      aria-label={t.title}
      className="flex flex-col gap-3 rounded-md border-2 border-amber-500 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!off) send(q.kind === 'erase' || q.kind === 'confirm' ? 'y' : text.trim());
      }}
    >
      <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{t.title}</p>
      <label htmlFor={typed ? id : undefined} className="text-sm font-medium break-words">
        {q.text.replace(/ \[[^\]]*\/N\]$/, '')}
        {q.kind === 'erase' && <span className="mt-2 block font-normal">{t.erase(q.host)}</span>}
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
      {!open && <p className="text-sm">{t.locked}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={q.kind === 'erase' ? 'danger' : 'primary'}
          disabled={
            off ||
            (q.kind === 'erase' && text.trim() !== q.host) ||
            (q.kind === 'secret' && text.trim() === '')
          }
        >
          {q.kind === 'erase' ? t.eraseButton : q.kind === 'confirm' ? t.yes : t.send}
        </Button>
        {q.kind !== 'text' && (
          <Button disabled={off} onClick={() => send(q.kind === 'secret' ? '' : 'n')}>
            {q.kind === 'secret' ? t.later : t.no}
          </Button>
        )}
      </div>
    </form>
  );
}

/** The result of a run and its output, which grows while it runs. */
function Run({ run }: { run: DeployRun }) {
  const t = useT().service.deploy;
  const dates = useDateLocale();
  const [text, setText] = useState('');
  const box = useRef<HTMLElement | null>(null);
  const ended = run.end !== null;
  const [full, setFull] = useState<boolean | null>(null);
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
          {t.runAt(applied ?? t.steps[run.step], new Date(run.at).toLocaleString(dates))}
        </span>
      </p>
      {run.step !== 'read' && (text !== '' || !ended) && (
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
              className="max-h-96 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200"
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
              className="max-h-96 overflow-auto rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800"
            >
              <ScriptSummary text={text} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function End({ act, state }: { act: Act; state: Deployment }) {
  const t = useT().service.deploy.end;
  const { open } = state;
  const [left, setLeft] = useState<string[]>([]);
  const hosts = new Map(
    [...state.servers, ...(state.backup ? [state.backup] : [])].map((s) => [s.index, s.hostname]),
  );
  const running = [
    ...new Set(state.runs.filter((r) => !r.end).map((r) => hosts.get(r.server) ?? '?')),
  ];
  const confirm = running.length ? t.confirmRunning(running.join(', ')) : t.confirm;
  const end = (force: boolean) =>
    window.confirm(confirm) && void act(async () => setLeft(await endDeployment(force)));
  return (
    <FormSection id="deploy-end" title={t.title} description={t.text}>
      {running.length > 0 && <p className="text-sm">{t.running(running.join(', '))}</p>}
      {(left.length > 0 || !open) && (
        <div role="status">
          {open && <p className={bad}>{t.left(left.join(', '))}</p>}
          <p className="mt-1 text-sm">{open ? t.leftText : t.lockedText}</p>
          <Commands text={`bash /root/${DEPLOY_FILENAME} --remove`} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {open && (
          <Button variant="danger" onClick={() => end(false)}>
            {t.button}
          </Button>
        )}
        {(left.length > 0 || !open) && (
          <Button variant="danger" onClick={() => end(true)}>
            {open ? t.force : t.forget}
          </Button>
        )}
      </div>
    </FormSection>
  );
}
