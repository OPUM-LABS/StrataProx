import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * What more than one page or paper tells is worked out in one place. Most of what testers found in
 * round 28 were two places that worked out the same thing, one of them with a little less of what is
 * known. Whoever needs such a fact asks the function named here; a new one that two places tell goes
 * on this list.
 */
const ONE_PLACE: { what: string; raw: RegExp; ask: string; allowed: string[] }[] = [
  {
    what: 'the design check of a project',
    raw: /(?<![\w.])evaluate\(/,
    ask: 'checkOf or checkOfRunning (engine/designCheck.ts), on a page useEvaluation',
    allowed: [
      'engine/designCheck.ts',
      'engine/rulesEngine.ts',
      // Two designs beside each other, without what was accepted or read.
      'engine/changePlan.ts',
      'model/samples.ts',
    ],
  },
  {
    what: 'which warnings somebody has to do something about',
    raw: /status === 'open' && (?:\w+\.live && )?\w+\.severity !== 'info'/,
    ask: 'isOpenWarning (engine/designCheck.ts)',
    allowed: ['engine/designCheck.ts'],
  },
  {
    what: 'the tasks and when they are due',
    raw: /(?<![\w.])routinesOf\(/,
    ask: 'tasksOf and neverDone (lib/routines.ts), on a page useTasksOf or useRoutines',
    allowed: ['lib/routines.ts'],
  },
  {
    what: 'the clock of a paper',
    raw: /Date\.now\(\)/,
    ask: 'the `now` of its context (engine/report/context.ts)',
    allowed: [
      ...everyFile().filter((f) => !f.startsWith('engine/report/')),
      // Only where a paper begins.
      'engine/report/build.ts',
    ],
  },
  {
    what: 'the guests on a bridge that no server has',
    raw: /function guestsOn\w*\(\s*\{?\s*(?:project|servers)/,
    ask: 'guestsOnBridge (engine/onServers.ts)',
    allowed: ['engine/onServers.ts'],
  },
];

function everyFile(dir = 'src', under = ''): string[] {
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap((e) => {
    const at = under ? `${under}/${e.name}` : e.name;
    return e.isDirectory() ? everyFile(dir, at) : /\.tsx?$/.test(e.name) ? [at] : [];
  });
}

describe('one place knows', () => {
  const files = everyFile().map((f) => ({ f, text: readFileSync(join('src', f), 'utf8') }));
  for (const { what, raw, ask, allowed } of ONE_PLACE)
    it(what, () => {
      const others = files.filter((x) => !allowed.includes(x.f) && raw.test(x.text)).map((x) => x.f); // prettier-ignore
      expect(others, `ask ${ask}`).toEqual([]);
    });
});
