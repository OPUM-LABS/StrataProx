// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { checkSettings, LEASE_MAX, suggestedRange } from '../../lib/dhcpRange.ts';
import {
  dhcpState,
  ServiceFailure,
  startDhcp,
  stopDhcp,
  type InstallArea,
} from '../../lib/serviceApi.ts';
import type { DhcpSettings, DhcpState } from '../../lib/serviceTypes.ts';
import { DOCKER_GUIDE } from '../../lib/appInfo.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const POLL_MS = 5000;

/**
 * The optional DHCP server for the installer (v2.0 item 6): dnsmasq on one card of the container,
 * off until started here. `onAddress` gets the address and port of StrataProx on the chosen card,
 * which the installer reaches, or null.
 */
export function DhcpPanel({
  onAddress,
  onRunning,
  of = 'deploy',
}: {
  /** Of the deployment, or of the reading before there is one. */
  of?: InstallArea;
  onAddress: (address: string | null) => void;
  /** Whether a DHCP server of StrataProx runs, for the guide. */
  onRunning: (running: boolean) => void;
}) {
  const t = useT().service.deploy.auto.dhcp;
  const { dhcp: b } = useT().bare;
  const failures = useT().service.failures;
  const dates = useDateLocale();
  const [state, setState] = useState<DhcpState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<DhcpSettings>({
    card: '',
    from: '',
    to: '',
    gateway: '',
    dns: '',
  });
  const [working, setWorking] = useState(false);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(() => dhcpState(of).then(setState, fail), [fail, of]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const running = state?.running ?? null;
  const cardName = running?.mine ? running.card : form.card;
  const card = state?.cards.find((c) => c.name === cardName);
  const own = card?.addresses[0]?.address;
  const address = own ? `${own}:${state!.port}` : null;
  useEffect(() => onAddress(address), [address, onAddress]);
  const runs = running !== null;
  useEffect(() => onRunning(runs), [runs, onRunning]);

  if (!state) return error ? <Banner tone="error" title={error} /> : null;
  const act = async (work: () => Promise<unknown>) => {
    setError(null);
    setWorking(true);
    try {
      await work();
    } catch (e) {
      fail(e);
    }
    setWorking(false);
    await refresh();
  };
  const bad = form.card ? checkSettings(state.cards, form) : 'card';
  const set = (part: Partial<DhcpSettings>) => setForm((f) => ({ ...f, ...part }));
  const choose = (name: string) => {
    const own = state.cards.find((c) => c.name === name)?.addresses[0];
    set({ card: name, ...(own ? suggestedRange(own.address, own.prefix) : { from: '', to: '' }) });
  };
  const input = (
    key: 'from' | 'to' | 'gateway' | 'dns',
    label: string,
    hint?: string,
    placeholder?: string,
  ) => (
    <Field label={label} hint={hint} className="w-44">
      {(id, hintId) => (
        <input
          id={id}
          aria-describedby={hintId}
          inputMode="decimal"
          placeholder={placeholder}
          className={`${inputClass} font-mono`}
          value={form[key]}
          onChange={(e) => set({ [key]: e.target.value.trim() })}
        />
      )}
    </Field>
  );

  return (
    <SubPanel title={of === 'reading' ? b.title : t.title}>
      <div className="flex flex-col gap-4 px-4 py-3">
        <p className="text-sm">{of === 'reading' ? b.text : t.text}</p>
        {error && <Banner tone="error" title={error} onDismiss={() => setError(null)} />}
        {state.error && <Banner tone="warning" title={t.stopped(state.error)} />}
        {state.idle && <Banner tone="info" title={b.idle} />}
        {!state.available ? (
          state.closedIn ? (
            <Banner tone="info" title={t.closedIn.title}>
              {t.closedIn.text}{' '}
              <a className="underline" href={DOCKER_GUIDE} target="_blank" rel="noreferrer">
                {t.closedIn.guide}
              </a>
            </Banner>
          ) : (
            <Banner tone="warning" title={t.missing} />
          )
        ) : running && !running.mine ? (
          <p className="text-sm">{t.other(running.card)}</p>
        ) : running ? (
          <>
            <div className="flex flex-wrap items-center gap-3" role="status">
              <span className="text-sm">{t.running(running.card, running.from, running.to)}</span>
              <Button
                variant="danger"
                disabled={working}
                onClick={() => void act(() => stopDhcp(of))}
              >
                {t.stop}
              </Button>
            </div>
            <div>
              <h4 className="text-sm font-medium">{t.leases}</h4>
              {state.leases.length === 0 ? (
                <p className={muted}>{t.noLeases}</p>
              ) : (
                <ul className="mt-1 flex flex-col gap-1 font-mono text-xs">
                  {state.leases.map((l) => (
                    <li key={l.mac}>
                      {l.ip} · {l.mac}
                      {l.hostname && ` · ${l.hostname}`}{' '}
                      <span className="font-sans text-slate-600 dark:text-slate-400">
                        {t.until(new Date(l.expires).toLocaleTimeString(dates))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bad) void act(() => startDhcp(form, of));
            }}
          >
            <Field label={of === 'reading' ? b.card : t.card} className="max-w-md">
              {(id) => (
                <select
                  id={id}
                  className={`${inputClass} font-mono`}
                  value={form.card}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">{t.choose}</option>
                  {state.cards.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} · {c.addresses.map((a) => `${a.address}/${a.prefix}`).join(', ')}
                      {c.defaultRoute ? ` · ${t.defaultRoute}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {card?.defaultRoute && <Banner tone="warning" title={t.lanWarning} />}
            {form.card && (
              <>
                <div className="flex flex-wrap items-end gap-3">
                  {input('from', t.from)}
                  {input('to', t.to)}
                  {input('gateway', t.gateway, undefined, t.none)}
                  {input('dns', t.dns, undefined, t.none)}
                </div>
                <p className={muted}>
                  {bad && bad !== 'card' ? (
                    <span className="text-red-700 dark:text-red-400">{t.bad[bad]}</span>
                  ) : (
                    `${t.rangeHint(LEASE_MAX)} ${t.gatewayHint}`
                  )}
                </p>
              </>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" busy={working} disabled={!!bad || working}>
                {t.start}
              </Button>
              <span className={muted}>{t.check}</span>
            </div>
          </form>
        )}
      </div>
    </SubPanel>
  );
}
