import { useCallback, useEffect, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import {
  buildIso,
  cancelIso,
  downloadIso,
  isoFile,
  isoState,
  ServiceFailure,
  uploadIso,
} from '../../lib/serviceApi.ts';
import { vlanReady, type IsoState } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

/**
 * The one installer ISO, built by the service (v2.0 item 6): no Proxmox or Debian machine and
 * no command needed. Download (or upload) a Proxmox VE ISO, build, download the result.
 */
export function IsoPanel() {
  const t = useT().service.deploy.auto;
  const failures = useT().service.failures;
  const dates = useDateLocale();
  const [state, setState] = useState<IsoState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState(window.location.origin);
  const [vlan, setVlan] = useState('');
  const [sending, setSending] = useState(false);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(() => isoState().then(setState, fail), [fail]);
  const job = state?.job;
  const working = !!job && !job.error && job.done <= job.total;
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), working || sending ? 1000 : 10_000);
    return () => window.clearInterval(timer);
  }, [refresh, working, sending]);
  const act = async (work: () => Promise<unknown>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      fail(e);
    }
    await refresh();
  };

  if (!state) return error ? <Banner tone="error" title={error} /> : null;
  if (!state.tool) return <Banner tone="warning" title={t.noArch} />;
  const offered = state.offered ?? [];
  const vlanBad = vlan !== '' && !(/^\d{1,4}$/.test(vlan) && +vlan >= 1 && +vlan <= 4094);
  const vlanOld = vlan !== '' && !!state.source && !vlanReady(state.source.name);
  const chosen = name || offered[0]?.name || '';
  const progress =
    job && working
      ? job.kind === 'build'
        ? t.building
        : (job.kind === 'download' ? t.downloading : t.uploading)(
            gb(job.done),
            job.total ? gb(job.total) : '…',
          )
      : null;

  return (
    <SubPanel title={t.iso}>
      <div className="flex flex-col gap-4 px-4 py-3">
        <p className="text-sm">{t.isoText}</p>
        {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
        {job?.error && <Banner tone="error" title={t.failed(t.kinds[job.kind], job.error)} />}
        {progress && (
          <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
            <span>{progress}</span>
            {job?.kind === 'download' && (
              <Button variant="ghost" onClick={() => void act(cancelIso)}>
                {t.cancel}
              </Button>
            )}
            {job && job.kind !== 'build' && job.total > 0 && (
              <progress className="w-full" value={job.done} max={job.total} />
            )}
          </div>
        )}

        {state.built && !working && (
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={isoFile()}
              download={state.built.name}
              className="bg-accent-600 hover:bg-accent-700 rounded-md px-3 py-1.5 text-sm font-medium text-white"
            >
              {t.fetch}
            </a>
            <span className={muted}>
              {t.built(
                state.built.name,
                gb(state.built.size),
                new Date(state.built.at).toLocaleString(dates),
              )}{' '}
              <span className="font-mono">{state.built.url}</span>
              {state.built.vlan !== null && <> · {t.builtVlan(state.built.vlan)}</>}
            </span>
          </div>
        )}

        {!working && !sending && !state.source && (
          <>
            {state.offered === null ? (
              <Banner tone="warning" title={t.offline} />
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <Field label={t.source}>
                  {(id) => (
                    <select
                      id={id}
                      className={`${inputClass} w-64! font-mono`}
                      value={chosen}
                      onChange={(e) => setName(e.target.value)}
                    >
                      {offered.map((o) => (
                        <option key={o.name} value={o.name}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Button
                  variant="primary"
                  disabled={!chosen}
                  onClick={() => void act(() => downloadIso(chosen))}
                >
                  {t.download}
                </Button>
              </div>
            )}
            <Field label={t.upload} hint={t.uploadHint}>
              {(id, hint) => (
                <input
                  id={id}
                  type="file"
                  accept=".iso"
                  aria-describedby={hint}
                  className="text-sm"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setSending(true);
                    void act(() => uploadIso(file)).finally(() => setSending(false));
                  }}
                />
              )}
            </Field>
          </>
        )}

        {state.source && !working && (
          <>
            <p className="text-sm">
              {state.source.verified
                ? t.verified(state.source.name)
                : t.unverified(state.source.sha256)}
            </p>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void act(() => buildIso(url.replace(/\/+$/, ''), vlan ? Number(vlan) : null));
              }}
            >
              <Field label={t.url} hint={t.urlHint} className="min-w-72 flex-1">
                {(id, hint) => (
                  <input
                    id={id}
                    aria-describedby={hint}
                    className={`${inputClass} font-mono`}
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                )}
              </Field>
              <Field
                label={t.vlan}
                hint={vlanOld ? t.vlanOld : vlanBad ? t.vlanBad : t.vlanHint}
                className="w-56"
              >
                {(id, hint) => (
                  <input
                    id={id}
                    inputMode="numeric"
                    aria-describedby={hint}
                    aria-invalid={vlanBad || vlanOld}
                    placeholder={t.untagged}
                    className={`${inputClass} font-mono`}
                    value={vlan}
                    onChange={(e) => setVlan(e.target.value.trim())}
                  />
                )}
              </Field>
              <Button
                type="submit"
                variant="primary"
                disabled={!/^https:\/\/./.test(url) || vlanBad || vlanOld}
              >
                {t.build}
              </Button>
              <Button variant="ghost" onClick={() => void act(cancelIso)}>
                {t.cancel}
              </Button>
            </form>
          </>
        )}
      </div>
    </SubPanel>
  );
}
