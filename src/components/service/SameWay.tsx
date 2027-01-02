// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef, useState } from 'react';
import { useLocale, useT } from '../../i18n/index.ts';
import { canFollow, SAME_QUESTIONS, sameStep, type SameAnswers } from '../../lib/sameWay.ts';
import { answerQuestion, runStep } from '../../lib/serviceApi.ts';
import type { Deployment } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/**
 * One server is set up: the others that are planned alike get the same, with the same answers.
 * The page starts the scripts, so it has to stay open; closed, everything can go on by hand.
 */
export function SameWay({
  state,
  stages,
  reading,
  answers,
  going,
  onGoing: setGoing,
  text,
  act,
}: {
  state: Deployment;
  /** Where each server stands, in their order. */
  stages: readonly string[];
  /** Servers whose read is due or runs. */
  reading: readonly number[];
  answers: SameAnswers;
  /** Servers it sets up now, by their number. */
  going: readonly number[];
  onGoing: (going: readonly number[]) => void;
  /** The project as it is now, once what was read is in it. */
  text: () => Promise<string>;
  act: (what: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().service.deploy.same;
  const locale = useLocale();
  const [stopped, setStopped] = useState<number[]>([]);
  /** What was started or answered already: the state that shows it comes a moment later. */
  const sent = useRef(new Set<string>());
  const follow = canFollow(state, stages, answers);
  const names = (list: readonly number[]) =>
    state.servers
      .filter((s) => list.includes(s.index))
      .map((s) => s.hostname)
      .join(', ');

  const steps = going
    .filter((g) => !stopped.includes(g))
    .flatMap((index) => {
      const i = state.servers.findIndex((s) => s.index === index);
      const s = state.servers[i];
      return s ? [{ index, next: sameStep(s, state.runs, stages[i]!, reading.includes(index), answers) }] : []; // prettier-ignore
    });
  const over = steps.filter((x) => x.next.do === 'done' || x.next.do === 'stop');
  const active = going.filter((g) => !stopped.includes(g) && !over.some((x) => x.index === g));
  const failed = [...stopped, ...over.filter((x) => x.next.do === 'stop').map((x) => x.index)];
  // Once it has stopped at a server, somebody goes on there by hand: a dry run they make is no sign to go
  // on with the real script behind it (round 32).
  const halted = over.filter((x) => x.next.do === 'stop').map((x) => x.index);
  if (halted.length > 0) setStopped([...stopped, ...halted]);
  const now = JSON.stringify(steps);
  useEffect(() => {
    if (!state.open) return;
    for (const { index, next } of JSON.parse(now) as typeof steps) {
      const newest = state.runs.find((r) => r.server === index)?.n ?? 0;
      const key = `${index} ${newest} ${next.do} ${next.do === 'answer' ? next.id : ''}`;
      if (next.do === 'wait' || next.do === 'done' || next.do === 'stop' || sent.current.has(key))
        continue;
      sent.current.add(key);
      void act(async () => {
        if (next.do === 'answer') await answerQuestion(index, next.id, next.yes ? 'y' : 'n');
        else await runStep(index, 'setup', await text(), locale, next.do === 'apply');
      });
    }
  }, [now, state.open, state.runs, act, text, locale]);

  if (active.length > 0)
    return (
      <Banner tone="info" title={t.going(names(active))}>
        <p>{t.goingText}</p>
        <Button
          className="mt-2"
          onClick={() => {
            setStopped([]);
            setGoing([]);
          }}
        >
          {t.byHand}
        </Button>
      </Banner>
    );
  if (failed.length > 0)
    return (
      <Banner tone="warning" title={t.stopped(names(failed))} onDismiss={() => setGoing([])}>
        <p>{t.stoppedText}</p>
      </Banner>
    );
  if (follow.length === 0 || !state.open) return null;
  const said = SAME_QUESTIONS.flatMap((q) =>
    answers[q] === undefined ? [] : [`${t.questions[q]}: ${answers[q] ? t.yes : t.no}`],
  );
  const hosts = names(follow.map((s) => s.index));
  return (
    <div
      data-guide="same"
      className="scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+4rem)]"
    >
      <Banner tone="success" title={t.title(hosts)}>
        <p>{t.text}</p>
        <ul className="mt-1 list-disc pl-5">
          {said.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <Button
          className="mt-2"
          variant="primary"
          onClick={() => {
            setStopped([]);
            setGoing(follow.map((s) => s.index));
          }}
        >
          {t.button(hosts)}
        </Button>
      </Banner>
    </div>
  );
}
