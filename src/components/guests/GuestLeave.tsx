// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  Info as InfoIcon,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  arrived,
  leaveCommands,
  leaveFindings,
  leaveNow,
  mayStayOn,
  needsAddress,
  suggestLeaving,
  type LeaveNote,
} from '../../engine/clusterMove.ts';
import { serversRun } from '../../engine/guestLoad.ts';
import { guestNetworks, guestStorages } from '../../engine/guestGuide.ts';
import { guestDiskGb } from '../../engine/guestList.ts';
import { planNetwork } from '../../engine/networkGenerator.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash, useRoute } from '../../lib/hashNav.ts';
import { integerParser, zodParser } from '../../lib/parsers.ts';
import { GuestAddressSchema, LEAVE_STEPS, type Guest, type Leaving, type LeaveStep } from '../../model/guests.ts'; // prettier-ignore
import { MAX_VMID } from '../../model/schema.ts';
import { projectLibrary } from '../../store/projectLibrary.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { useMoveTargets } from '../customers/useFitClusters.ts';
import { Banner } from '../ui/Banner.tsx';
import { Box } from '../ui/Box.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { QuietContext } from '../ui/short.ts';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { useGuestActions } from './useGuestActions.ts';

const parseAddress = zodParser(GuestAddressSchema);
const parseId = integerParser(100, MAX_VMID);
const LEVELS = {
  stop: { icon: CircleAlert, tone: 'text-red-700 dark:text-red-400' },
  do: { icon: TriangleAlert, tone: 'text-amber-800 dark:text-amber-300' },
  know: { icon: InfoIcon, tone: 'text-slate-600 dark:text-slate-400' },
} as const;

