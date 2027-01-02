// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { offNow } from '../../engine/serverState.ts';
import { MovedUnread } from '../moves/MovedUnread.tsx';
import { WereOn } from './WereOn.tsx';
import { ArrowRight, ChevronRight, ExternalLink, Printer } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { troubleCommands, type TroubleStep } from '../../engine/guestTrouble.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { dataPools } from '../../engine/poolRepair.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { buildReport } from '../../engine/report/build.ts';
import { describedProject } from '../../engine/asBuilt.ts';
import type { Block } from '../../engine/report/model.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import { toHash, type Route, openPage } from '../../lib/hashNav.ts';
import { goToElement } from '../../lib/focusField.ts';
import { goToPart } from '../../lib/places.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { serverUpdates } from '../../engine/updateRound.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { MayRun, RunStep } from '../guided/RunStep.tsx';
import { RoundJobContext, useRoundJob, useRunning } from '../guided/roundJob.ts';
import { Commands } from '../ui/Commands.tsx';
import { MovedHere } from '../moves/MovedHere.tsx';
import { ServiceTrouble } from '../services/ServiceTrouble.tsx';
import { notWell, useServices } from '../services/useServices.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { CommandStep } from './CommandStep.tsx';
import { GuestSelect } from './GuestSelect.tsx';
import { OperationPage } from './OperationPage.tsx';
import { SheetBlocks } from './SheetBlocks.tsx';
import { LookPanel } from './LookPanel.tsx';
import { LostServer } from './ServerLoss.tsx';
import { SlowHere } from './SlowHere.tsx';
import { useClusterState } from './useOperation.ts';
import { useLookResult, useLookWay } from './useLookResult.ts';
import { useLiveGuests } from './useLiveGuests.ts';
import { useServerViews } from './useServerViews.ts';

const link =
  'inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** The chapters of the emergency sheet for this cluster, whatever level the documents have. */
function useSheet() {
  const project = useProject((s) => s);
  const locale = useLocale();
  return useMemo(() => {
    const p = describedProject(pickProjectData(project));
    const config = { ...p.config, report: { ...p.config.report, level: 'emergency' as const } };
    const { report } = buildReport({ ...p, config }, { locale });
    return new Map(report.chapters.map((c) => [c.id, c]));
  }, [project, locale]);
}

/** One failure after the other: a heading and what belongs to it. */
function byHeading(blocks: readonly Block[]): { title: string; blocks: Block[] }[] {
  const out: { title: string; blocks: Block[] }[] = [];
  for (const b of blocks)
    if (b.kind === 'heading') out.push({ title: b.text, blocks: [] });
    else out.at(-1)?.blocks.push(b);
  return out;
}

/**
 * Something is not working: where to look now, as StrataProx itself does not see it, then what to
 * do for each failure. The words are those of the emergency sheet, so that both say the same.
 */
