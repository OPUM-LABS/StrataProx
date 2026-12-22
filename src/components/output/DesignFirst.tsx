import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { endLookAhead, useLookAhead } from '../../lib/lookAhead.ts';
import { useProject } from '../../store/projectStore.ts';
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
export function DesignUnfinished() {
  const t = useT();
  const u = t.output.view.unfinished;
  const mode = useProject((s) => s.config.meta.mode);
  const open = useOpenItems();
  if (open.length === 0) return null;
  return (
    <Banner tone="warning" title={u.title(open.length)}>
      <p>{u.text}</p>
      <div className="mt-1">
        <OpenDesignList />
      </div>
      <Button
        className="mt-2"
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => goToOpenItem(open[0]!, mode)}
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
  const mode = useProject((s) => s.config.meta.mode);
  if (!from) return null;
  return (
    <div className="sticky bottom-4 z-20 rounded-lg bg-white shadow-lg dark:bg-slate-900 print:hidden">
      <Banner tone="info" title={l.title} onDismiss={endLookAhead}>
        <p>{l.text}</p>
        <Button
          variant="primary"
          className="mt-2"
          icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
          onClick={() => goToField(from.step, from.field, mode)}
        >
          {l.back(t.common.steps[from.step].title)}
        </Button>
      </Banner>
    </div>
  );
}
