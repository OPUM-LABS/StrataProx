// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, ArrowRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { accessState, setSteps, setZone } from '../../lib/accessApi.ts';
import { browserZone, firstSteps, stepsLeft, type FirstStepId } from '../../lib/firstSteps.ts';
import { goToSection } from '../../lib/sections.ts';
import { openPage } from '../../lib/hashNav.ts';
import { hasService } from '../../lib/service.ts';
import type { AccessState } from '../../lib/serviceTypes.ts';
import { toHash } from '../../lib/routes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { StepCircle } from '../ui/StepGuide.tsx';

/** What a new StrataProx itself needs once: at the top of “Settings” until it is done or hidden. */
export function FirstSteps({
  state,
  onChanged,
  onError,
}: {
  state: AccessState;
  onChanged: () => void;
  onError: (e: unknown) => void;
}) {
  const t = useT().service.access.first;
  const steps = firstSteps(state);
  const left = stepsLeft(steps);
  if (steps.length === 0 || left === 0) return null;
  const now = steps.find((s) => !s.done)!.id;
  const here = browserZone();
  const run = (work: Promise<unknown>) => void work.then(onChanged, onError);
  const down = <ArrowDown className="h-4 w-4" aria-hidden />;
  const about: Record<FirstStepId, { title: string; text: ReactNode; go: ReactNode }> = {
    recovery: {
      ...t.recovery,
      go: (
        <Button
          variant={now === 'recovery' ? 'primary' : 'secondary'}
          icon={down}
          onClick={() => goToSection('access-recovery')}
        >
          {t.go}
          <span className="sr-only">: {t.recovery.title}</span>
        </Button>
      ),
    },
    zone: {
      title: t.zone.title,
      text: t.zone.text(state.zone),
      go: (
        <Button
          variant={now === 'zone' ? 'primary' : 'secondary'}
          onClick={() => run(setZone(here))}
        >
          {t.zone.use(here)}
        </Button>
      ),
    },
    backup: {
      ...t.backup,
      go: (
        <span className="flex flex-wrap gap-2">
          <Button
            variant={now === 'backup' ? 'primary' : 'secondary'}
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => openPage({ view: 'backups' })}
          >
            {t.go}
            <span className="sr-only">: {t.backup.title}</span>
          </Button>
          <Button variant="ghost" onClick={() => run(setSteps({ backup: true }))}>
            {t.backup.tick}
          </Button>
        </span>
      ),
    },
    certificate: {
      ...t.certificate,
      go: (
        <Button icon={down} onClick={() => goToSection('access-certificate')}>
          {t.go}
          <span className="sr-only">: {t.certificate.title}</span>
        </Button>
      ),
    },
  };
  return (
    <FormSection
      id="access-first"
      title={t.title}
      description={t.text}
      aside={
        <button
          type="button"
          onClick={() => run(setSteps({ hidden: true }))}
          className="cursor-pointer underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
        >
          {t.hide}
        </button>
      }
    >
      <ol className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {steps.map((s, i) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
          >
            <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
              <StepCircle state={s.done ? 'done' : s.id === now ? 'now' : 'later'}>
                {i + 1}
              </StepCircle>
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {about[s.id].title}
                  {s.optional && (
                    <span className="font-normal text-slate-600 dark:text-slate-400">
                      {' '}
                      ({t.optional})
                    </span>
                  )}
                  {s.done && <span className="sr-only">, {t.done}</span>}
                </p>
                {!s.done && (
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {about[s.id].text}
                  </p>
                )}
              </div>
            </div>
            {!s.done && about[s.id].go}
          </li>
        ))}
      </ol>
    </FormSection>
  );
}

/** On the pages someone sees first: that something is left, and where. Says nothing if it fails. */
export function FirstStepsHint() {
  const t = useT().service.access.first;
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!hasService) return;
    let current = true;
    accessState().then(
      (s) => current && setLeft(stepsLeft(firstSteps(s))),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);
  if (left === 0) return null;
  return (
    <Banner tone="info" title={t.hint(left)}>
      <a
        href={toHash({ view: 'access' })}
        className="inline-flex items-center gap-1 font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
      >
        {t.hintGo}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </a>
    </Banner>
  );
}
