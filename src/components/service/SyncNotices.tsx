// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { noticeText } from '../../lib/noticeText.ts';
import { useState } from 'react';
import { whatChanged, pathLabel, valueText } from '../../engine/whatChanged.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { withMine, type Clash } from '../../lib/mergeProjects.ts';
import { stepOfSetting, viaOf } from '../../lib/designSteps.ts';
import type { ProjectData } from '../../model/schema.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import type { SyncNotice } from '../../store/projectSync.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { useShown } from '../backup/useShown.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

const SHOWN = 6;
const link =
  'cursor-pointer font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500';

/** What others did to the projects here; it stays in view until it is read. */
export function SyncNotices({ notices }: { notices: readonly SyncNotice[] }) {
  const t = useT().projects.sync;
  if (notices.length === 0) return null;
  const own = ['theirs', 'merged', 'notSaved'];
  const old = notices.filter((n) => !own.includes(n.kind));
  return (
    // Beside the page, not above it: nothing somebody is about to click moves away.
    <div className="fixed right-4 bottom-4 z-30 flex max-h-[60vh] w-[26rem] max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto rounded-md bg-slate-50 shadow-lg max-lg:bottom-20 print:hidden dark:bg-slate-950">
      {old.length > 0 && (
        <Banner
          tone="info"
          title={
            old.some((n) => n.kind === 'otherIn')
              ? t.otherInTitle
              : old.every((n) => n.kind === 'waits')
                ? t.waitsTitle
                : t.noticeTitle
          }
          onDismiss={() => serviceProjects()?.dismissNotices((n) => old.includes(n))}
        >
          {old.map((n, i) => (
            <p key={i}>{noticeText(t, n)}</p>
          ))}
        </Banner>
      )}
      {notices
        .filter((n) => !old.includes(n))
        .map((n) =>
          n.kind === 'notSaved' ? (
            <NotSaved key={`${n.kind} ${n.id}`} notice={n} />
          ) : (
            <Changes key={`${n.kind} ${n.id}`} notice={n} />
          ),
        )}
    </div>
  );
}

/** The texts somebody wrote, wherever they stand. */
function textsIn(a: unknown, b: unknown): string[] {
  if (a === b) return [];
  if (typeof b === 'string') return b.length > 12 ? [b] : [];
  if (typeof b !== 'object' || b === null) return [];
  return Object.entries(b).flatMap(([k, v]) =>
    k === 'updatedAt' ? [] : textsIn((a as Record<string, unknown> | undefined)?.[k], v),
  );
}

/** What was typed when the right to edit went: to copy it, as it is saved nowhere. */
function NotSaved({ notice: n }: { notice: SyncNotice }) {
  const t = useT();
  const s = t.projects.sync;
  const all = whatChanged(n.before!, n.after!, t);
  if (all.length === 0) return null;
  return (
    <Banner
      tone="warning"
      title={s.notSaved(n.name)}
      onDismiss={() => serviceProjects()?.dismissNotices((x) => x === n)}
    >
      <p>{all.map((c) => (c.to ? `${c.label}: ${c.to}` : c.label)).join(' · ')}</p>
      {textsIn(n.before, n.after).map((text, i) => (
        <textarea
          key={i}
          readOnly
          rows={4}
          value={text}
          aria-label={s.notSavedText}
          className="mt-2 w-full rounded-sm border border-current bg-transparent p-2 font-mono text-[13px]"
        />
      ))}
    </Banner>
  );
}

function Changes({ notice: n }: { notice: SyncNotice }) {
  const t = useT();
  const s = t.projects.sync;
  const w = t.projects.whatChanged;
  const who = n.by || s.somebody;
  const shown = useShown();
  const [taken, setTaken] = useState<Clash[]>([]);
  const steps = [...(n.earlier ?? []), ...(n.before && n.after ? [n as Required<typeof n>] : [])];
  // Of one thing changed twice, only what it is now.
  const all = steps
    .map((x) => whatChanged(x.before, x.after, t))
    .reduceRight((late, early) => {
      const known = new Set(late.map((c) => c.label));
      return [...early.filter((c) => !known.has(c.label)), ...late];
    }, []);
  const clashes = n.clashes ?? [];
  // What both changed stands below, with its answer.
  const twice = new Set(
    clashes.map((c) => `${pathLabel(c.path, t).label} ${valueText(c.theirs, t)}`),
  );
  const alone = all.filter((c) => !twice.has(`${c.label} ${c.to}`));
  const more = [
    ...(n.renumbered ?? []).map((x) => s.renumbered(x.name, x.from, x.to)),
    ...(n.lost?.length ? [s.lost(n.lost.join(', '), who)] : []),
  ];
  if (all.length === 0 && clashes.length === 0 && more.length === 0) return null;
  const take = (c: Clash) => {
    const now: ProjectData | null = projectLibrary().read(n.id!);
    const next = now && withMine(now, c);
    if (!next) return;
    next.config.meta.updatedAt = new Date().toISOString();
    projectLibrary().put(n.id!, next);
    serviceProjects()?.answered(n.id!, c);
    setTaken([...taken, c]);
  };
  return (
    <Banner
      tone={clashes.length + (n.lost?.length ?? 0) > 0 ? 'warning' : 'info'}
      title={
        n.back
          ? s.wentBack(who, shown.at(n.back))
          : n.kind !== 'merged'
            ? s.theirs(who)
            : clashes.length + (n.lost?.length ?? 0) > 0
              ? s.atOnce(who, n.name)
              : s.merged(who, n.name)
      }
      onDismiss={() => {
        // Nobody answered what was theirs: with the notice it is gone everywhere.
        const mine = clashes.filter((c) => !taken.includes(c)).map((c) => `• ${pathLabel(c.path, t).label}: ${valueText(c.mine, t)}`); // prettier-ignore
        if (mine.length > 0 && !window.confirm([s.dropMine, ...mine].join('\n'))) return;
        serviceProjects()?.dismissNotices((x) => x === n);
      }}
    >
      <p>
        {alone.slice(0, SHOWN).map((c, i) => (
          <span key={i}>
            {i > 0 && ' · '}
            {c.field ? (
              <button
                type="button"
                className={link}
                onClick={() =>
                  goToField(stepOfSetting(c.field!), c.field!, viaOf(c.field!), c.server)
                }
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
      {more.map((x) => (
        <p key={x} className="mt-1">
          {x}
        </p>
      ))}
      {clashes.length > 0 && (
        <>
          <p className="mt-2 font-medium">{s.clash(who)}</p>
          <ul className="mt-1 flex flex-col gap-1.5">
            {clashes.slice(-SHOWN).map((c) => (
              <li key={c.path.join('/')} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  {c.theirs === undefined
                    ? s.removed(pathLabel(c.path, t).label, valueText(c.mine, t), who)
                    : s.clashLine(
                        pathLabel(c.path, t).label,
                        valueText(c.theirs, t),
                        valueText(c.mine, t),
                      )}
                </span>
                {taken.includes(c) ? (
                  <span role="status">{s.tookMine}</span>
                ) : (
                  <Button onClick={() => take(c)}>{s.takeMine}</Button>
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
