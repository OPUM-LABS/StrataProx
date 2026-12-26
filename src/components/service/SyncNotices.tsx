import { useState } from 'react';
import { whatChanged, pathLabel, valueText } from '../../engine/whatChanged.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { withMine, type Clash } from '../../lib/mergeProjects.ts';
import { stepOfField } from '../../lib/designSteps.ts';
import type { ProjectData } from '../../model/schema.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import type { SyncNotice } from '../../store/projectSync.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

const SHOWN = 6;
const link =
  'cursor-pointer font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500';

/** What others did to the projects here; it stays in view until it is read. */
export function SyncNotices({ notices }: { notices: readonly SyncNotice[] }) {
  const t = useT().projects.sync;
  if (notices.length === 0) return null;
  const old = notices.filter((n) => n.kind !== 'theirs' && n.kind !== 'merged');
  return (
    <div className="sticky top-[calc(var(--header-h,4rem)+var(--guide-h,0px)+0.5rem)] z-[17] flex flex-col gap-2 rounded-md bg-slate-50 print:hidden dark:bg-slate-950">
      {old.length > 0 && (
        <Banner
          tone="info"
          title={t.noticeTitle}
          onDismiss={() => serviceProjects()?.dismissNotices((n) => old.includes(n))}
        >
          {old.map((n, i) => (
            <p key={i}>
              {(t[n.kind as 'conflict'] as (...a: string[]) => string)(n.name, n.variant)}
            </p>
          ))}
        </Banner>
      )}
      {notices
        .filter((n) => !old.includes(n))
        .map((n) => (
          <Changes key={`${n.kind} ${n.id}`} notice={n} />
        ))}
    </div>
  );
}

function Changes({ notice: n }: { notice: SyncNotice }) {
  const t = useT();
  const s = t.projects.sync;
  const w = t.projects.whatChanged;
  const who = n.by || s.somebody;
  const [taken, setTaken] = useState<number[]>([]);
  const all = n.before && n.after ? whatChanged(n.before, n.after, t) : [];
  const clashes = n.clashes ?? [];
  // What both changed stands below, with its answer.
  const twice = new Set(
    clashes.map((c) => `${pathLabel(c.path, t).label} ${valueText(c.theirs, t)}`),
  );
  const alone = all.filter((c) => !twice.has(`${c.label} ${c.to}`));
  if (all.length === 0 && clashes.length === 0) return null;
  const take = (c: Clash, i: number) => {
    const now: ProjectData | null = projectLibrary().read(n.id!);
    const next = now && withMine(now, c);
    if (!next) return;
    next.config.meta.updatedAt = new Date().toISOString();
    projectLibrary().put(n.id!, next);
    setTaken([...taken, i]);
  };
  return (
    <Banner
      tone={clashes.length > 0 ? 'warning' : 'info'}
      title={
        n.kind !== 'merged'
          ? s.theirs(who)
          : clashes.length > 0
            ? s.atOnce(who, n.name)
            : s.merged(who, n.name)
      }
      onDismiss={() => serviceProjects()?.dismissNotices((x) => x === n)}
    >
      <p>
        {alone.slice(0, SHOWN).map((c, i) => (
          <span key={c.label}>
            {i > 0 && ' · '}
            {c.field ? (
              <button
                type="button"
                className={link}
                onClick={() => goToField(stepOfField('cluster', c.field!), c.field!)}
              >
                {c.label}
              </button>
            ) : (
              c.label
            )}
            {c.to && `: ${c.to}`}
          </span>
        ))}
        {alone.length > SHOWN && ` ${w.more(alone.length - SHOWN)}`}
      </p>
      {clashes.length > 0 && (
        <>
          <p className="mt-2 font-medium">{s.clash(who)}</p>
          <ul className="mt-1 flex flex-col gap-1.5">
            {clashes.slice(0, SHOWN).map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {s.clashLine(
                    pathLabel(c.path, t).label,
                    valueText(c.theirs, t),
                    valueText(c.mine, t),
                  )}
                </span>
                {taken.includes(i) ? (
                  <span role="status">{s.tookMine}</span>
                ) : (
                  <Button onClick={() => take(c, i)}>{s.takeMine}</Button>
                )}
              </li>
            ))}
          </ul>
          {clashes.length > SHOWN && <p>{w.more(clashes.length - SHOWN)}</p>}
        </>
      )}
    </Banner>
  );
}