/** The way of one guest to another cluster of the same customer, one step at a time. */
export function GuestLeave({ guest }: { guest: Guest }) {
  const T = useT();
  const t = T.leave;
  const locale = useLocale();
  const [, navigate] = useRoute();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const saveGuest = useProject((s) => s.saveGuest);
  const { live: read, open } = useGuestActions();
  const { targets, link } = useMoveTargets();
  const [failed, setFailed] = useState('');
  const live = read?.guests.find((g) => g.id === guest.id) ?? null;
  const kept = guest.leaving;
  const to = targets.find((x) => x.id === kept?.project) ?? (kept ? undefined : targets[0]);
  const v = useMemo(
    () => (to ? (kept ?? suggestLeaving(guest, config, to, link)) : null),
    [kept, guest, config, to, link],
  );
  const label = `${guest.id} (${guest.name})`;
  const save = (next: Leaving) => saveGuest({ ...guest, leaving: next }, guest.id);
  const forget = () => {
    const stays = { ...guest };
    delete stays.leaving;
    saveGuest(stays, guest.id);
  };
  const head = (
    <header className="flex flex-col gap-2">
      <a
        href={toHash({ view: 'guests', guest: guest.id })}
        className="inline-flex w-fit items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {t.back(guest.name)}
      </a>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{t.title(label)}</h1>
        {kept && (
          <Button
            icon={<X className="h-4 w-4" aria-hidden />}
            onClick={() => {
              forget();
              open(guest.id);
            }}
          >
            {t.cancel}
          </Button>
        )}
      </div>
      <p className="max-w-3xl text-sm">{t.trust}</p>
    </header>
  );
  const choose = (id: string) => {
    const next = targets.find((x) => x.id === id);
    if (next) save(suggestLeaving(guest, config, next, link));
  };
  const cluster = (
    <Field label={t.to}>
      {(id) => (
        <select
          id={id}
          value={to?.id ?? ''}
          onChange={(e) => choose(e.target.value)}
          className={`${inputClass} max-w-md`}
        >
          {!to && <option value="">{t.choose}</option>}
          {targets.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  if (!to || !v)
    return (
      <>
        {head}
        {targets.length === 0 && !kept ? (
          <Banner tone="info" title={t.none} />
        ) : (
          <>
            <Banner tone="warning" title={t.gone(kept?.name ?? '')} />
            {targets.length > 0 && <Box title={t.where}>{cluster}</Box>}
          </>
        )}
      </>
    );

  const set = (patch: Partial<Leaving>) => {
    const next = { ...v, ...patch };
    // What was done for something else has to be done again.
    if (!patch.done) next.done = [];
    if (!mayStayOn(guest, config, to, next, link)) delete next.online;
    save(next);
  };
  const plan = planNetwork(config);
  const there = guestNetworks(to.config, planNetwork(to.config), locale);
  const here = guestNetworks(config, plan, locale);
  const readdress = needsAddress(guest, to, v);
  const findings = leaveFindings(guest, live, config, to, v, link);
  const stopped = findings.some((f) => f.level === 'stop');
  const commands = leaveCommands(guest, live, config, to, v, link);
  const now = leaveNow(v);
  const noteOf = (id: LeaveNote) =>
    id === 'size'
      ? t.notes.size(T.common.num(String(Math.round(guestDiskGb(guest)))), v.storage)
      : t.notes[id];
  const titleOf = (s: LeaveStep) =>
    s === 'open' && v.way === 'direct' ? t.steps.openDirect : t.steps[s];
  const manager = config.manager ?? to.config.manager;
  const name = config.meta.name;
  /** Neither has servers yet: there is nothing to copy, only two plans. */
  const paper = !live && !guest.seen && !serversRun(config, servers) && !to.config.meta.running;
  const finish = () => {
    setFailed('');
    const came = arrived(guest, to, v);
    if (paper) {
      delete came.seen;
      delete came.cameAt;
    }
    const next = came;
    projectStore.getState().removeGuest(guest.id);
    if (!to.may) return navigate({ view: 'guests' });
    const r = projectLibrary().switchTo(to.id);
    if (!r.ok) {
      // Better on both lists than on none.
      projectStore.getState().saveGuest(guest);
      return setFailed(r.error);
    }
    projectStore.getState().saveGuest(next);
    navigate({ view: 'guests', guest: next.id });
  };
  const words: Record<LeaveStep, string> = {
    ready: commands.ready.length > 0 ? t.readyText : t.readyNone,
    open:
      commands.open.length > 0
        ? ''
        : commands.copy.some((c) => c.id === 'file')
          ? t.openFile
          : t.openNone,
    copy: v.way === 'direct' && manager ? t.manager(manager.address) : '',
    look: t.lookText,
    finish: t.finishText,
  };
  return (
    <QuietContext value={true}>
      {head}
      <Box title={t.where}>
        {cluster}
        <Segmented
          label={t.way}
          hint={
            <span className="flex flex-col gap-1.5">
              {(['direct', 'backup'] as const).map((w) => (
                <span key={w}>
                  <span className="font-medium">{t.ways[w]}:</span> {t.wayHint[w]}
                </span>
              ))}
            </span>
          }
          value={v.way}
          onChange={(way) => set({ way })}
          options={(['direct', 'backup'] as const).map((value) => ({
            value,
            label: t.ways[value],
            disabled: value === 'direct' && link === 'none',
          }))}
        />
        {link === 'none' && <p className="max-w-3xl text-sm">{t.notConnected}</p>}
        {mayStayOn(guest, config, to, v, link) && (
          <Toggle
            label={t.online}
            description={t.onlineHint}
            checked={v.online === true}
            onChange={(on) => {
              const next = { ...v, done: [] };
              delete next.online;
              save(on ? { ...next, online: true } : next);
            }}
          />
        )}
      </Box>
      <Box title={t.gets}>
        <PanelRow bare cols={2}>
          <Field label={t.id} hint={t.idHint}>
            {(id, describedBy) => (
              <ValidatedInput
                id={id}
                describedBy={describedBy}
                mono
                value={v.id}
                parse={parseId}
                onCommit={(next) => set({ id: next })}
              />
            )}
          </Field>
          <Pick
            label={t.storage}
            value={v.storage}
            options={guestStorages(to.config, guest.kind === 'container').map((s) => ({
              ...{ id: s.id, label: s.id },
            }))}
            empty={t.choose}
            onChange={(storage) => set({ storage })}
          />
          {v.nets.map((net, i) => {
            const old = i === 0 ? guest.network : (guest.nets[i - 1]?.network ?? '');
            return (
              <Pick
                key={i}
                label={t.net(old || (here[0]?.id ?? ''))}
                value={net}
                options={there}
                empty={t.choose}
                onChange={(next) => set({ nets: v.nets.map((x, k) => (k === i ? next : x)) })}
              />
            );
          })}
          {readdress && (
            <Field label={t.address} hint={t.addressHint(guest.address)}>
              {(id, describedBy) => (
                <ValidatedInput
                  id={id}
                  describedBy={describedBy}
                  mono
                  value={v.address}
                  parse={parseAddress}
                  placeholder="10.20.30.40/24"
                  onCommit={(address) => set({ address })}
                />
              )}
            </Field>
          )}
        </PanelRow>
      </Box>
      <Box title={t.before}>
        {(['stop', 'do', 'know'] as const).map((level) => {
          const list = findings.filter((f) => f.level === level);
          if (list.length === 0) return null;
          const { icon: Icon, tone } = LEVELS[level];
          return (
            <div key={level} className="flex flex-col gap-1.5">
              <h3 className={`text-sm font-semibold ${tone}`}>
                {level === 'stop' ? t.stop : level === 'do' ? t.toDo : t.toKnow}
              </h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                {list.map((f) => (
                  <li key={f.id} className="flex items-start gap-2">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden />
                    <span className="max-w-3xl">{noteOf(f.id)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </Box>
      {paper && (
        <Box title={t.paper}>
          <p className="max-w-3xl text-sm">{t.paperText}</p>
          <Button
            variant="primary"
            className="w-fit"
            disabled={stopped}
            icon={<Check className="h-4 w-4" aria-hidden />}
            onClick={finish}
          >
            {to.may ? t.paperGo(to.name) : t.endOnly}
          </Button>
        </Box>
      )}
      <ol className={`flex flex-col gap-2 ${paper ? 'hidden' : ''}`}>
        {LEAVE_STEPS.map((s, i) => {
          const done = v.done.includes(s);
          const next = LEAVE_STEPS[i + 1];
          const before = LEAVE_STEPS.slice(0, i).some((x) => !v.done.includes(x));
          return (
            <li key={s}>
              <GuidePart
                id={`leave ${s}`}
                label={String(i + 1)}
                title={titleOf(s)}
                state={done ? 'done' : s === now ? 'now' : 'later'}
                startsOpen={s === now}
                {...(stopped && !done ? { locked: t.stop } : {})}
              >
                {words[s] && <p className="max-w-3xl text-sm">{words[s]}</p>}
                {commands[s].length > 0 && (
                  <ol className="flex flex-col gap-4">
                    {commands[s].map((c, n) => (
                      <li key={c.id} className="flex flex-col gap-1">
                        <p className="w-fit rounded-sm bg-slate-500/10 px-2 py-0.5 text-[13px] font-medium">
                          {c.on === 'there'
                            ? t.sides.there(to.name)
                            : live
                              ? t.sides.node(live.node, name)
                              : t.sides.here(name)}
                        </p>
                        <p className="text-sm">
                          <span className="mr-1.5 font-semibold">
                            {String.fromCharCode(97 + n)})
                          </span>
                          <InlineCode
                            text={c.id === 'stop' && v.online ? t.parts.stopOnline : t.parts[c.id]}
                          />
                        </p>
                        <Commands text={c.text} className="" />
                      </li>
                    ))}
                  </ol>
                )}
                {s === 'finish' && (
                  <p className="max-w-3xl text-sm">
                    {to.may ? t.endText(to.name) : t.endOnlyText(to.name)}
                  </p>
                )}
                {s === 'finish' ? (
                  <Button
                    variant={s === now ? 'primary' : 'secondary'}
                    className="w-fit"
                    disabled={before}
                    icon={<Check className="h-4 w-4" aria-hidden />}
                    onClick={finish}
                  >
                    {to.may ? t.end(to.name) : t.endOnly}
                  </Button>
                ) : done ? (
                  <Button
                    variant="ghost"
                    className="w-fit"
                    onClick={() => set({ done: v.done.filter((x) => LEAVE_STEPS.indexOf(x) < i) })}
                  >
                    {t.undo}
                  </Button>
                ) : (
                  <Button
                    variant={s === now ? 'primary' : 'secondary'}
                    className="w-fit"
                    disabled={before}
                    icon={<ArrowRight className="h-4 w-4" aria-hidden />}
                    onClick={() => set({ done: [...v.done, s] })}
                  >
                    {t.next(titleOf(next!))}
                  </Button>
                )}
              </GuidePart>
            </li>
          );
        })}
      </ol>
      {failed && <Banner tone="error" title={failed} />}
    </QuietContext>
  );
}

function Pick({
  label,
  value,
  options,
  empty,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { id: string; label: string }[];
  empty: string;
  onChange: (id: string) => void;
}) {
  return (
    <Field label={label}>
      {(id) => (
        <select
          id={id}
          value={options.some((o) => o.id === value) ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} font-mono`}
        >
          {!options.some((o) => o.id === value) && <option value="">{empty}</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** On the page of the guest: that it is on its way, and where it stands. */
export function OnItsWay({ guest }: { guest: Guest }) {
  const t = useT().leave;
  const [, navigate] = useRoute();
  const v = guest.leaving;
  if (!v) return null;
  const now = leaveNow(v);
  const step = now ? LEAVE_STEPS.indexOf(now) + 1 : LEAVE_STEPS.length;
  return (
    <Banner tone="info" title={t.on(v.name, step, LEAVE_STEPS.length)}>
      <span className="mt-2 block">
        <Button
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={() => navigate({ view: 'guests', guest: guest.id, leave: true })}
        >
          {t.goOn}
        </Button>
      </span>
    </Banner>
  );
}
