// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useProject } from '../../store/projectStore.ts';
import { isInUse } from '../../lib/inUse.ts';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { endLookAhead, useLookAhead } from '../../lib/lookAhead.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { openItemText, type OpenItem } from '../../engine/openItems.ts';
import { goToOpenItem } from '../wizard/goToOpenItem.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';

/** How many are named at once; the others open with a click. */
const SHOWN = 4;

/** What the design still lacks, one line each. */
export function OpenDesignList() {
  const t = useT();
  const all = useOpenItems();
  // What somebody did not know yet was put off until now: so it comes first.
  const put = (i: OpenItem) => i.kind === 'confirm' && i.later === true;
  const open = [...all.filter(put), ...all.filter((i) => !put(i))];
  const line = (i: OpenItem) => {
    const { title } = openItemText(i, t);
    return (
      <li key={`${i.step} ${title}`}>
        <button
          type="button"
          onClick={() => goToOpenItem(i)}
          className="cursor-pointer text-left underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400"
        >
          {t.common.steps[i.step].title}: {title}
        </button>
      </li>
    );
  };
  // At least those are all named.
  const shown = Math.max(SHOWN, all.filter(put).length);
  return (
    <>
      <ul className="list-disc pl-4">{open.slice(0, shown).map(line)}</ul>
      {open.length > shown && (
        <details>
          <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-accent-500">
            {t.output.view.unfinished.more(open.length - shown)}
          </summary>
          <ul className="list-disc pl-4">{open.slice(shown).map(line)}</ul>
        </details>
      )}
    </>
  );
}

/** Above the plan while the design is not finished: what is set up now would have to change. */
export function DesignUnfinished({
  short = false,
  late = false,
}: {
  /** The Overview has all of it. */
  short?: boolean;
  /** Something is set up already: too late to say that the design comes first. */
  late?: boolean;
}) {
  const t = useT();
  const u = t.output.view.unfinished;
  const open = useOpenItems();
  if (open.length === 0) return null;
  if (short)
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-amber-800 dark:text-amber-300">
          {u.title(open.length)}
        </span>
        <button
          type="button"
          onClick={() => goToOpenItem(open[0]!)}
          className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {u.go}
        </button>
      </p>
    );
  return (
    <Banner tone="warning" title={late ? u.late(open.length) : u.title(open.length)}>
      <p>{late ? u.lateText : u.text}</p>
      <div className="mt-1">
        <OpenDesignList />
      </div>
      <Button
        className="mt-2"
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => goToOpenItem(open[0]!)}
      >
        {u.go}
      </Button>
    </Banner>
  );
}

/** At the bottom of the window after a link in the design led here: the way back. */
export function LookAheadBar() {
  const t = useT();
  const l = t.output.view.lookAhead;
  const from = useLookAhead();
  /** Set up already: nothing to wait for, only the way back. */
  const over = useProject(isInUse);
  if (!from) return null;
  return (
    <div
      data-bottom-bar
      className="sticky bottom-4 z-20 rounded-lg bg-white shadow-lg dark:bg-slate-900 print:hidden"
    >
      <Banner tone="info" title={over ? l.over : l.title} onDismiss={endLookAhead}>
        {!over && <p>{l.text}</p>}
        <Button
          variant="primary"
          className="mt-2"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
          onClick={() => goToField(from.step, from.field)}
        >
          {l.back(t.common.steps[from.step].title)}
        </Button>
      </Banner>
    </div>
  );
}
