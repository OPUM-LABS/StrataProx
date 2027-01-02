// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CodeBlock } from '../ui/CodeBlock.tsx';
import { OffNote } from './OffNote.tsx';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { toHash } from '../../lib/hashNav.ts';
import { goToElement } from '../../lib/focusField.ts';
import { useShallow } from 'zustand/react/shallow';
import { useEffect } from 'react';
import { healthLines } from '../../engine/changeChecks.ts';
import { nodeInfo } from '../../engine/networkRenderer.ts';
import { Redo2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { ChangeSchema, lastFinished, type Repair } from '../../model/schema.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { lookOf, useChangeNews, type GoesOn } from '../../store/changeNews.ts';
import type { LibraryResult } from '../../store/projectLibrary.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { EditableName } from '../wizard/EditableName.tsx';
import { OpenChange } from './OpenChange.tsx';
import { PreparedView } from './PreparedView.tsx';
import { FailedMeanwhile, MeanwhileChanges, StartChange } from './StartChange.tsx';

const parseChangeName = zodParser(ChangeSchema.shape.name);

interface ChangeViewProps {
  onEditTarget: () => void;
  onDone: (result: LibraryResult) => void;
  /** What failed, from a failure simulation's link: preselected in the start form. */
  repair?: Repair;
  /** The server somebody wants to take out, from its bin in the design. */
  removing?: number | undefined;
}

const NONE: string[] = [];

/**
 * A change to the running cluster (PLAN.md v1.8 item 4): start one, see what the target
 * changes and the plan from Before to After, and finish or cancel it.
 */
export function ChangeView({ onEditTarget, onDone, repair, removing }: ChangeViewProps) {
  const change = useProject((s) => s.change);
  const rename = useProject((s) => s.nameChange);
  const canEdit = useMayEdit();
  const t = useT();
  const c = t.projects.change;
  // By its own number: two projects from one file were made at the same time.
  const of = useLibraryIndex().activeId;
  const news = useChangeNews();
  // Of this project only, and only until the next change is under way.
  const finished = news.finished?.of === of && (!change || change.name === news.finished.next?.name) ? news.finished : null; // prettier-ignore
  const cancelled = news.cancelled?.of === of && (!change || change.name === news.cancelled.next?.name) ? news.cancelled : null; // prettier-ignore
  /** Finished without some of the disks for Ceph: the page with the step for them. */
  const lacks = useProject(useShallow((s) => (finished ? healthLines(s.config, s.servers, 'en', { daily: true }).flatMap((l) => (l.help === 'osdsMissing' && l.host ? [l.host] : [])) : NONE))); // prettier-ignore
  /** The new server is in; the old one can leave. */
  const next = useProject((s) => lastFinished(s.history)?.then);
  /** What of a cancelled change is still on the servers, and what takes it back. */
  const left = useProject((s) => (cancelled ? s.history?.findLast((h) => h.startedAt === cancelled.project.change?.startedAt && h.left !== undefined) : undefined)); // prettier-ignore
  // Only while something waits to be brought back: the whole project is compared.
  const look = useProject((s) => (cancelled ? lookOf(pickProjectData(s)) : ''));
  const load = useProject((s) => s.loadProject);
  const preparing = useProject((s) => s.preparing?.id);
  const kind = repair?.kind;
  const at = repair?.node;
  // A link to one repair shows that card, not the top of a long page (round 31).
  useEffect(() => {
    if (kind) goToElement(window.location.hash, [`[data-change-card="${kind}"]`]);
  }, [kind, at]);
  // What a link names comes before the open change, unless that is its repair already.
  const failed = change && repair && !(change.repair?.kind === repair.kind && change.repair.node === repair.node) ? repair : undefined; // prettier-ignore
  if (preparing) return <PreparedView key={preparing} onEditTarget={onEditTarget} />;

  return (
    <div className="flex w-full flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
          {change ? c.title : t.app.topBar.change}
        </p>
        {change && canEdit ? (
          <h1 className="mt-1">
            <EditableName
              name={change.name}
              value={change.name}
              parse={parseChangeName}
              onCommit={rename}
              label={c.changeName}
              plain
              className="text-2xl font-semibold tracking-tight"
            />
          </h1>
        ) : (
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {change ? change.name : c.title}
          </h1>
        )}
        {!change && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{c.intro}</p>}
      </header>
      <OffNote />
      {finished && (
        <Banner
          tone="success"
          title={c.finished(finished.name)}
          onDismiss={() => news.set({ finished: null })}
        >
          <NowOn next={finished.next} />
          {lacks.length > 0 && (
            <>
              <p>{t.ceph.missing.text}</p>
              <Button
                className="mt-1"
                onClick={() =>
                  goToElement(toHash({ view: 'ceph' }), [
                    `[data-section="ceph-missing-${lacks[0]}"]`,
                  ])
                }
              >
                {/* prettier-ignore */}
                {t.ceph.missing.title(lacks.join(', '))}
              </Button>
            </>
          )}
        </Banner>
      )}
      {/* Not over a new one of the same name: that one is meant. */}
      {cancelled &&
        change?.startedAt !== cancelled.project.change!.startedAt &&
        change?.name !== cancelled.project.change!.name && (
          <Banner
            tone="info"
            title={c.cancelled(cancelled.project.change!.name)}
            onDismiss={() => news.set({ cancelled: null })}
          >
            <NowOn next={cancelled.next} />
            {left?.undo && left.undo.length > 0 && (
              <>
                <p>{c.history.undoNow}</p>
                <CodeBlock title={c.history.undo} code={left.undo.join('\n')} />
              </>
            )}
            {/* Only while nothing else was changed: it would be lost. */}
            {cancelled.after === look ? (
              <Button
                className="mt-1"
                icon={<Redo2 className="h-4 w-4" aria-hidden />}
                onClick={() => {
                  load(cancelled.project);
                  news.set({ cancelled: null });
                }}
              >
                {c.bringBack}
              </Button>
            ) : (
              <p>{c.tooLate}</p>
            )}
          </Banner>
        )}
      {!change && next && <SwapNext node={next.remove} />}
      {change && failed && (
        <FailedMeanwhile key={`${failed.kind}-${failed.node}`} change={change} initial={failed} />
      )}
      {change ? (
        <OpenChange
          key={change.startedAt}
          change={change}
          onEditTarget={onEditTarget}
          onFinished={onDone}
        />
      ) : (
        <StartChange
          key={repair ? `${repair.kind}-${repair.node}` : `plan-${removing ?? ''}`}
          initial={repair}
          removing={removing}
          onEditTarget={onEditTarget}
        />
      )}
      {change && !failed && <FailedMeanwhile change={change} />}
      {change && <MeanwhileChanges name={change.name} />}
    </div>
  );
}

/** The change that waited goes on, and what of it has to be looked at again. */
function NowOn({ next }: { next: GoesOn | null }) {
  const c = useT().projects.change.paused;
  const ticks = useProject((s) => s.checklistState);
  if (!next) return null;
  const again = next.again.filter((s) => ticks[s.key] !== true);
  return (
    <>
      <p>{again.length > 0 ? c.backAgain(next.name) : c.back(next.name)}</p>
      {again.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {again.map((s) => (
            <li key={s.key}>{s.title}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The second half of a swap: the server that was replaced leaves. */
function SwapNext({ node }: { node: number }) {
  const c = useT().projects.change;
  const config = useProject((s) => s.config);
  const remove = useProject((s) => s.startRemoval);
  if (node > config.cluster.nodeCount) return null;
  const host = nodeInfo(config, node).hostname;
  return (
    <Banner tone="info" title={c.swapNext(host)}>
      <p>{c.swapNextText}</p>
      <Button
        className="mt-2"
        variant="primary"
        onClick={() => {
          remove(c.quickName['remove-server'](host), node);
          window.scrollTo({ top: 0 });
        }}
      >
        {c.quickName['remove-server'](host)}
      </Button>
    </Banner>
  );
}
