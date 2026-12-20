import { ArrowLeft, Play, Plug, Square } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEPLOY_FILENAME, deployScript } from '../../engine/deployScript.ts';
import { allNodes, roleIp } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { canDeploy, hasService } from '../../lib/service.ts';
import {
  closeDeployment,
  connectDeployServer,
  deployment,
  endDeployment,
  openDeployment,
  runOutput,
  runStep,
  scanDeployServer,
  ServiceFailure,
  startDeployment,
  stopStep,
} from '../../lib/serviceApi.ts';
import {
  letsIn,
  type Deployment,
  type DeployRun,
  type DeployServer,
  type DeployStep,
} from '../../lib/serviceTypes.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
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

/** Sets up new servers over SSH (PLAN.md v2.0 item 5); so far connecting and the dry runs. */
export function DeployView({ onBack }: { onBack: () => void }) {
  const t = useT().service.deploy;
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <header>
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          {t.back}
        </Button>
        <p className="mt-2 font-mono text-xs text-accent-700 dark:text-accent-400">{t.eyebrow}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className={`mt-1 ${muted}`}>{t.intro}</p>
      </header>
      {canDeploy ? (
        <Deploying />
      ) : (
        <Banner tone="info" title={t.unavailable.title}>
          {hasService ? t.unavailable.text : t.unavailable.page}
        </Banner>
      )}
    </div>
  );
}

function Deploying() {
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
      {state && <Started state={state} act={act} busy={busy} />}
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
  if (config.meta.running) return <Banner tone="warning" title={t.running} />;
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
        </ul>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setWorking(true);
          void act(() => startDeployment(projectNow(), passphrase)).finally(() =>
            setWorking(false),
          );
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

function Started({ state, act, busy }: { state: Deployment; act: Act; busy: boolean }) {
  const t = useT().service.deploy;
  const { closed } = useT().service.failures;
  const name = useProject((s) => s.config.meta.name);
  const block = useMemo(
    () =>
      deployScript({
        publicKey: state.publicKey,
        cluster: state.cluster,
        hosts: state.servers.map((s) => s.hostname),
      }),
    [state.publicKey, state.cluster, state.servers],
  );
  return (
    <>
      {name !== state.project && <Banner tone="warning" title={t.other(state.project)} />}
      {!state.open && <Locked act={act} />}
      <FormSection id="deploy-allow" title={t.allow.title} description={t.allow.text}>
        <CodeBlock title={t.allow.script} code={block} filename={DEPLOY_FILENAME} foldable />
      </FormSection>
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
        {!state.open && <Banner tone="warning" title={closed} />}
        {state.servers.map((s, i) => (
          <ServerCard
            key={s.index}
            server={s}
            first={i === 0}
            cluster={state.cluster !== ''}
            open={state.open}
            runs={state.runs.filter((r) => r.server === s.index)}
            act={act}
          />
        ))}
      </FormSection>
      <End act={act} open={state.open} disabled={busy} />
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
  cluster,
  open,
  runs,
  act,
}: {
  server: DeployServer;
  first: boolean;
  cluster: boolean;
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
  const running = last !== undefined && !last.end;
  const connected = letsIn(s, runs);
  const start = (id: DeployStep) => runStep(s.index, id, projectNow(), locale);
  // Connecting ends with the check, which shows whether the server takes the key.
  const scan = () => {
    setScanning(true);
    void act(async () => {
      const now = await scanDeployServer(s.index);
      if (now.fingerprint === s.fingerprint) await start('check');
      else setFound(now);
    }).finally(() => setScanning(false));
  };
  const step = (id: DeployStep, label: string): ReactNode => (
    <Button
      disabled={!open || running}
      icon={<Play className="h-4 w-4" aria-hidden />}
      onClick={() => void act(() => start(id))}
    >
      {label}
    </Button>
  );
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-mono text-sm font-semibold">
            {s.hostname} · {s.address}
          </h3>
          <p className="text-xs break-all text-slate-600 dark:text-slate-400">
            {connected
              ? t.servers.connected(s.fingerprint!)
              : s.fingerprint
                ? t.servers.noAccess(s.fingerprint)
                : t.servers.notConnected}
          </p>
        </div>
        {!connected && (
          <Button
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
            <p className="text-sm">{reading.compare}</p>
            <p className="font-mono text-sm break-all">{found.fingerprint}</p>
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
                {reading.same}
              </Button>
              <Button onClick={() => setFound(null)}>{reading.cancel}</Button>
            </div>
          </>
        )}
      </div>
      {(connected || running) && (
        <div className="flex flex-wrap gap-2">
          {connected && (
            <>
              {step('check', t.servers.check)}
              {step('setup', t.servers.setup)}
              {first && step('cluster', cluster ? t.servers.cluster : t.servers.storage)}
            </>
          )}
          {running && (
            <Button
              variant="danger"
              icon={<Square className="h-4 w-4" aria-hidden />}
              onClick={() => void act(() => stopStep(s.index))}
            >
              {t.servers.stop}
            </Button>
          )}
        </div>
      )}
      {last && <Run key={last.n} run={last} />}
    </article>
  );
}

/** The result of a run and its output, which grows while it runs. */
function Run({ run }: { run: DeployRun }) {
  const t = useT().service.deploy;
  const locale = useLocale();
  const [text, setText] = useState('');
  const box = useRef<HTMLPreElement>(null);
  const ended = run.end !== null;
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
  }, [text]);

  const good = run.result === 'ok' || run.result === null;
  const why = run.refused
    ? run.refused === 'pve'
      ? t.refused.pve
      : t.refused[run.refused](run.detail)
    : run.detail;
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className={good ? 'text-sm' : bad}>
        <span className="font-medium">{t.results[run.result ?? 'running']}</span>
        {why && `: ${why}`}
        <span className="block text-xs text-slate-600 dark:text-slate-400">
          {t.runAt(t.steps[run.step], new Date(run.at).toLocaleString(locale))}
        </span>
      </p>
      {(text !== '' || !ended) && (
        <pre
          ref={box}
          translate="no"
          tabIndex={0}
          aria-label={t.output}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          className="max-h-96 overflow-auto rounded-md bg-slate-100 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200"
        >
          {text || t.noOutput}
        </pre>
      )}
    </div>
  );
}

function End({ act, open, disabled }: { act: Act; open: boolean; disabled: boolean }) {
  const t = useT().service.deploy.end;
  const [left, setLeft] = useState<string[]>([]);
  const end = (force: boolean) => void act(async () => setLeft(await endDeployment(force)));
  return (
    <FormSection id="deploy-end" title={t.title} description={t.text}>
      {(left.length > 0 || !open) && (
        <div role="status">
          {open && <p className={bad}>{t.left(left.join(', '))}</p>}
          <p className="mt-1 text-sm">{open ? t.leftText : t.lockedText}</p>
          <Commands text={`bash /root/${DEPLOY_FILENAME} --remove`} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {open && (
          <Button
            variant="danger"
            disabled={disabled}
            onClick={() => window.confirm(t.confirm) && end(false)}
          >
            {t.button}
          </Button>
        )}
        {(left.length > 0 || !open) && (
          <Button
            variant="danger"
            disabled={disabled}
            onClick={() => window.confirm(t.confirm) && end(true)}
          >
            {open ? t.force : t.forget}
          </Button>
        )}
      </div>
    </FormSection>
  );
}