export function TroubleView({
  guest,
  node,
}: {
  guest?: number | undefined;
  /** The server somebody came from. */
  node?: number | undefined;
}) {
  const t = useT();
  const { trouble: s, services } = t;
  const moved = t.moves.help.title;
  const slow = t.engine.report.emergency.cases.slow;
  const lost = t.engine.report.failures.server;
  const dates = useDateLocale();
  const { readAt } = useClusterState();
  const all = useServerViews();
  const servers = all.filter((x) => x.address);
  /** As last read; one that is out for maintenance is no emergency. */
  const off = all.filter((x) => x.is === 'off' || x.is === 'dead');
  const sheet = useSheet();
  // Whoever comes for one server sees its answer, not the top of the page (round 31).
  useEffect(() => {
    if (node !== undefined) goToElement(window.location.hash, ['[data-lost-server]']);
  }, [node]);
  const ill = useServices().some(notWell) && guest === undefined;
  const { help } = t.output.docs;
  const entered = useProject((x) => x.config.report.help);
  const anybody = [...Object.values(entered?.people ?? {}), ...(entered?.others ?? [])].some((p) => p.name.trim() || p.phone.trim()); // prettier-ignore
  const updateReport = useProject((x) => x.updateReport);
  const print = () => {
    updateReport({ level: 'emergency' });
    openPage({ view: 'docs' });
  };
  const part = (id: string): ReactNode => {
    const c = sheet.get(id as never);
    return c && <SheetBlocks blocks={c.blocks} />;
  };
  const canEdit = useMayEdit();
  const looks = useLookWay().service && canEdit;
  const jobs = useRoundJob(['guest'], nothing);
  const open = (
    <span className="mt-2 flex flex-wrap gap-2">
      {servers.map((x) => (
        <a
          key={x.node}
          href={`https://${x.address}:8006`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-sm border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          {s.notLive.open(x.host)}
          <span className="font-mono text-xs font-normal">{x.address}</span>
        </a>
      ))}
    </span>
  );
  // Whoever works in the shell begins with it, unless it is about one guest.
  const firstUp = useExpert() && guest === undefined;
  const first = (
    <FormSection id="trouble-first" title={s.first}>
      {part('emFirst')}
    </FormSection>
  );
  return (
    <OperationPage title={s.title} intro={s.intro}>
      {guest === undefined && node === undefined && off.length > 0 && (
        <Banner tone="error" title={s.offNow(off.map((x) => x.host).join(', '))}>
          <p>{s.offNowText}</p>
          <span className="mt-2 flex flex-wrap gap-2">
            {off.map((x) => (
              <Button
                key={x.node}
                icon={<ArrowRight className="h-4 w-4" aria-hidden />}
                onClick={() => openPage({ view: 'trouble', node: x.node })}
              >
                {s.offNowGo(x.host)}
              </Button>
            ))}
          </span>
        </Banner>
      )}
      {looks ? (
        <FormSection id="trouble-now" title={s.live.title}>
          <LookPanel />
          {servers.length > 0 && (
            <div className="text-sm">
              <p>{s.live.openThem}</p>
              {open}
            </div>
          )}
        </FormSection>
      ) : (
        <Banner tone="info" title={s.notLive.title}>
          <p>
            {readAt
              ? s.notLive.read(
                  new Date(readAt).toLocaleString(dates, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                )
              : s.notLive.never}
          </p>
          {open}
          {servers.length > 1 && <p className="mt-2">{s.notLive.any}</p>}
        </Banner>
      )}
      {firstUp && first}
      <FormSection id="trouble-what" title={s.what}>
        <Fold title={services.trouble.title} startsOpen={ill}>
          <ServiceTrouble />
        </Fold>
        <Fold title={s.guest.title} startsOpen={guest !== undefined}>
          <RoundJobContext value={jobs}>
            <GuestTrouble guest={guest} />
          </RoundJobContext>
        </Fold>
        {byHeading(sheet.get('emCases')?.blocks ?? []).map((c) =>
          c.title === slow ? (
            <Fold key={c.title} id="trouble-slow" title={c.title}>
              <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <div className="flex min-w-0 flex-col gap-4">
                  <LookPanel />
                  <ByHand looks={looks}>
                    {/* On paper its weak points are a note; here they have a place of their own. */}
                    <SheetBlocks blocks={c.blocks.filter((b) => b.kind !== 'note')} />
                  </ByHand>
                </div>
                <SlowHere />
              </div>
            </Fold>
          ) : (
            <Fold key={c.title} title={c.title} startsOpen={c.title === lost && node !== undefined}>
              {c.title === lost && (
                <>
                  <MovedUnread />
                  <LostServer node={node} />
                </>
              )}
              {c.title === lost &&
                (node !== undefined ? [node] : off.map((x) => x.node)).map((n) => (
                  <WereOn key={n} node={n} />
                ))}{' '}
              {/* prettier-ignore */}
              {c.title === t.engine.report.failures.dataDisk && <BrokenPools />}
              {/* The list of each server is for paper: here one is chosen above. */}
              <SheetBlocks
                blocks={c.blocks.filter((b) => b.kind !== 'list' || b.about !== 'servers')}
              />
            </Fold>
          ),
        )}
        <p className="flex flex-wrap gap-x-5 gap-y-1">
          <Go route={{ view: 'moves' }} label={moved} />
          <Go route={{ view: 'bring-back' }} label={s.back.title} />
          <Go route={{ view: 'change' }} label={s.replace} />
        </p>
      </FormSection>
      {!firstUp && first}
      <FormSection id="trouble-off-on" terms={['quorum', 'qdevice', 'osd']} title={s.offOn}>
        {part('emServices')}
        <Fold title={sheet.get('emOff')?.title ?? ''}>{part('emOff')}</Fold>
        <Fold title={sheet.get('emOn')?.title ?? ''}>{part('emOn')}</Fold>
      </FormSection>
      <FormSection id="trouble-help" title={help.title}>
        {anybody ? part('emContacts') : <p className="text-sm">{help.none}</p>}
        {canEdit && (
          <div>
            <Button
              onClick={() =>
                goToElement(toHash({ view: 'docs' }), ['[data-section="docs-set-help"]'])
              }
            >
              {anybody ? help.change : help.enter}
            </Button>
          </div>
        )}
      </FormSection>
      <FormSection id="trouble-addresses" title={s.addresses}>
        {part('emAddresses')}
      </FormSection>
      <FormSection id="trouble-sheet" title={s.sheet} description={s.sheetText}>
        <div>
          <Button icon={<Printer className="h-4 w-4" aria-hidden />} onClick={print}>
            {s.toSheet}
          </Button>
        </div>
      </FormSection>
    </OperationPage>
  );
}

/** The pools that have lost a disk, as read: straight to the steps for them. */
function BrokenPools() {
  const t = useT().projects.change;
  const servers = useProject((s) => s.servers);
  const config = useProject((s) => s.config);
  const pools = dataPools(Object.values(currentReads(servers))).filter((p) => p.well === false);
  const nodes = allNodes(config);
  return pools.map((p) => {
    const node = nodes.find((n) => n.hostname === p.host)?.index;
    return (
      <p key={p.key} className="text-sm">
        <span className="block font-medium text-red-700 dark:text-red-400">
          {t.poolRepair.option(p.name, p.host, true)}.{' '}
          {p.spare ? t.poolRepair.spare(p.spare) : t.poolRepair.noSpare}
        </span>
        {node !== undefined && (
          <Go
            route={{ view: 'change', repair: { kind: 'pool-disk', node, pool: p.name } }}
            label={t.repairName('pool-disk', p.host, p.name)}
          />
        )}
      </p>
    );
  });
}

/** The steps with their commands: away where StrataProx looks itself, but never out of reach. */
function ByHand({ looks, children }: { looks: boolean; children: ReactNode }) {
  const t = useT().trouble.live;
  const expert = useExpert();
  if (!looks) return children;
  return (
    <details className="group/hand text-sm" open={expert || undefined}>
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium">
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-open/hand:rotate-90"
          aria-hidden
        />
        {t.byHand}
      </summary>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </details>
  );
}

function Go({ route, label }: { route: Route; label: string }) {
  return (
    <a href={toHash(route)} className={link}>
      {label}
      <ArrowRight className="h-4 w-4" aria-hidden />
    </a>
  );
}

const nothing = () => undefined;
const TROUBLE_STEPS: readonly TroubleStep[] = [
  ...(['look', 'console', 'others', 'hangs', 'again', 'data'] as const),
];

function GuestTrouble({ guest }: { guest: number | undefined }) {
  const t = useT().trouble;
  const g = t.guest;
  const list = useLiveGuests();
  const [chosen, setChosen] = useState<number | null>(guest ?? null);
  const live = list.find((x) => x.id === chosen);
  const name = live ? `${live.name || live.id} (${live.id})` : g.theOne;
  // Where it is just now, when somebody looked; else where it was at the last read.
  const now = useLookResult()?.guests.find((x) => x.id === chosen);
  const host = now?.node ?? live?.node ?? '';
  const st = g.steps;
  const expert = useExpert();
  const commands = live && troubleCommands(live);
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const node = serverUpdates(config, servers).find((s) => s.host === host)?.node;
  const running = useRunning() !== null;
  /** Nothing starts on a server that is off, and nobody opens its page (round 32). */
  const dead = host !== '' && offNow(servers).has(host);
  const runs = running && live && node !== undefined;
  const run = (step: 'guest-start' | 'guest-reboot' | 'guest-force', code: string) =>
    runs && (
      <div className="my-2">
        <RunStep
          {...{ kind: 'guest', step, node, host, guest: live.id }}
          {...(step === 'guest-force' ? { confirm: g.forceConfirm(name) } : {})}
        >
          <Commands text={code} className="" />
        </RunStep>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {list.length > 0 && (
        <GuestSelect label={g.which} empty={g.none} value={chosen} onChange={setChosen} />
      )}
      {now && (
        <p className="text-sm font-medium">
          {g.justNow(now.running, now.node, String(Math.round(now.cpu * 100)))}
        </p>
      )}
      <MayRun />
      {expert && (
        <p className="text-sm font-medium">
          {!live ? g.chooseForCommands : host ? g.commandsOn(host) : g.commandsAnywhere}
        </p>
      )}
      {dead && live && (
        <Banner tone="error" title={g.serverOff(name, host)}>
          <p>{g.serverOffText(host)}</p>
          <Go route={{ view: 'bring-back', guest: live.id }} label={g.serverOffGo} />
        </Banner>
      )}
      {!dead && (
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
          {TROUBLE_STEPS.map((x) => (
            <li key={x}>
              <CommandStep
                // What StrataProx runs itself has its commands under its button.
                commands={commands && runs ? { ...commands[x], acts: [] } : commands?.[x]}
              >
                <InlineCode
                  text={
                    x === 'look' ? st.look(name, host) : x === 'others' ? st.others(host) : st[x]
                  }
                />
              </CommandStep>
              {/* What does not fit how it is just now is left out. */}
              {runs &&
                x === 'look' &&
                now?.running !== true &&
                run('guest-start', commands!.look.acts[0]!)}
              {runs && x === 'hangs' && now?.running !== false && (
                <div className="flex flex-col">
                  {run('guest-reboot', commands!.hangs.acts[0]!)}
                  {run('guest-force', commands!.hangs.acts.slice(1).join('\n'))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {live && <MovedHere guest={live.id} />}
      <p className="flex flex-wrap gap-x-5 gap-y-1">
        {live && <Go route={{ view: 'guests', guest: live.id }} label={g.toPage} />}
        <Go route={{ view: 'bring-back', ...(live ? { guest: live.id } : {}) }} label={g.toBack} />
        <button type="button" className={link} onClick={() => goToPart('guest-backups')}>
          {t.back.link}
        </button>
      </p>
    </div>
  );
}
