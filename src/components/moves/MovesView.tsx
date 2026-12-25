import { Check, Download, Plus, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  downtime,
  HOURS_DEFAULT,
  LIST_COMMAND,
  mergeMoves,
  moveProgress,
  moveStages,
  movesCsv,
  parseMoves,
  suggestEvenings,
  withVmids,
  type Stage,
} from '../../engine/moves.ts';
import { isDone } from '../../engine/deploymentPlan.ts';
import { goToSection } from '../../lib/sections.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { Fold } from '../ui/Fold.tsx';
import { FetchList } from './FetchList.tsx';
import { readGuests } from '../../engine/guestLoad.ts';
import { fileSlug } from '../../engine/markdownExport.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { downloadText } from '../../lib/download.ts';
import { MAX_MOVES, type Move } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { StepBody } from '../output/PlanSteps.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { StepGuide } from '../ui/StepGuide.tsx';
import { StepText } from '../ui/StepText.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { MoveHelp } from './MoveHelp.tsx';
import { MoveNetworks } from './MoveNetworks.tsx';
import { MoveRow } from './MoveRow.tsx';
import { Where } from './Where.tsx';
import { useSpan } from './useSpan.ts';

/** VMs that move here from VMware or Hyper-V: which one when, how, and what is over. */
export function MovesView() {
  const t = useT();
  const m = t.moves;
  const locale = useLocale();
  const config = useProject((s) => s.config);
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
    () => readGuests(config, servers)?.guests.map((g) => g.id) ?? [],
    [config, servers],
  );
  const keep = (next: Move[]) => setMoves(() => withVmids(next, guests, onServers));
  const load = async (f: File | undefined) => {
    if (f) read(await f.text());
  };
  const read = (csv: string) => {
    const r = parseMoves(csv, config, plan);
    if (!r.ok) return setTold({ ok: false, text: m.list.bad });
    keep(mergeMoves(moves, r.moves));
    setTold({ ok: true, text: m.list.read(r.moves.length, r.skipped) });
  };
  const change = (id: string, patch: Partial<Move>) =>
    setMoves((all) => all.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const p = moveProgress(moves);
  const evenings = [...new Set(moves.map((x) => x.evening))].sort(
    // Those without one at the end.
    (a, b) => Number(a === 0) - Number(b === 0) || a - b,
  );
  const hours = config.migration.hours ?? HOURS_DEFAULT;
  const once = steps.filter(
    (s) =>
    ['migrate.prepare', 'migrate.connect', 'migrate.hyperv-prepare', 'migrate.hyperv-connect'].includes(s.id), // prettier-ignore
  );
  const last = steps.filter((s) => ['migrate.finish', 'migrate.hyperv-finish'].includes(s.id));
  const open = moves.filter((x) => x.state !== 'confirmed').length;
  const ticks = useProject((s) => s.checklistState);
  const tick = useProject((s) => s.setChecklistStep);
  const ticked = (list: typeof steps) => list.length > 0 && list.every((s) => isDone(ticks, s.key));
  const stages = moveStages(moves, { connected: ticked(once), over: ticked(last) });
  const stage = stages.find((x) => x.state === 'now')?.id ?? null;
  const SECTION: Record<Stage, string> = {
    ...{ list: 'moves-list', connect: 'moves-first', networks: 'moves-networks' },
    ...{ evenings: 'moves-evenings', test: 'moves-evenings', rest: 'moves-evenings' },
    last: 'moves-last',
  };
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
            now={{
              title: (stage ? m.guide.now[stage] : m.guide.over)[0]!,
              text: (stage ? m.guide.now[stage] : m.guide.over)[1]!,
            }}
            {...(stage && { go: () => goToSection(SECTION[stage]) })}
          >
            <Fold title={m.guide.trustTitle} startsOpen={p.over === 0}>
              <StepText text={m.guide.trust} className="text-sm" />
            </Fold>
          </StepGuide>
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
            {
              told &&
              <Banner tone={told.ok ? 'success' : 'error'} title={told.text} onDismiss={() => setTold(null)} /> // prettier-ignore
            }
            <div className="flex flex-wrap items-center gap-2">
              <Button
                icon={<Plus className="h-4 w-4" aria-hidden />}
                disabled={moves.length >= MAX_MOVES}
                onClick={() => {
                  const n = Math.max(0, ...moves.map((x) => Number(x.id.slice(1)))) + 1;
                  keep([...moves, emptyMove(`m${n}`, `VM ${n}`)]);
                }}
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
            </div>
          </FormSection>

          {once.length > 0 && (
            <FormSection id="moves-first" title={m.first} startsFolded={p.over > 0 || ticked(once)}>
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
                    onClick={() => setMoves((all) => suggestEvenings(all, config))}
                  >
                    {moves.every((x) => x.evening === 0)
                      ? m.evenings.suggest
                      : m.evenings.suggestAgain}
                  </Button>
                </div>
                {evenings.map((e) => {
                  const own = moves.filter((x) => x.evening === e);
                  const times = own.map((x) => downtime(x, config) ?? [0, 0]);
                  const sum = [0, 1].map((k) => times.reduce((n, x) => n + x[k]!, 0));
                  return (
                    <section key={e} className="flex flex-col gap-1" data-evening={e}>
                      <h3 className="flex flex-wrap items-baseline gap-x-3 text-base font-semibold">
                        {e === 0 ? m.evenings.none : m.evenings.n(e)}
                        {e === 1 && own.length === 1 && (
                          <span className="text-sm font-normal">({m.evenings.test})</span>
                        )}
                        {e > 0 && sum[1]! > 0 && (
                          <span className="text-sm font-normal text-slate-600 dark:text-slate-400">
                            {m.evenings.sum(span(sum[0]!, sum[1]!))}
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
                            first={x.id === next && (stage === 'test' || stage === 'rest')}
                            onChange={(patch) => change(x.id, patch)}
                            onRemove={() => keep(moves.filter((y) => y.id !== x.id))}
                          />
                        ))}
                      </ul>
                    </section>
                  );
                })}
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

const emptyMove = (id: string, name: string): Move => ({
  ...{ id, name, os: '', firmware: '', cores: 0, memoryGb: 0, disks: [], network: '' },
  ...{ oldNetwork: '', address: '', mac: '', keepMac: false, tpm: false, usb: false, dc: false },
  ...{ snapshots: false, evening: 0, dependsOn: '', state: 'planned', who: '', note: '' },
});
