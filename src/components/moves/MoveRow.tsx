import { Check, CheckCheck, ChevronRight, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { guestNetworks } from '../../engine/guestGuide.ts';
import { downtime, isWindows, moveCommands, moveHints, sizeGb } from '../../engine/moves.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { integerParser, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { localDay } from '../../lib/routines.ts';
import { MoveSchema, type Move } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Where } from './Where.tsx';
import { useSpan } from './useSpan.ts';

const parseDisks = (text: string, error: string): ParseResult<number[]> => {
  const list = text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number);
  return list.length <= 64 && list.every((n) => n > 0 && n <= 1_000_000)
    ? { ok: true, value: list }
    : { ok: false, error };
};
const muted = 'text-xs text-slate-600 dark:text-slate-400';
const parseId = integerParser(100, 999_999_999);
const parseName = zodParser(MoveSchema.shape.name);
const STATE: Record<Move['state'], string> = {
  planned: 'bg-slate-500/15',
  moved: 'bg-amber-500/20 text-amber-900 dark:text-amber-200',
  confirmed: 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-200',
  back: 'bg-red-500/15 text-red-900 dark:text-red-200',
};

/** One VM: what it is, how long it stands still, what is special, and, opened, how it moves. */
export function MoveRow({
  move: v,
  onChange,
  onRemove,
}: {
  move: Move;
  onChange: (patch: Partial<Move>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const m = t.moves;
  const span = useSpan();
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [who, setWho] = useState(v.who);
  const hints = moveHints(v);
  const time = downtime(v, config);
  const gb = sizeGb(v);
  const today = localDay(new Date());
  return (
    <li className="flex flex-col gap-3 py-2.5" data-move={v.name}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 basis-64 cursor-pointer items-start gap-2 text-left focus-visible:outline-2 focus-visible:outline-accent-500"
        >
          <ChevronRight
            aria-hidden
            className={`mt-0.5 h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold wrap-anywhere">{v.name}</span>
            <span className={`block ${muted}`}>
              {[
                v.os,
                gb > 0 && `${t.common.num(String(gb))} GB`,
                time && !v.dc && m.down(span(...time)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {hints.length > 0 && (
              <span className="mt-1 flex flex-wrap gap-1">
                {hints.map((h) => (
                  <span
                    key={h}
                    className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-900 dark:text-amber-200"
                  >
                    {m.hints[h].short}
                  </span>
                ))}
              </span>
            )}
          </span>
        </button>
        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATE[v.state]}`}>
          {m.states[v.state]}
          {v.day && `, ${new Date(`${v.day}T12:00:00`).toLocaleDateString(dates)}`}
          {v.state === 'confirmed' && v.who && ` (${v.who})`}
        </span>
        <span className="flex flex-wrap gap-1.5">
          {(v.state === 'planned' || v.state === 'back') && (
            <Button
              icon={<Check className="h-4 w-4" aria-hidden />}
              onClick={() => onChange({ state: 'moved', day: today })}
            >
              {m.actions.moved}
              <span className="sr-only">: {v.name}</span>
            </Button>
          )}
          {v.state === 'moved' && (
            <Button
              variant="primary"
              icon={<CheckCheck className="h-4 w-4" aria-hidden />}
              onClick={() => setAsking(!asking)}
            >
              {m.actions.confirmed}
              <span className="sr-only">: {v.name}</span>
            </Button>
          )}
          {(v.state === 'moved' || v.state === 'confirmed') && (
            <Button
              variant="ghost"
              icon={<Undo2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                setOpen(true);
                onChange({ state: 'back', day: today, who: '' });
              }}
            >
              {m.actions.back}
              <span className="sr-only">: {v.name}</span>
            </Button>
          )}
        </span>
      </div>
      {asking && v.state === 'moved' && (
        <form
          className="flex flex-wrap items-end gap-3 pl-6"
          onSubmit={(e) => {
            e.preventDefault();
            onChange({ state: 'confirmed', day: today, who: who.trim() });
            setAsking(false);
          }}
        >
          <Field label={m.confirmText} className="w-72 max-w-full">
            {(id) => (
              <input
                id={id}
                autoFocus
                value={who}
                maxLength={80}
                onChange={(e) => setWho(e.target.value)}
                className={inputClass}
              />
            )}
          </Field>
          <Button type="submit" variant="primary">
            {m.actions.confirmed}
          </Button>
        </form>
      )}
      {open && <How move={v} hints={hints} onChange={onChange} onRemove={onRemove} />}
    </li>
  );
}

/** Everything about moving this one, with its own values in every command. */
function How({
  move: v,
  hints,
  onChange,
  onRemove,
}: {
  move: Move;
  hints: ReturnType<typeof moveHints>;
  onChange: (patch: Partial<Move>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const m = t.moves;
  const h = m.how;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const networks = guestNetworks(config, plan);
  const c = useMemo(() => moveCommands(v, config, plan, servers), [v, config, plan, servers]);
  const source = config.migration.source === 'hyperv' ? 'hyperv' : 'vmware';
  const box = (label: string, on: boolean, set: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="accent-accent-500"
        checked={on}
        onChange={(e) => set(e.target.checked)}
      />
      {label}
    </label>
  );
  return (
    <div className="flex flex-col gap-4 rounded-sm border border-slate-200 bg-slate-500/5 p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-start gap-4">
        <Field label={m.fields.name} className="w-56">
          {(id) => (
            <ValidatedInput
              id={id}
              value={v.name}
              parse={parseName}
              onCommit={(name) => onChange({ name })}
            />
          )}
        </Field>
        <Field label={m.fields.os} hint={m.fields.osHint} className="w-72">
          {(id, hint) => (
            <input
              id={id}
              aria-describedby={hint}
              value={v.os}
              maxLength={160}
              onChange={(e) => onChange({ os: e.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={m.fields.disks} hint={m.fields.disksHint} className="w-56">
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={v.disks}
              format={(d) => d.join(' ')}
              parse={(text) => parseDisks(text, m.fields.numbers)}
              onCommit={(disks) => onChange({ disks })}
              mono
            />
          )}
        </Field>
        <Field label={m.fields.dependsOn} className="w-56">
          {(id) => (
            <input
              id={id}
              value={v.dependsOn}
              maxLength={200}
              onChange={(e) => onChange({ dependsOn: e.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={m.fields.evening}>
          {(id) => (
            <NumberStepper
              id={id}
              value={v.evening}
              min={0}
              max={999}
              onChange={(evening) => onChange({ evening })}
            />
          )}
        </Field>
        <Field label={m.fields.network} hint={m.fields.networkHint(v.oldNetwork)} className="w-72">
          {(id, hint) => (
            <select
              id={id}
              aria-describedby={hint}
              value={v.network}
              onChange={(e) => onChange({ network: e.target.value })}
              className={inputClass}
            >
              <option value="">{m.fields.networkFirst}</option>
              {networks.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={m.fields.firmware} className="w-56">
          {(id) => (
            <select
              id={id}
              value={v.firmware}
              onChange={(e) => onChange({ firmware: e.target.value as Move['firmware'] })}
              className={inputClass}
            >
              <option value="">{m.fields.firmwares.none}</option>
              <option value="bios">{m.fields.firmwares.bios}</option>
              <option value="uefi">{m.fields.firmwares.uefi}</option>
            </select>
          )}
        </Field>
        <Field label={m.fields.vmid} className="w-40">
          {(id) => (
            <ValidatedInput
              id={id}
              value={v.vmid ?? 100}
              parse={parseId}
              onCommit={(vmid) => onChange({ vmid })}
              mono
            />
          )}
        </Field>
        <div className="flex flex-col gap-1 pt-6">
          {box(m.fields.dc, v.dc, (dc) => onChange({ dc }))}
          {box(m.fields.usb, v.usb, (usb) => onChange({ usb }))}
          {v.mac && box(m.fields.keepMac, v.keepMac, (keepMac) => onChange({ keepMac }))}
        </div>
      </div>
      {hints.map((id) => (
        <p key={id} className="max-w-3xl border-l-4 border-amber-500 pl-3 text-sm">
          <InlineCode text={m.hints[id].text} />
        </p>
      ))}
      {!v.dc && (
        <ol className="flex flex-col gap-4">
          <Step n={1} title={h.prepare}>
            <p className="max-w-3xl text-sm">{h.prepareText[source]}</p>
            {isWindows(v) && (
              <p className="max-w-3xl text-sm">
                <InlineCode text={h.windows} />
              </p>
            )}
          </Step>
          <Step n={2} title={h.off[source]}>
            {c.old && <Commands text={c.old} />}
          </Step>
          <Step n={3} title={h.create}>
            <Where />
            {source === 'vmware' && isWindows(v) && (
              <p className="max-w-3xl border-l-4 border-accent-500 pl-3 text-sm">{h.guiWindows}</p>
            )}
            <p className="max-w-3xl text-sm">{h.createText[source]}</p>
            <Commands text={c.create} />
            {source === 'vmware' && (
              <p className="max-w-3xl text-sm">
                <InlineCode text={h.gui} /> <span className="font-mono">{c.storage}</span>,{' '}
                <span className="font-mono">{c.network}</span>
              </p>
            )}
          </Step>
          <Step n={4} title={h.look}>
            <ul className="flex max-w-3xl list-disc flex-col gap-1 pl-5 text-sm">
              {h.looks.map((x, i) => (
                <li key={x}>{i === 1 && v.address ? `${x} (${v.address})` : x}</li>
              ))}
            </ul>
            <a
              href="#moves-help"
              onClick={(e) => {
                e.preventDefault();
                document
                  .querySelector('[data-section="moves-help"]')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="w-fit text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
            >
              {m.help.title}
            </a>
          </Step>
          <Step n={5} title={h.finish}>
            <p className="max-w-3xl text-sm">{h.finishText}</p>
            <Commands text={c.finish} />
          </Step>
          {c.virtio && (
            <Step n={6} title={h.virtio}>
              <p className="max-w-3xl text-sm">{h.virtioText}</p>
              <Commands text={c.virtio[0]} />
              <p className="max-w-3xl text-sm">{h.virtioThen}</p>
              <Commands text={c.virtio[1]} />
            </Step>
          )}
        </ol>
      )}
      {!v.dc && (
        <section
          className={`flex flex-col gap-2 border-l-4 pl-3 ${v.state === 'back' ? 'border-red-500' : 'border-slate-400 dark:border-slate-600'}`}
        >
          <h4 className="text-sm font-semibold">{h.goBack}</h4>
          <p className="max-w-3xl text-sm">
            <InlineCode text={h.goBackText[source]} />
          </p>
          <Commands text={c.back} />
        </section>
      )}
      <Field label={m.note} className="max-w-3xl">
        {(id) => (
          <input
            id={id}
            value={v.note}
            maxLength={1000}
            onChange={(e) => onChange({ note: e.target.value })}
            className={inputClass}
          />
        )}
      </Field>
      <Button
        variant="ghost"
        className="w-fit text-xs!"
        onClick={() => {
          if (window.confirm(m.actions.removeConfirm(v.name))) onRemove();
        }}
      >
        {m.actions.remove}
      </Button>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1.5">
      <h4 className="text-sm font-semibold">
        {n}. {title}
      </h4>
      {children}
    </li>
  );
}
