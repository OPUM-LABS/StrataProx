// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { toHash } from '../../lib/hashNav.ts';
import { goToElement } from '../../lib/focusField.ts';
import { formatTb } from '../../engine/cephCapacity.ts';
import { guestSpace } from '../../engine/guestSpace.ts';
import { hiddenIds } from '../../engine/testCopy.ts';
import { Check, Download, Eraser, Plus, Undo2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { z } from 'zod';
import {
  downtime,
  HOURS_DEFAULT,
  isHalfway,
  isOver,
  LIST_COMMAND,
  mergeMoves,
  moveProgress,
  moveStages,
  movesCsv,
  parseMoves,
  plannedTwice,
  suggestEvenings,
  withVmids,
  type Stage,
} from '../../engine/moves.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { goToSection } from '../../lib/sections.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { Fold } from '../ui/Fold.tsx';
import { FetchList } from './FetchList.tsx';
import { readGuests, serversRun } from '../../engine/guestLoad.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { MAX_MOVES, MigrationSchema, type Move } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { StepBody } from '../output/PlanSteps.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { zodParser } from '../../lib/parsers.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { StepGuide } from '../ui/StepGuide.tsx';
import { StepText } from '../ui/StepText.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { MoveHelp } from './MoveHelp.tsx';
import { MoveNetworks } from './MoveNetworks.tsx';
import { MoveRow } from './MoveRow.tsx';
import { MoveStepsAhead, OldPlatform } from './OldPlatform.tsx';
import { Where } from './Where.tsx';
import { useSpan } from './useSpan.ts';

/** VMs that move here from VMware or Hyper-V: which one when, how, and what is over. */
export function MovesView() {
  const t = useT();
  const m = t.moves;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  /** As the cluster is: what an open change adds is not there yet. */
  const runs = useProject((s) => s.change?.before ?? s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const moves = useProject((s) => s.moves) ?? [];
  const setMoves = useProject((s) => s.setMoves);
  const updateMigration = useProject((s) => s.updateMigration);
  const plan = useNetworkPlan();
  const steps = useDeploymentPlan().operate;
  const span = useSpan();
  const { source } = config.migration;
  const from = source === 'none' ? null : source;
  const [told, setTold] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  /** StrataProx gets the list itself, where it can. */
  const [fetching, setFetching] = useState(hasService && isAdmin);
  const onServers = useMemo(
    () => [...(readGuests(config, servers)?.guests ?? []).map((g) => g.id), ...hiddenIds(servers)],
    [config, servers],
  );
  const keep = (next: Move[], whole = false) =>
    setMoves(() => withVmids(next, guests, onServers, config.cluster.vmIds?.from), whole);
  const load = async (f: File | undefined) => {
    if (f) read(await f.text());
  };
  const read = (csv: string) => {
    const r = parseMoves(csv, config, plan);
    if (!r.ok) return setTold({ ok: false, text: m.list.bad });
    keep(mergeMoves(moves, r.moves), true);
    const { notes: n } = r;
    const short = (names: string[]) =>
      names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : '');
    const more = [
      n.memory > 0 && m.list.noMemory(n.memory),
      n.cores > 0 && m.list.noCores(n.cores),
      n.disks > 0 && m.list.noDisks(n.disks),
      n.templates.length > 0 && m.list.templates(short(n.templates)),
      n.off.length > 0 && m.list.off(short(n.off)),
      n.twice.length > 0 && m.list.twice(short(n.twice)),
    ];
    setTold({
      ok: true,
      text: [m.list.read(r.moves.length, r.skipped), ...more].filter(Boolean).join(' '),
    });
  };
  const change = (id: string, patch: Partial<Move>) =>
    setMoves((all) => {
      const next = all.map((x) => (x.id === id ? { ...x, ...patch } : x));
      if (patch.state !== 'back') return next;
      // The copy here keeps its number, so another try needs a new one.
      const used = all.find((x) => x.id === id)?.vmid;
      return withVmids(
        next.map((x) => (x.id === id ? { ...x, vmid: undefined } : x)),
        guests,
        used ? [...onServers, used] : onServers,
        config.cluster.vmIds?.from,
      );
    });
  /** The one just added by hand. */
  const [fresh, setFresh] = useState<string | null>(null);
  const addOne = () => {
    const n = Math.max(0, ...moves.map((x) => Number(x.id.slice(1)))) + 1;
    keep([...moves, emptyMove(`m${n}`, `VM ${n}`)]);
    setFresh(`m${n}`);
  };
  /** The list as it was before it was emptied. */
  const [emptied, setEmptied] = useState<{ moves: Move[]; migration: typeof config.migration } | null>(null); // prettier-ignore
  const startOver = () => {
    const done = moves.filter((x) => x.state === 'moved' || x.state === 'confirmed').length;
    const ask = [m.list.startOverConfirm(moves.length), done > 0 && m.list.startOverDone(done)];
    if (!window.confirm(ask.filter(Boolean).join('\n\n'))) return;
    setEmptied({ moves, migration: config.migration });
    setTold(null);
    setBefore(null);
    setMoves(() => []);
    updateMigration({ days: undefined });
  };
  const tb = (x: number) => t.common.num(formatTb(x));
  const p = moveProgress(moves);
  const twice = plannedTwice(moves, guests);
  /** Evenings as they were before they were suggested anew. */
  const [before, setBefore] = useState<ReadonlyMap<string, number> | null>(null);
  /** There are servers to move to. */
  const run = serversRun(config, servers);
  const evenings = [...new Set(moves.map((x) => x.evening))].sort(
    // Those without one at the end.
    (a, b) => Number(a === 0) - Number(b === 0) || a - b,
  );
  const hours = config.migration.hours ?? HOURS_DEFAULT;
  const once = steps.filter(
    (s) =>
    ['migrate.prepare', 'migrate.connect', 'migrate.hyperv-prepare', 'migrate.hyperv-connect'].includes(s.id), // prettier-ignore
  );
  /** Whether every VM is prepared, the list says itself. */
  const open1 = once.filter((s) => s.id.endsWith('connect'));
  const last = steps.filter((s) => ['migrate.finish', 'migrate.hyperv-finish'].includes(s.id));
  const open = moves.filter((x) => x.state !== 'confirmed').length;
  const ticks = useProject((s) => s.checklistState);
  const tick = useProject((s) => s.setChecklistStep);
  const ticked = (list: typeof steps) => list.length > 0 && list.every((s) => isDone(ticks, s.key));
  const stages = moveStages(moves, { connected: ticked(open1), over: ticked(last) });
  const stage = stages.find((x) => x.state === 'now')?.id ?? null;
  /** Everything is planned, and there is nothing to move to yet. */
  const waits = stage === 'connect' && !run;
  /** Off on the old platform and not here: before anything else, somebody misses it. */
  const [stands] = moves.filter(isHalfway);
  const words = stands ? [m.guide.halfway(stands.name), m.guide.halfwayText] : waits ? m.guide.now.wait : stage ? m.guide.now[stage] : m.guide.over; // prettier-ignore
  const room = guestSpace(runs, guests, servers, moves);
  const SECTION: Record<Stage, string> = {
    ...{ list: 'moves-list', connect: 'moves-first', networks: 'moves-networks' },
    ...{ evenings: 'moves-evenings', test: 'moves-evenings', rest: 'moves-evenings' },
    last: 'moves-last',
  };
  /** The one just put on another evening. */
  const [moved, setMoved] = useState<{ id: string; open: boolean } | null>(null);
  const next = moves.filter((x) => x.evening > 0 && x.state !== 'confirmed').sort((a, b) => a.evening - b.evening)[0]?.id; // prettier-ignore
  const overButton = (list: typeof steps, label: string) => (
    <Button
      variant={ticked(list) ? 'ghost' : 'primary'}
      className="w-fit"
      icon={ticked(list) ? undefined : <Check className="h-4 w-4" aria-hidden />}
      onClick={() => list.forEach((s) => tick(s.key, !ticked(list)))}
    >
      {ticked(list) ? m.guide.undo : label}
    </Button>
  );
  const stepsOf = (list: typeof steps) =>
    list.map((s) => (
      <div key={s.key} className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{s.title}</h3>
        <StepText text={s.detail} className="text-sm" />
        <StepBody step={s} />
      </div>
    ));
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{m.title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">{m.intro}</p>
        {moves.length > 0 && (
          <div className="mt-3 flex max-w-xl flex-col gap-1">
            <div
              role="progressbar"
              aria-label={m.title}
              aria-valuenow={p.over}
              aria-valuemin={0}
              aria-valuemax={p.all}
              className="h-2 rounded-full bg-slate-200 dark:bg-slate-800"
            >
              <div
                className="h-full rounded-full bg-accent-500"
                style={{ width: `${(100 * p.over) / p.all}%` }}
              />
            </div>
            <p className="text-sm font-medium">
              {[m.progress(p.over, p.all, p.confirmed), p.back > 0 && m.back(p.back)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        )}
      </header>

      <Segmented
        field="migration.source"
        label={m.from}
        value={from}
        options={[
          { value: 'vmware', label: m.sources.vmware },
          { value: 'hyperv', label: m.sources.hyperv },
        ]}
        onChange={(v) => updateMigration({ source: v })}
      />

      {from && (
        <>
          <StepGuide
            title={m.guide.title}
            steps={stages.map((x) => ({ ...x, label: m.guide.stages[x.id] }))}
            now={{ title: words[0]!, text: words[1]! }}
            {...(stands ? { go: () => goToElement(toHash({ view: 'moves' }), [`[data-move="${CSS.escape(stands.name)}"]`]) } : stage && !waits && { go: () => goToSection(SECTION[stage]) })} // prettier-ignore
            onStep={(id) => goToSection(SECTION[id as Stage])}
          >
            <Fold title={m.guide.trustTitle} startsOpen={p.over === 0}>
              <StepText text={m.guide.trust} className="text-sm" />
            </Fold>
            {!run && (
              <div data-section="migration-steps">
                <MoveStepsAhead />
              </div>
            )}
          </StepGuide>
          {
            told &&
            <Banner tone={told.ok ? 'success' : 'error'} title={told.text} onDismiss={() => setTold(null)} /> // prettier-ignore
          }
          {room && room.moves.count > 0 && (
            <Banner
              tone={room.fits === 'full' ? 'error' : room.fits === 'well' ? 'info' : 'warning'}
              title={m.space[room.fits](tb(room.comesTb), tb(room.freeTb))}
            >
              {/* One sum, with everything that is in it: the numbers have to add up (round 31). */}
              <p>
                {room.from === 'servers'
                  ? m.space.servers(room.id, tb(room.totalTb), tb(room.limitTb), tb(room.usedTb), tb(room.promisedTb)) // prettier-ignore
                  : m.space.design(tb(room.totalTb), tb(room.limitTb), tb(room.usedTb))}
              </p>
              {
                room.moves.tb >= 0.1 &&
                <p>{m.space.counted(t.common.num(String(Math.round((room.moves.tb * 1e12) / 2 ** 30))), tb(room.moves.tb))}</p> // prettier-ignore
              }
              {room.comesTb > room.moves.tb + 0.001 && (
                <p>{m.space.comes(tb(room.moves.tb), tb(room.comesTb - room.moves.tb))}</p>
              )}
              {room.designTb !== null && Math.abs(room.totalTb / room.designTb - 1) > 0.2 && (
                <p>{m.space.differs(room.id, tb(room.totalTb), tb(room.designTb))}</p>
              )}
            </Banner>
          )}
          {twice.length > 0 && <Banner tone="warning" title={m.list.both(twice.join(', '))} />}
          {emptied && moves.length === 0 && (
            <Banner tone="info" title={m.list.emptied} onDismiss={() => setEmptied(null)}>
              <Button
                className="mt-1"
                icon={<Undo2 className="h-4 w-4" aria-hidden />}
                onClick={() => {
                  setMoves(() => emptied.moves);
                  updateMigration(emptied.migration);
                  setEmptied(null);
                }}
              >
                {m.list.emptiedUndo}
              </Button>
            </Banner>
          )}
          {moves.length > 0 && config.migration.vms > moves.length && (
            <div className="flex flex-wrap items-center gap-3 border-l-4 border-amber-500 pl-3 text-sm">
              <p className="min-w-0 flex-1 basis-72">
                {m.list.partOf(moves.length, config.migration.vms)}
              </p>
              <Button onClick={() => setMoves((all) => all, true)}>{m.list.whole}</Button>
            </div>
          )}
          <OldPlatform startsFolded={moves.length > 0} />
          <FormSection
            id="moves-list"
            title={m.list.title}
            description={m.list.text}
            startsFolded={moves.length > 0}
          >
            {hasService && isAdmin && (
              <Segmented
                label={m.fetch.how}
                value={fetching ? 'fetch' : 'hand'}
                options={[
                  { value: 'fetch', label: m.fetch.title },
                  { value: 'hand', label: m.fetch.byHand },
                ]}
                onChange={(x) => setFetching(x === 'fetch')}
              />
            )}
            {fetching ? (
              <FetchList key={from} platform={from} onList={read} />
            ) : (
              <>
                <StepText text={m.list.steps[from]} className="text-sm" />
                <Commands text={LIST_COMMAND[from]} />
                {from === 'vmware' && <p className="text-sm">{m.list.rvtools}</p>}
                {hasService && !isAdmin && <p className="text-sm">{m.fetch.onlyAdmin}</p>}
              </>
            )}
            <input
              ref={file}
              type="file"
              accept=".csv,.txt,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-label={m.list.load}
              onChange={(e) => {
                void load(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div
              hidden={fetching}
              className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-slate-400 p-4 dark:border-slate-600"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void load(e.dataTransfer.files[0]);
              }}
            >
              <Button
                variant={moves.length === 0 ? 'primary' : 'secondary'}
                icon={<Upload className="h-4 w-4" aria-hidden />}
                onClick={() => file.current?.click()}
              >
                {moves.length === 0 ? m.list.load : m.list.again}
              </Button>
              <span className="text-sm">{moves.length === 0 ? m.list.drop : m.list.againText}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                icon={<Plus className="h-4 w-4" aria-hidden />}
                disabled={moves.length >= MAX_MOVES}
                onClick={addOne}
              >
                {m.list.add}
              </Button>
              <Button
                variant="ghost"
                icon={<Download className="h-4 w-4" aria-hidden />}
                title={m.list.emptyText}
                onClick={() =>
                  downloadText(
                    `${fileSlug(config.meta.name)}-vms.csv`,
                    `\uFEFF${movesCsv(moves, locale)}`,
                    'text/csv',
                  )
                }
              >
                {moves.length === 0 ? m.list.empty : m.list.save}
              </Button>
              {moves.length > 0 && (
                <Button
                  variant="ghost"
                  icon={<Eraser className="h-4 w-4" aria-hidden />}
                  onClick={startOver}
                >
                  {m.list.startOver}
                </Button>
              )}
            </div>
          </FormSection>

          {once.length > 0 && (
            <FormSection id="moves-first" title={m.first} startsFolded={stage !== 'connect'}>
              <OwnValues source={from} />
              <Where />
              {stepsOf(once)}
              {overButton(once, m.guide.connected)}
            </FormSection>
          )}

          <MoveNetworks />

          <FormSection id="moves-evenings" title={m.evenings.title} description={m.evenings.text}>
            {moves.length === 0 ? (
              <p className="text-sm">{m.none}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-4">
                  <Field label={m.evenings.hours}>
                    {(id) => (
                      <NumberStepper
                        id={id}
                        value={hours}
                        min={1}
                        max={72}
                        onChange={(n) => updateMigration({ hours: n })}
                      />
                    )}
                  </Field>
                  <Button
                    variant={moves.every((x) => x.evening === 0) ? 'primary' : 'secondary'}
                    onClick={() => {
                      setBefore(moves.some((x) => x.evening > 0) ? new Map(moves.map((x) => [x.id, x.evening])) : null); // prettier-ignore
                      setMoves((all) => suggestEvenings(all, config));
                    }}
                  >
                    {moves.every((x) => x.evening === 0)
                      ? m.evenings.suggest
                      : m.evenings.suggestAgain}
                  </Button>
                </div>
                {before && (
                  <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
                    {m.evenings.changed}
                    <Button
                      icon={<Undo2 className="h-4 w-4" aria-hidden />}
                      onClick={() => {
                        setMoves((all) =>
                          all.map((x) => ({ ...x, evening: before.get(x.id) ?? x.evening })),
                        );
                        setBefore(null);
                      }}
                    >
                      {m.evenings.undo}
                    </Button>
                  </div>
                )}
                {evenings.map((e) => {
                  const own = moves.filter((x) => x.evening === e);
                  // A domain controller is built anew, nothing of it is copied.
                  // Those that are through need no time any more.
                  const times = own
                    .filter((x) => !x.dc && !isOver(x))
                    .map((x) => downtime(x, config) ?? [0, 0]);
                  const sum = [0, 1].map((k) => times.reduce((n, x) => n + x[k]!, 0));
                  return (
                    <section key={e} className="flex flex-col gap-1" data-evening={e}>
                      <h3 className="flex flex-wrap items-baseline gap-x-3 text-base font-semibold">
                        {e === 0 ? m.evenings.none : m.evenings.n(e)}
                        {e > 0 && (
                          <input
                            type="date"
                            aria-label={m.evenings.day(e)}
                            value={config.migration.days?.[e - 1] ?? ''}
                            onChange={(ev) => {
                              const days = Array.from({ length: Math.max(e, config.migration.days?.length ?? 0) }, (_, i) => config.migration.days?.[i] ?? ''); // prettier-ignore
                              days[e - 1] = ev.target.value;
                              updateMigration({ days });
                            }}
                            className={`${inputClass} w-40! self-center font-normal`}
                          />
                        )}
                        {e === 1 && own.length === 1 && (
                          <span className="text-sm font-normal">({m.evenings.test})</span>
                        )}
                        {e > 0 && sum[1]! > 0 && (
                          <span className="text-sm font-normal text-slate-600 dark:text-slate-400">
                            {m.evenings.sum(span(sum[0]!, sum[1]!))}
                            {own.some((x) => x.dc && !isOver(x)) && `, ${m.evenings.dcToo}`}
                            {own.length === 1 &&
                              sum[1]! > hours * 60 &&
                              ` · ${m.evenings.longer(hours)}`}
                          </span>
                        )}
                      </h3>
                      {e > 0 && own.length > 1 && sum[1]! > hours * 60 && (
                        <p className="text-sm text-amber-800 dark:text-amber-300">
                          {m.evenings.tooLong}
                        </p>
                      )}
                      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
                        {own.map((x) => (
                          <MoveRow
                            key={x.id}
                            move={x}
                            fresh={x.id === fresh}
                            first={x.id === next && (stage === 'test' || stage === 'rest')}
                            stay={x.id === moved?.id ? (moved.open ? 'open' : 'closed') : undefined}
                            evenings={Math.max(0, ...evenings)}
                            onChange={(patch) => change(x.id, patch)}
                            onEvening={(evening, open) => {
                              // In another evening it is another line: it stays as it was there.
                              setMoved({ id: x.id, open });
                              change(x.id, { evening });
                            }}
                            onRemove={() => keep(moves.filter((y) => y.id !== x.id))}
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
                {/* Whoever enters them by hand is at the end of the list after each one. */}
                {fresh && (
                  <Button
                    className="w-fit"
                    icon={<Plus className="h-4 w-4" aria-hidden />}
                    onClick={addOne}
                  >
                    {m.list.add}
                  </Button>
                )}
              </>
            )}
          </FormSection>

          <MoveHelp />

          {last.length > 0 && moves.length > 0 && (
            <FormSection id="moves-last" title={m.last} startsFolded={open > 0}>
              {open > 0 && <p className="text-sm font-medium">{m.lastOpen(open)}</p>}
              {stepsOf(last)}
              {overButton(last, m.guide.switchedOff)}
            </FormSection>
          )}
        </>
      )}
    </div>
  );
}

/** What only the user knows of the old platform, for the commands that open the way. */
function OwnValues({ source }: { source: 'vmware' | 'hyperv' }) {
  const o = useT().moves.own;
  const migration = useProject((s) => s.config.migration);
  const update = useProject((s) => s.updateMigration);
  const { host, user, folder } = MigrationSchema.shape;
  const field = (
    key: 'host' | 'user' | 'folder',
    label: string,
    schema: z.ZodType<string | undefined>,
    bad: string,
    hint?: string,
  ) =>
    // prettier-ignore
    <Field label={label} hint={hint} className="w-72 max-w-full">
      {(id, described) => (
        <ValidatedInput
          id={id}
          describedBy={described}
          value={migration[key] ?? ''}
          parse={(text) => {
            const r = zodParser(schema)(text.trim());
            return r.ok ? { ok: true, value: r.value ?? '' } : { ok: false, error: bad };
          }}
          onCommit={(value) => update({ [key]: value })}
          mono
        />
      )}
    </Field>;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{o.text}</p>
      <div className="flex flex-wrap items-start gap-4">
        {field('host', o.host[source], host, o.badHost)}
        {source === 'hyperv' && field('user', o.user, user, o.badUser, o.userHint)}
        {source === 'hyperv' && field('folder', o.folder, folder, o.badFolder, o.folderHint)}
      </div>
    </div>
  );
}

const emptyMove = (id: string, name: string): Move => ({
  ...{ id, name, os: '', firmware: '', cores: 0, memoryGb: 0, disks: [], network: '' },
  ...{ oldNetwork: '', address: '', mac: '', keepMac: false, tpm: false, usb: false, dc: false },
  ...{ snapshots: false, evening: 0, dependsOn: '', state: 'planned', who: '', note: '' },
});
