// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isHalfway, standOf } from '../../engine/moves.ts';
import { Check, CheckCheck, ChevronRight, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { guestNetworks } from '../../engine/guestGuide.ts';
import { downtime, moveHints, sizeGb, stepsDone, stepsOf } from '../../engine/moves.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { integerParser, zodParser, type ParseResult } from '../../lib/parsers.ts';
import { scrollBehavior } from '../../lib/scroll.ts';
import { localDay } from '../../lib/routines.ts';
import { MoveSchema, type Move } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Fold } from '../ui/Fold.tsx';
import { StepText } from '../ui/StepText.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { MoveWay } from './MoveWay.tsx';
import { useSpan } from './useSpan.ts';
import { Unfold } from '../ui/Unfold.tsx';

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
const macOf = zodParser(MoveSchema.shape.mac);
const parseMac = (text: string): ParseResult<string> =>
  macOf(text.trim().toUpperCase().replaceAll('-', ':'));
const STATE: Record<ReturnType<typeof standOf>, string> = {
  halfway: 'bg-red-500/15 text-red-900 dark:text-red-200',
  planned: 'bg-slate-500/15',
  moved: 'bg-amber-500/20 text-amber-900 dark:text-amber-200',
  confirmed: 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-200',
  back: 'bg-red-500/15 text-red-900 dark:text-red-200',
};

/** Steps still open. */
const openSteps = (v: Move) => stepsOf(v).filter((x) => !stepsDone(v).has(x)).length;

/** One VM: what it is, how long it stands still, what is special, and, opened, how it moves. */
export function MoveRow({
  move: v,
  onChange,
  onRemove,
  first = false,
  stay,
  evenings,
  onEvening,
  fresh = false,
}: {
  move: Move;
  onChange: (patch: Partial<Move>) => void;
  onRemove: () => void;
  /** It is its turn. */
  first?: boolean;
  /** Just added by hand: it opens, as its details have to be filled in. */
  fresh?: boolean;
  /** Just put on another evening: its choice has the focus, and it is open if it was. */
  stay?: 'open' | 'closed' | undefined;
  /** So many evenings are planned. */
  evenings: number;
  onEvening: (evening: number, open: boolean) => void;
}) {
  const t = useT();
  const m = t.moves;
  const span = useSpan();
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  // One that stands still on both sides is what somebody comes here for.
  const [open, setOpen] = useState(stay ? stay === 'open' : fresh || isHalfway(v));
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (stay) row.current?.querySelector<HTMLElement>('[data-part="evening"]')?.focus();
  }, [stay]);
  useEffect(() => {
    if (!fresh || stay) return;
    row.current?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    row.current?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
  }, [fresh, stay]);
  const [asking, setAsking] = useState(false);
  const [returning, setReturning] = useState(false);
  /** Confirmed is not finished: it may not start by itself yet. */
  const left = v.state === 'confirmed' ? openSteps(v) : 0;
  const [who, setWho] = useState(v.who);
  const all = stepsOf(v).length;
  const over = stepsOf(v).filter((x) => stepsDone(v).has(x)).length;
  const hints = moveHints(v, config, guestNetworks(config, useNetworkPlan()));
  const time = downtime(v, config);
  const gb = sizeGb(v);
  const today = localDay(new Date());
  return (
    <li ref={row} className="flex scroll-mt-24 flex-col gap-3 py-2.5" data-move={v.name}>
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
        {v.state !== 'confirmed' && (
          <select
            data-part="evening"
            aria-label={`${m.fields.evening}: ${v.name}`}
            value={v.evening}
            onChange={(e) => onEvening(Number(e.target.value), open)}
            className={`${inputClass} w-auto!`}
          >
            <option value={0}>{m.evenings.none}</option>
            {Array.from({ length: Math.min(999, evenings + 1) }, (_, i) => (
              <option key={i} value={i + 1}>
                {i === evenings ? m.evenings.more(i + 1) : m.evenings.n(i + 1)}
              </option>
            ))}
          </select>
        )}
        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATE[standOf(v)]}`}>
          {m.states[standOf(v)]}
          {v.day &&
            `, ${new Date(`${v.day}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' })}`}
          {v.state === 'confirmed' && v.who && ` (${v.who})`}
        </span>
        <span className="flex flex-wrap gap-1.5">
          {(v.state === 'planned' || v.state === 'back') &&
            (v.dc ? (
              <Button
                icon={<Check className="h-4 w-4" aria-hidden />}
                onClick={() => onChange({ state: 'moved', day: today })}
              >
                {m.actions.built}
                <span className="sr-only">: {v.name}</span>
              </Button>
            ) : (
              !open && (
                <Button variant={first ? 'primary' : 'secondary'} onClick={() => setOpen(true)}>
                  {over > 0 ? m.actions.goOn(over, all) : m.actions.open}
                  <span className="sr-only">: {v.name}</span>
                </Button>
              )
            ))}
          {v.state === 'moved' && (v.dc || !open) && (
            <Button
              variant="primary"
              icon={<CheckCheck className="h-4 w-4" aria-hidden />}
              onClick={() => setAsking(!asking)}
            >
              {m.actions.confirmed}
              <span className="sr-only">: {v.name}</span>
            </Button>
          )}
          {left > 0 && !open && (
            <Button onClick={() => setOpen(true)}>
              {m.stepsLeft(left)}
              <span className="sr-only">: {v.name}</span>
            </Button>
          )}
          {(v.state === 'moved' || v.state === 'confirmed') && !v.dc && !returning && (
            <Button
              variant="ghost"
              icon={<Undo2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                setOpen(true);
                // It counts as back once somebody says so, not with this click.
                setReturning(true);
              }}
            >
              {m.actions.back}
              <span className="sr-only">: {v.name}</span>
            </Button>
          )}
          {/* One that has moved is part of what happened: it only goes from its details. */}
          {(v.state === 'planned' || v.state === 'back') && (
            <Button
              variant="ghost"
              aria-label={`${m.actions.remove}: ${v.name}`}
              title={m.actions.remove}
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                if (window.confirm(m.actions.removeConfirm(v.name))) onRemove();
              }}
            />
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
      <Unfold open={open}>
        <How
          move={v}
          hints={hints}
          onChange={onChange}
          onRemove={onRemove}
          returning={returning}
          onReturn={(back) => {
            setReturning(false);
            if (back) onChange({ state: 'back', day: today, who: '', done: [] });
          }}
        />
      </Unfold>
    </li>
  );
}

