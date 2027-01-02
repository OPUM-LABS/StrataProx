// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleArrowUp, CircleCheck, CircleHelp, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { lookForNewer, lookNow, versionState } from '../../lib/versionApi.ts';
import type { VersionState } from '../../lib/versionTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { useAccessError } from './useAccessError.ts';

const muted = 'text-sm text-slate-600 dark:text-slate-400';
/** So many newer versions are named. */
const TOLD = 10;
const DOCKER = 'docker compose pull && docker compose up -d';
/** As in service/DEBIAN.md. */
const DEBIAN = `cd /root && rm -rf strataprox-service
wget -O strataprox-service.tar.gz https://opum-labs.github.io/StrataProx/strataprox-service.tar.gz
tar xzf strataprox-service.tar.gz
bash strataprox-service/install.sh`;

/** Which StrataProx runs here, whether there is a newer one, and how to get it. */
export function VersionSection() {
  const T = useT();
  const t = T.version;
  const why = useAccessError();
  const [state, setState] = useState<VersionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    versionState().then(
      (s) => !gone && setState(s),
      (e: unknown) => !gone && setError(why(e)),
    );
    return () => {
      gone = true;
    };
  }, [why]);
  const act = (work: () => Promise<VersionState>) => {
    setBusy(true);
    work()
      .then(
        (s) => {
          setState(s);
          setError(null);
        },
        (e: unknown) => setError(why(e)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <FormSection id="access-version" title={t.title} description={t.text}>
      {error && <Banner tone="error" title={error} />}
      {state && (
        <>
          <Standing state={state} />
          {state.error && <Banner tone="warning" title={t.failed(state.error)} />}
          <div>
            <Button
              busy={busy}
              disabled={busy}
              icon={<RefreshCw className="h-4 w-4" aria-hidden />}
              onClick={() => act(lookNow)}
            >
              {busy ? t.looking : t.look}
            </Button>
          </div>
          <Toggle
            label={t.daily}
            description={t.dailyText}
            always
            checked={state.on}
            onChange={(on) => act(() => lookForNewer(on))}
          />
          {(state.standing === 'older' || state.standing === 'unlisted') && (
            <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-sm font-semibold">{t.how}</h3>
              <p className="flex flex-wrap items-center gap-3 text-sm">
                {t.howBackup}
                <Button onClick={() => openPage({ view: 'backups' })}>
                  {T.selfBackup.toBackup}
                </Button>
              </p>
              <CodeBlock
                title={state.docker ? t.howDocker : t.howDebian}
                code={state.docker ? DOCKER : DEBIAN}
              />
              <p className={muted}>{t.howAfter}</p>
            </div>
          )}
        </>
      )}
    </FormSection>
  );
}

function Standing({ state }: { state: VersionState }) {
  const t = useT().version;
  const dates = useDateLocale();
  const { build, own, standing, newer, checkedAt } = state;
  const day = (at: string) => new Date(at).toLocaleDateString(dates, { dateStyle: 'medium' });
  const says = t.standing;
  const [Icon, color] =
    standing === 'newest'
      ? [CircleCheck, 'text-emerald-600 dark:text-emerald-400']
      : standing === 'older'
        ? [CircleArrowUp, 'text-amber-600 dark:text-amber-400']
        : [CircleHelp, 'text-slate-500'];
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>
        {build ? (
          <>
            {t.runs}:{' '}
            <span className="font-medium">{own ? t.madeOn(build, day(own.at)) : build}</span>
          </>
        ) : (
          t.noName
        )}
      </p>
      {standing !== 'nameless' && (
        <p className="flex items-start gap-1.5">
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} aria-hidden />
          <span>
            {standing === 'older' ? says.older(newer.length) : says[standing]}
            {checkedAt && (
              <span className="block text-xs text-slate-600 dark:text-slate-400">
                {t.checked(
                  new Date(checkedAt).toLocaleString(dates, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                )}
              </span>
            )}
          </span>
        </p>
      )}
      {standing === 'own' && newer.length > 0 && <p>{says.ownNewer(newer.length)}</p>}
      {newer.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {newer.slice(0, TOLD).map((v) => (
            <li key={v.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
              <span className="min-w-0 flex-1 basis-64" lang="en">
                {v.title}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {v.tag ?? v.id} · {day(v.at)}
              </span>
            </li>
          ))}
          {newer.length > TOLD && (
            <li className="py-1.5 text-slate-600 dark:text-slate-400">
              {t.more(newer.length - TOLD)}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
