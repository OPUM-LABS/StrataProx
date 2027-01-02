// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { toHash } from '../../lib/hashNav.ts';
import { useDraft } from '../../store/useDraft.ts';
import { recordedBy, rememberRecordedBy } from '../../lib/recordedBy.ts';
import { Banner } from '../ui/Banner.tsx';
import { neverOff } from '../../lib/neverOff.ts';
import { RESTORE_TEST } from '../../engine/asRead.ts';
import { useState } from 'react';
import { isBuilt } from '../../engine/changePicture.ts';
import { isDone, type PlanStep } from '../../engine/deploymentPlan.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import type { TestResult } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { StepCommands } from '../ui/StepCommands.tsx';

/** The tests of the Verify stage, one at a time, each with what came out. */
export function TestRuns({
  steps,
  inside = false,
}: {
  steps: PlanStep[];
  /** On the page of the handover, whose list says what they are for. */
  inside?: boolean;
}) {
  const t = useT().output.view.tests;
  const dates = useDateLocale();
  const ticks = useProject((s) => s.checklistState);
  const results = useProject((s) => s.testResults) ?? {};
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  if (steps.length === 0) return null;
  const passed = (s: PlanStep) => isDone(ticks, s.key);
  const failed = (s: PlanStep) => !passed(s) && results[s.key]?.result === 'failed';
  const skipped = (s: PlanStep) => !passed(s) && results[s.key]?.result === 'skipped';
  const open = steps.filter((s) => !passed(s));
  // What did not go well first: each test wants everything back to normal.
  const next = open.find(failed) ?? open.find((s) => !skipped(s));
  const bad = steps.filter(failed).length;
  const ready = isBuilt(config, servers, ticks) || open.length < steps.length;
  const list = steps.map((s, i) => {
    const r = results[s.key];
    const on = r && new Date(r.at).toLocaleDateString(dates, { dateStyle: 'medium' });
    return (
      <GuidePart
        key={s.key}
        id={s.key}
        label={String(i + 1)}
        title={s.title}
        state={passed(s) ? 'done' : s === next ? 'now' : failed(s) || skipped(s) ? 'open' : 'later'}
        startsOpen={s === next}
        note={
          passed(s)
            ? r?.result === 'passed'
              ? t.passedOn(on!)
              : t.ticked
            : skipped(s)
              ? t.skippedOn(on!)
              : failed(s)
                ? t.failedOn(on!)
                : undefined
        }
      >
        <TestRun step={s} result={r} passed={passed(s)} />
      </GuidePart>
    );
  });
  if (inside) return <div className="flex flex-col gap-3">{list}</div>;
  return (
    <FormSection
      id="plan-tests"
      title={t.title}
      description={t.text}
      locked={ready ? undefined : t.notYet}
      done={open.length === 0}
      aside={
        <span>
          {t.count(steps.length - open.length, steps.length)}
          {bad > 0 && ` · ${t.failed(bad)}`}
        </span>
      }
    >
      {list}
    </FormSection>
  );
}

function TestRun({
  step,
  result,
  passed,
}: {
  step: PlanStep;
  result: TestResult | undefined;
  passed: boolean;
}) {
  const { output, guided } = useT();
  const t = output.view.tests;
  const record = useProject((s) => s.recordTest);
  const clear = useProject((s) => s.clearTest);
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const odd = result && neverOff(step.key, result.at, config, servers);
  const [note, setNote, saved] = useDraft(`test ${step.key}`, result?.note ?? '');
  const [who, setWho] = useState(() => result?.who ?? recordedBy());
  const say = (what: TestResult['result']) => {
    rememberRecordedBy(who.trim());
    record(step.key, what, note, { who });
    saved();
  };
  /** Of a restore StrataProx knows by itself: said by hand, it has to be said which one. */
  const restored = useProject((s) => (s.restoreTests?.done.length ?? 0) > 0);
  const pass = () => {
    if (step.key === RESTORE_TEST && !restored && note.trim() === '') return window.alert(t.whichRestore); // prettier-ignore
    say('passed');
  };
  const part = (title: string, text: string) => (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <p className="text-sm">
        <InlineCode text={text} />
      </p>
    </div>
  );
  return (
    <>
      {step.test ? (
        <>
          {part(t.action, step.test.action)}
          {part(t.expect, step.test.expect)}
        </>
      ) : (
        <p className="text-sm">
          <InlineCode text={step.detail} />
        </p>
      )}
      {step.key === RESTORE_TEST && (
        <a
          href={toHash({ view: 'restore-test' })}
          className="w-fit text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
        >
          {guided.restore.start}
        </a>
      )}
      {step.commands && (
        <div>
          <h4 className="text-sm font-semibold">{t.watch}</h4>
          <StepCommands text={step.commands} />
        </div>
      )}
      {step.test && part(t.recover, step.test.recover)}
      {passed && odd && <Banner tone="warning" title={t.neverOff(odd.host, odd.days)} />}
      {!passed && result && <p className="text-sm font-medium">{t.again}</p>}
      <Field label={t.note} hint={t.noteHint}>
        {(id, hint) => (
          <textarea
            id={id}
            aria-describedby={hint}
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            // A note added later belongs to the result that is there.
            onBlur={() =>
              result &&
              note.trim() !== result.note &&
              record(step.key, result.result, note, { at: result.at, who })
            }
            className={inputClass}
          />
        )}
      </Field>
      <Field label={t.who}>
        {(id) => (
          <input
            id={id}
            value={who}
            maxLength={80}
            onChange={(e) => setWho(e.target.value)}
            onBlur={() => result && who.trim() !== (result.who ?? '') && record(step.key, result.result, note, { at: result.at, who })} // prettier-ignore
            className={`${inputClass} max-w-64`}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        {!passed && (
          <>
            <Button variant="primary" onClick={pass}>
              {t.pass}
            </Button>
            <Button onClick={() => say('failed')}>{t.fail}</Button>
            <Button disabled={note.trim() === ''} onClick={() => say('skipped')}>
              {t.skip}
            </Button>
            {note.trim() === '' ? (
              <p className="basis-full text-[13px] text-slate-600 dark:text-slate-400">
                {t.skipWhy}
              </p>
            ) : (
              !result && <p className="basis-full text-[13px] font-medium">{t.notKept}</p>
            )}
          </>
        )}
        {(passed || result) && (
          <Button
            variant="ghost"
            onClick={() => {
              setNote('');
              clear(step.key);
            }}
          >
            {t.clear}
          </Button>
        )}
      </div>
    </>
  );
}