/** Everything about moving this one, with its own values in every command. */
function How({
  move: v,
  hints,
  onChange,
  onRemove,
  returning,
  onReturn,
}: {
  move: Move;
  returning: boolean;
  onReturn: (back: boolean) => void;
  hints: ReturnType<typeof moveHints>;
  onChange: (patch: Partial<Move>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const m = t.moves;
  const h = m.how;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const networks = guestNetworks(config, plan);
  const [unknown] = useState(() => hints.some((x) => x === 'system' || x === 'size'));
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
      <Fold
        title={h.details}
        text={h.detailsText}
        // It stays as it was while somebody fills it in.
        startsOpen={unknown}
      >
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
          <Field label={m.fields.cores} hint={v.cores === 0 ? m.fields.unknown : undefined}>
            {(id, hint) => (
              <NumberStepper
                id={id}
                describedBy={hint}
                value={v.cores}
                min={0}
                max={512}
                onChange={(cores) => onChange({ cores })}
              />
            )}
          </Field>
          <Field label={m.fields.memory} hint={v.memoryGb === 0 ? m.fields.unknown : undefined}>
            {(id, hint) => (
              <NumberStepper
                id={id}
                describedBy={hint}
                value={v.memoryGb}
                min={0}
                max={4096}
                onChange={(memoryGb) => onChange({ memoryGb })}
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
          <Field
            label={m.fields.network}
            hint={m.fields.networkHint(v.oldNetwork)}
            className="w-72"
          >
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
          <Field label={m.fields.mac} hint={m.fields.macHint} className="w-56">
            {(id, hint) => (
              <ValidatedInput
                id={id}
                describedBy={hint}
                value={v.mac}
                parse={parseMac}
                // Whoever enters it wants to keep it.
                onCommit={(mac) => onChange({ mac, keepMac: mac !== '' })}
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
      </Fold>
      {hints.map((id) => (
        <StepText
          key={id}
          text={m.hints[id].text}
          className="border-l-4 border-amber-500 pl-3 text-sm"
        />
      ))}
      {v.dc ? (
        <p className="text-sm font-medium">{h.dc}</p>
      ) : (
        <MoveWay
          // Back and once more: what was pasted then is no longer right.
          key={v.state === 'back' ? 'back' : 'way'}
          move={v}
          returning={returning}
          onReturn={onReturn}
          onStep={(step, over) => {
            const left = (v.done ?? []).filter((x) => x !== step);
            onChange({
              done: over ? [...left, step] : left,
              // It runs here from now on.
              ...(over && step === 'make' && v.state !== 'confirmed' && { state: 'moved', day: localDay(new Date()) }), // prettier-ignore
              ...(!over && step === 'make' && v.state === 'moved' && { state: 'planned' }),
            });
          }}
          onConfirm={(who) => onChange({ state: 'confirmed', day: localDay(new Date()), who })}
        />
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
