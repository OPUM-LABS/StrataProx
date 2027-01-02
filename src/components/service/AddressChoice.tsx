// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowLeft, ArrowRight, BookOpen, Router, Server } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { ROUTED_GUIDE } from '../../lib/appInfo.ts';
import { Button } from '../ui/Button.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Who gives the new machines their address, as two pictures: StrataProx, in the same network, or
 * something that is there already. Only then StrataProx can be behind a router, and what that has
 * to let through is said with it. The step is done with the button there: it folds then, and nobody
 * would have seen the ports.
 */
export function AddressChoice({
  own,
  onChange,
  reading = false,
  children,
}: {
  /** The servers are only read: they report, and nothing is installed yet. */
  reading?: boolean;
  /** The network has a DHCP server of its own. */
  own: boolean;
  onChange: (own: boolean) => void;
  /** StrataProx's own DHCP server. */
  children: ReactNode;
}) {
  const t = useT().service.deploy.guide.address;
  const { reports } = useT().bare;
  const [picked, setPicked] = useState<boolean | null>(null);
  const there = picked ?? own;
  const name = reading ? 'reading-address' : 'deploy-address';
  // Where the browser reaches it, the servers do as well: only its host can be another one.
  const port = window.location.port || '443';
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="grid gap-3 lg:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">{t.question}</legend>
        <Card
          name={name}
          on={!there}
          onPick={() => {
            setPicked(null);
            onChange(false);
          }}
          title={t.here}
          text={t.hereText}
        >
          <div className="flex items-center">
            <Box title="StrataProx" text="DHCP" strong />
            <Line label={t.sameNetwork} />
            <Box title={t.servers} icon={<Server className="h-4 w-4" aria-hidden />} />
          </div>
        </Card>
        <Card
          name={name}
          on={there}
          onPick={() => setPicked(true)}
          title={t.there}
          text={t.thereText}
        >
          <div className="flex items-center">
            <Box title="StrataProx" />
            <Line />
            <Box
              title={t.router}
              text="DHCP"
              strong
              // In the design there is less room beside the check.
              icon={reading ? undefined : <Router className="h-4 w-4" aria-hidden />}
            />
            <Line />
            <Box
              title={t.servers}
              icon={reading ? undefined : <Server className="h-4 w-4" aria-hidden />}
            />
          </div>
        </Card>
      </fieldset>
      {/* Mounted also then: one that runs is known to the guide. */}
      <div hidden={there}>{children}</div>
      {there && (
        <section
          aria-labelledby="deploy-ports"
          className="flex flex-col gap-3 rounded-md border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
        >
          <div>
            <h4 id="deploy-ports" className="text-sm font-medium">
              {t.portsTitle}
            </h4>
            <p className={`mt-0.5 ${muted}`}>{t.portsText}</p>
          </div>
          <ul className="flex flex-col gap-2 text-sm">
            {!reading && <Way from="StrataProx" to={t.servers} port="TCP 22" what={t.ssh} />}
            <Way
              from="StrataProx"
              to={t.servers}
              port={`TCP ${port}`}
              what={reading ? reports : t.asks}
              back
            />
            {!reading && (
              <>
                <Way from={t.internet} to={t.servers} port="TCP 80, 443" what={t.packages} back />
                <Way from="DNS, NTP" to={t.servers} port="53, UDP 123" what={t.names} back />
              </>
            )}
          </ul>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {!reading && <li>{t.gateway}</li>}
            <li>{t.address}</li>
          </ul>
          <a
            href={ROUTED_GUIDE}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-1 text-sm text-accent-700 hover:underline dark:text-accent-400"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden />
            {t.guide}
          </a>
          {!own && (
            <div>
              <Button variant="primary" onClick={() => onChange(true)}>
                {t.ready}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Card({
  name,
  on,
  onPick,
  title,
  text,
  children,
}: {
  name: string;
  on: boolean;
  onPick: () => void;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer flex-col gap-3 rounded-md border px-4 py-3 transition-colors hover:border-accent-500 has-focus-visible:outline-2 has-focus-visible:outline-accent-500 ${on ? 'border-accent-500 bg-accent-500/14' : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'}`}
    >
      <span className="flex items-start gap-2.5">
        <input
          type="radio"
          name={name}
          checked={on}
          onChange={onPick}
          className="mt-1 accent-accent-500"
        />
        <span>
          <span className="block text-sm font-medium">{title}</span>
          <span className={`mt-0.5 block ${muted}`}>{text}</span>
        </span>
      </span>
      {/* The words above say the same. */}
      <span aria-hidden className="mt-auto block py-1">
        {children}
      </span>
    </label>
  );
}

/** A machine in the picture; `strong`: the one that gives out the addresses. */
function Box({
  title,
  text,
  icon,
  strong = false,
}: {
  title: string;
  text?: string;
  icon?: ReactNode;
  strong?: boolean;
}) {
  return (
    <span
      className={`flex min-h-14 shrink-0 flex-col items-center justify-center rounded-md border px-2.5 py-1.5 text-center text-xs ${strong ? 'border-accent-500' : 'border-slate-400 dark:border-slate-600'} bg-slate-50 dark:bg-slate-800`}
    >
      <span className="flex items-center gap-1.5 font-medium">
        <span className="contents max-sm:hidden">{icon}</span>
        {title}
      </span>
      {text && <span className="font-mono">{text}</span>}
    </span>
  );
}

function Line({ label }: { label?: string }) {
  return (
    <span className="flex min-w-4 flex-1 flex-col items-center gap-1">
      {label && <span className={`px-1 text-center ${muted}`}>{label}</span>}
      <span className="block h-0.5 w-full bg-slate-400 dark:bg-slate-500" />
      {/* Keeps the line in the middle of the boxes. */}
      {label && <span className={`invisible px-1 text-center ${muted}`}>{label}</span>}
    </span>
  );
}

/** One thing a firewall lets through: who opens it, on which port, and what for. */
function Way({
  from,
  to,
  port,
  what,
  back = false,
}: {
  from: string;
  to: string;
  port: string;
  what: string;
  /** The right side opens it. */
  back?: boolean;
}) {
  const t = useT().service.deploy.guide.address;
  const Arrow = back ? ArrowLeft : ArrowRight;
  return (
    <li className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,26rem)_1fr]">
      <span className="sr-only">
        {back ? t.fromTo(to, from) : t.fromTo(from, to)}: {port}. {what}
      </span>
      <span aria-hidden className="grid grid-cols-[6.5rem_1fr_6.5rem] items-center gap-2">
        <span className="font-medium">{from}</span>
        <span className="flex items-center text-accent-700 dark:text-accent-400">
          {back && <Arrow className="-mr-1 h-4 w-4 shrink-0" />}
          <span className="h-0.5 min-w-2 flex-1 bg-current" />
          <span className="px-1.5 text-center font-mono text-xs">{port}</span>
          <span className="h-0.5 min-w-2 flex-1 bg-current" />
          {!back && <Arrow className="-ml-1 h-4 w-4 shrink-0" />}
        </span>
        <span className="text-right font-medium sm:text-left">{to}</span>
      </span>
      <span aria-hidden className={muted}>
        {what}
      </span>
    </li>
  );
}
