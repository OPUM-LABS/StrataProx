// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { noteOwnAddress } from '../../engine/addressPlan.ts';
import { STORAGE_PREFIX } from '../../lib/appInfo.ts';
import { isoUrlProblem, withHttps } from '../../lib/isoUrl.ts';
import { CircleCheck, Download, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import {
  buildIso,
  cancelIso,
  downloadIso,
  isoState,
  removeIso,
  type InstallArea,
  ServiceFailure,
  uploadIso,
} from '../../lib/serviceApi.ts';
import { vlanReady, type IsoState } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';
import { IsoLink } from './IsoDownload.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const heading = 'text-sm font-medium';
const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
/** As Button's secondary look, for the label that opens the file chooser. */
const fileButton =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800';

const URL_KEY = `${STORAGE_PREFIX}:install-url`;

/**
 * The one installer ISO, built by the service (v2.0 item 6): no Proxmox or Debian machine and
 * no command needed. The Proxmox VE ISOs stay in the service for every project: with one there,
 * building is the next step, and getting another one is folded away.
 */
export function IsoPanel({
  installAddress,
  onBuilt,
  of = 'deploy',
}: {
  /** The deployment's, or that of the reading before there is one. */
  of?: InstallArea;
  /** With its port. */
  installAddress: string | null;
  /** Whether the installer ISO is there, for the guide. */
  onBuilt: (built: boolean) => void;
}) {
  const t = useT().service.deploy.auto;
  const { iso: b } = useT().bare;
  const failures = useT().service.failures;
  const dates = useDateLocale();
  const uploadHint = useId();
  const [state, setState] = useState<IsoState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState('');
  const [offer, setOffer] = useState('');
  // As the browser reaches StrataProx, or its address on the DHCP card, until changed here.
  const [edited, setEdited] = useState<string | null>(null);
  // One that only this computer reaches, or without encryption, is no use to a new server.
  const here = isoUrlProblem(window.location.origin) === null ? window.location.origin : '';
  // What worked for the last project saves typing it again.
  const before = localStorage.getItem(URL_KEY) ?? '';
  const typed = edited ?? (installAddress ? `https://${installAddress}` : here || before);
  const url = withHttps(typed);
  const setUrl = setEdited;
  // As in the built one, until changed here.
  const [editedVlan, setVlan] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(() => isoState(of).then(setState, fail), [fail, of]);
  const job = state?.job;
  const loading = !!job && !job.error && job.done <= job.total;
  const building = !!state?.building?.running;
  const ready = !!state?.built && !building;
  const known = state !== null;
  useEffect(() => {
    if (known) onBuilt(ready);
  }, [known, ready, onBuilt]);
  const checking = !!state?.stored.some((s) => s.sha256 === null);
  const busy = loading || building || sending || checking;
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), busy ? 1000 : 10_000);
    return () => window.clearInterval(timer);
  }, [refresh, busy]);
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
  const stored = state.stored;
  // The newest by default; the one picked while it is there.
  const source = stored.find((s) => s.name === picked) ?? stored[0] ?? null;
  const missing = (state.offered ?? []).filter((o) => !stored.some((s) => s.name === o.name));
  const toDownload = missing.find((o) => o.name === offer)?.name ?? missing[0]?.name ?? '';
  // Only a newer one is worth a word while one is there.
  const newer =
    source &&
    missing[0] &&
    missing[0].name.localeCompare(stored[0]!.name, 'en', { numeric: true }) > 0
      ? missing[0].name
      : null;
  const built = state.built;
  const vlan = editedVlan ?? (built?.vlan ? String(built.vlan) : '');
  const base = url.replace(/\/+$/, '');
  // The built one is what is asked for here: building is no open step any more.
  const upToDate =
    !!built &&
    built.from === source?.name &&
    (edited === null || built.url === base) &&
    vlan === (built.vlan ? String(built.vlan) : '');
  const urlWrong = isoUrlProblem(url);
  const vlanBad = vlan !== '' && !(/^\d{1,4}$/.test(vlan) && +vlan >= 1 && +vlan <= 4094);
  const vlanOld = vlan !== '' && !!source && !vlanReady(source.name);

  const add = (
    <>
      <div className="flex flex-wrap items-end gap-3">
        {state.offered === null ? (
          <Banner tone="warning" title={t.offline} />
        ) : missing.length === 0 ? (
          <p className="text-sm">{t.allStored}</p>
        ) : (
          <>
            <Field label={t.source}>
              {(id) => (
                <select
                  id={id}
                  className={`${inputClass} w-64! font-mono`}
                  value={toDownload}
                  onChange={(e) => setOffer(e.target.value)}
                >
                  {missing.map((o) => (
                    <option key={o.name} value={o.name}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Button
              variant={source ? 'secondary' : 'primary'}
              icon={<Download className="h-4 w-4" aria-hidden />}
              onClick={() => {
                // Whoever fetches one wants to build from it.
                setPicked(toDownload);
                void act(() => downloadIso(toDownload, of));
              }}
            >
              {t.download}
            </Button>
          </>
        )}
        <label className={fileButton}>
          <Upload className="h-4 w-4" aria-hidden />
          {t.upload}
          <input
            type="file"
            accept=".iso"
            className="sr-only"
            aria-describedby={uploadHint}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setSending(true);
              void act(() => uploadIso(file, of)).finally(() => setSending(false));
            }}
          />
        </label>
      </div>
      <p id={uploadHint} className={muted}>
        {t.uploadHint}
      </p>
    </>
  );

  return (
    <SubPanel title={t.iso}>
      <div className="flex flex-col gap-5 px-4 py-3">
        <p className="text-sm">{of === 'reading' ? b.text : t.isoText}</p>
        {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}

        <section className="flex flex-col gap-2" aria-labelledby={`${uploadHint}-stored`}>
          <div>
            <h4 id={`${uploadHint}-stored`} className={heading}>
              {t.stored}
            </h4>
            <p className={muted}>{stored.length > 1 ? t.storedHint : t.storedOnce}</p>
          </div>
          {stored.length === 0 ? (
            <p className="text-sm">{t.noneStored}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {stored.map((s) => (
                <li key={s.name} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <label
                    className={`flex min-w-0 flex-1 basis-44 items-center gap-2 ${stored.length > 1 ? 'cursor-pointer' : ''}`}
                  >
                    {stored.length > 1 && (
                      <input
                        type="radio"
                        name={`${uploadHint}-source`}
                        checked={source?.name === s.name}
                        onChange={() => setPicked(s.name)}
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block font-mono text-sm break-all">{s.name}</span>
                      <span className={`block ${muted}`}>
                        {gb(s.size)} ·{' '}
                        {new Date(s.at).toLocaleDateString(dates, { dateStyle: 'medium' })} ·{' '}
                        {s.sha256 === null ? t.checking : s.verified ? t.checked : t.unchecked}
                      </span>
                    </span>
                  </label>
                  {source?.name === s.name && s.sha256 !== null && (
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 dark:text-emerald-300">
                      <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
                      {t.storedReady}
                    </span>
                  )}
                  <Button
                    variant="danger"
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    disabled={building && state.building?.from === s.name}
                    onClick={() =>
                      window.confirm(t.removeConfirm(s.name)) &&
                      void act(() => removeIso(s.name, of))
                    }
                  >
                    {t.remove}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {job?.error && <Banner tone="error" title={t.failed(t.kinds[job.kind], job.error)} />}
        {loading || sending ? (
          <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
            <span>
              {job?.kind === 'download'
                ? t.downloading(job.name ?? '', gb(job.done), job.total ? gb(job.total) : '…')
                : t.uploading(gb(job?.done ?? 0), job?.total ? gb(job.total) : '…')}
            </span>
            {job?.kind === 'download' && (
              <Button variant="ghost" onClick={() => void act(() => cancelIso(of))}>
                {t.cancel}
              </Button>
            )}
            {job && job.total > 0 && (
              <progress className="w-full" value={job.done} max={job.total} />
            )}
          </div>
        ) : source ? (
          <Fold title={t.another} text={newer ? t.newer(newer) : t.anotherText}>
            {add}
          </Fold>
        ) : (
          <section className="flex flex-col gap-3" aria-labelledby={`${uploadHint}-add`}>
            <h4 id={`${uploadHint}-add`} className={heading}>
              {t.add}
            </h4>
            {add}
          </section>
        )}

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!source) return;
            localStorage.setItem(URL_KEY, base);
            void act(() => buildIso(source.name, base, vlan ? Number(vlan) : null, of));
          }}
        >
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t.url} hint={t.urlHint} className="min-w-72 flex-1">
              {(id, hint) => (
                <input
                  id={id}
                  aria-describedby={hint}
                  placeholder={`https://192.0.2.5${window.location.port && `:${window.location.port}`}`}
                  className={`${inputClass} font-mono`}
                  value={typed}
                  onChange={(e) => setUrl(e.target.value)}
                  // From now on nothing else is suggested that address.
                  onBlur={() => noteOwnAddress(url)}
                />
              )}
            </Field>
            <Field
              label={t.vlan}
              hint={vlanOld ? t.vlanOld : vlanBad ? t.vlanBad : t.vlanHint}
              className="w-80 max-w-full"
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
              variant={upToDate ? 'secondary' : 'primary'}
              busy={building}
              disabled={building || !source || urlWrong !== null || vlanBad || vlanOld}
            >
              {upToDate ? t.buildAgain : t.build}
            </Button>
          </div>
          {/* Never a grey button without its reason. */}
          {!source ? (
            <p className={muted}>{t.chooseFirst}</p>
          ) : (
            urlWrong && (
              <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
                {t.urlWrong[urlWrong]}
              </p>
            )
          )}
          {building && state.building && (
            <p className="text-sm" role="status">
              {t.building(state.building.from)}
            </p>
          )}
          {state.building?.error && (
            <Banner tone="error" title={t.failed(t.kinds.build, state.building.error)} />
          )}
        </form>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          {built && !building ? (
            <IsoLink built={built} of={of} />
          ) : (
            <Button disabled icon={<Download className="h-4 w-4" aria-hidden />}>
              {t.fetch}
            </Button>
          )}
          <span className={muted}>
            {built && !building ? (
              <>
                {t.built(
                  built.name,
                  gb(built.size),
                  new Date(built.at).toLocaleString(dates, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                )}{' '}
                <span className="font-mono">{built.url}</span>
                {built.vlan !== null && <> · {t.builtVlan(built.vlan)}</>}
              </>
            ) : (
              t.notBuilt
            )}
          </span>
        </div>
        {of === 'reading' && built && !building && !built.reads && (
          <Banner tone="warning" title={b.readsNot.title}>
            {b.readsNot.text}
          </Banner>
        )}
      </div>
    </SubPanel>
  );
}
