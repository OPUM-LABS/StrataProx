import { useProject } from '../../store/projectStore.ts';
import { isInUse } from '../../lib/inUse.ts';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { endLookAhead, useLookAhead } from '../../lib/lookAhead.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { openItemText } from '../../engine/openItems.ts';
import { goToOpenItem } from '../wizard/goToOpenItem.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';

/** How many are named; the design has them all. */
const SHOWN = 4;

/** What the design still lacks, one line each. */
export function OpenDesignList() {
  const t = useT();
  const open = useOpenItems();
  return (
    <ul className="list-disc pl-4">
      {open.slice(0, SHOWN).map((i) => {
        const { title } = openItemText(i, t);
        return (
          <li key={`${i.step} ${title}`}>
            {t.common.steps[i.step].title}: {title}
          </li>
        );
      })}
      {open.length > SHOWN && <li>{t.output.view.unfinished.more(open.length - SHOWN)}</li>}
    </ul>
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
