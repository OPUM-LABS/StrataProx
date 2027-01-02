// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import {
  letsIn,
  mayApply,
  type Deployment,
  type DeployRun,
  type DeployServer,
} from './serviceTypes.ts';

/**
 * Servers that are planned alike are set up alike: once the first one is through, the others get
 * the same script with the same answers, without anybody clicking through it again. Only the
 * questions below are answered; anything else waits for the person, and a problem stops it. Pure.
 */

export const SAME_QUESTIONS = ['updates', 'names', 'network', 'restart'] as const;
export type SameQuestion = (typeof SAME_QUESTIONS)[number];
export type SameAnswers = Partial<Record<SameQuestion, boolean>>;

/** Which of the questions this is, in either language; null = none a person need not see. */
export function sameQuestion(text: string): SameQuestion | null {
  for (const { engine } of Object.values(MESSAGES)) {
    const { askUpgrade, askPin, askReload, askReboot } = engine.script.msg;
    const texts = { updates: askUpgrade, names: askPin, network: askReload, restart: askReboot };
    for (const id of SAME_QUESTIONS) {
      const parts = texts[id].split('%s').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      if (new RegExp(`^${parts.join('.+')}(?: \\[[^\\]]*\\])?$`).test(text.trim())) return id;
    }
  }
  return null;
}

export type SameStep =
  | { do: 'dry' | 'apply' }
  | { do: 'answer'; id: number; yes: boolean }
  /** Something runs, or the person is asked. */
  | { do: 'wait' }
  /** Set up, or not without a person. */
  | { do: 'done' | 'stop' };

/** What comes next on this server. `stage` is where the page has it; `reading`: a read is due. */
export function sameStep(
  s: DeployServer,
  all: readonly DeployRun[],
  stage: string,
  reading: boolean,
  answers: SameAnswers,
): SameStep {
  const runs = all.filter((r) => r.server === s.index);
  if (stage !== 'setup') return { do: stage === 'connect' ? 'stop' : 'done' };
  if (!letsIn(s, runs)) return { do: 'stop' };
  const last = runs[0];
  if (last && !last.end) {
    const q = last.step === 'setup' && !last.waiting ? last.question : null;
    const known = q?.kind === 'confirm' ? sameQuestion(q.text) : null;
    const yes = known === null ? undefined : answers[known];
    return q && yes !== undefined ? { do: 'answer', id: q.id, yes } : { do: 'wait' };
  }
  if (reading) return { do: 'wait' };
  const setup = runs.find((r) => r.step === 'setup');
  if (!setup) return { do: 'dry' };
  if (setup.result !== 'ok' || (setup.problems ?? 0) > 0) return { do: 'stop' };
  if (mayApply([...runs], s.index, 'setup')) return { do: 'apply' };
  // After a restart its card looks by itself whether anything is left.
  return { do: setup.reboot ? 'wait' : 'dry' };
}

/** The page answers this itself in a moment: nobody has to be called for it. */
export const answersItself = (r: DeployRun, going: readonly number[], a: SameAnswers): boolean => {
  if (!going.includes(r.server) || r.end || r.waiting || r.question?.kind !== 'confirm')
    return false;
  const known = sameQuestion(r.question.text);
  return r.step === 'setup' && known !== null && a[known] !== undefined;
};

/** The servers that can follow: one is set up from here, and these have not been changed yet. */
export function canFollow(
  { servers, runs }: Pick<Deployment, 'servers' | 'runs'>,
  stages: readonly string[],
  answers: SameAnswers,
): DeployServer[] {
  if (Object.keys(answers).length === 0) return [];
  const changed = (s: DeployServer) =>
    runs.some((r) => r.server === s.index && r.step === 'setup' && r.apply);
  const through = servers.some(
    (s, i) => stages[i] !== 'connect' && stages[i] !== 'setup' && changed(s),
  );
  if (!through) return [];
  return servers.filter((s, i) => stages[i] === 'setup' && !changed(s) && letsIn(s, [...runs]));
}
