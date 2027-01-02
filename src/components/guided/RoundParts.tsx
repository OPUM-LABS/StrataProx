// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { serverStates } from '../../engine/serverState.ts';
import { mostGuestsGone } from '../../lib/operation.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { ArrowLeft, Check } from 'lucide-react';
import { useState } from 'react';
import { nooutSet, backBlocks, currentServer, emptyBlocks, giveUpBlocks, seenRunning, setNoout, unsetNoout, usesHa, withStill } from '../../engine/updateRound.ts'; // prettier-ignore
import type { RoundKind } from '../../lib/serviceTypes.ts';
import { useT } from '../../i18n/index.ts';
import type { ProjectConfig, UpdateRound } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { ReadLine } from '../service/ReadLine.tsx';
import { Blocks } from './Blocks.tsx';
import { stillOn, useRunning, wentThrough } from './roundJob.ts';
import { RunStep } from './RunStep.tsx';

/** What every round through the servers has: updates, and new names for the network cards. */

export interface PartProps {
  kind: Exclude<RoundKind, 'restore' | 'services'>;
  /** Its number. */
  node: number;
  round: UpdateRound;
  config: ProjectConfig;
  /** The server it is the turn of. */
  host: string;
  onNext: () => void;
}

export function Next({
  label,
  onNext,
  quiet,
}: {
  label: string;
  onNext: () => void;
  quiet?: boolean;
}) {
  return (
    <div>
      <Button
        variant={quiet ? 'secondary' : 'primary'}
        icon={<Check className="h-4 w-4" aria-hidden />}
        onClick={onNext}
      >
        {label}
      </Button>
    </div>
  );
}

/** One step back in the round; `to` names where it leads. */
export function BackStep({ to, onBack }: { to: string; onBack: () => void }) {
  const t = useT().guided.run;
  return (
    <Button
      variant="ghost"
      title={t.backNote}
      icon={<ArrowLeft className="h-4 w-4" aria-hidden />}
      onClick={onBack}
    >
      {t.back(to)}
    </Button>
  );
}

/** Tells Ceph to leave the data alone while servers restart, or takes that back. */
export function Noout({
  kind,
  config,
  node,
  host,
  off = false,
}: Pick<PartProps, 'kind' | 'config' | 'node' | 'host'> & { off?: boolean }) {
  const T = useT().guided;
  const t = T.updates;
  const servers = useProject((s) => s.servers);
  const since = useProject((s) => (s.updateRound ?? s.nicRound)?.startedAt);
  const commands = off ? unsetNoout(config) : setNoout(config);
  if (!commands) return null;
  const read = Object.values(currentReads(servers)).map((f) => f.collectedAt).sort().at(-1); // prettier-ignore
  // Read since the round began, and the flag is gone.
  if (off && since && read && Date.parse(read) > Date.parse(since) && !nooutSet(servers))
    return <p className="text-sm">{T.run.ok['noout-off']}</p>;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{off ? t.finish.noout : t.noout}</p>
      <RunStep kind={kind} step={off ? 'noout-off' : 'noout'} node={node} host={host}>
        <Commands text={commands} />
      </RunStep>
    </div>
  );
}

export function Texts({ lines }: { lines: string[] }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  );
}

/** Gets the running guests off the server it is the turn of. */
export function Empty({
  kind,
  node,
  round,
  config,
  host,
  onNext,
  onPlan,
}: Omit<PartProps, 'onNext'> & {
  /** Those that still run there, as far as anybody knows. */
  onNext: (still: string[]) => void;
  onPlan: (round: UpdateRound) => void;
}) {
  const t = useT().guided.updates;
  const jobs = useRunning();
  const servers = useProject((s) => s.servers);
  const went = wentThrough(jobs, 'empty', node);
  const seen = seenRunning(round, host, config, servers);
  const told = stillOn(jobs, node);
  const still = told.length > 0 ? told : (seen ?? []);
  // Came here since the last read: the plan does not have them yet.
  const wider = withStill(round, host, still, config, servers);
  const isNew = emptyBlocks(wider, host, config)[0]?.commands !== emptyBlocks(round, host, config)[0]?.commands; // prettier-ignore
  const mine = round.guests.filter((g) => g.node === host);
  const by = (how: (typeof mine)[number]['how']) => mine.filter((g) => g.how === how);
  const blocks = emptyBlocks(round, host, config);
  /** The read found hardly any of the guests: then it does not say that this server is empty. */
  const guests = useProject((s) => s.guests);
  const unsure = mostGuestsGone({ config, servers, guests }) !== null;
  return (
    <>
      <Texts
        lines={[
          mine.length > 0 ? t.empty.text(mine.length) : unsure ? t.empty.unsure : t.empty.none,
          ...(by('ha').length > 0 ? [t.empty.ha(by('ha').length)] : []),
          ...(by('move').length > 0 ? [t.empty.move(by('move').length)] : []),
          ...(mine.some((g) => g.how !== 'stop' && g.type === 'container')
            ? [t.empty.container]
            : []),
          ...(by('stop').length > 0
            ? [t.empty.stop(by('stop').map((g) => `${g.name} (${g.id})`).join(', '))] // prettier-ignore
            : []),
        ]}
      />
      {blocks.length > 0 && (
        <RunStep kind={kind} step="empty" node={node} host={host} primary>
          <Blocks blocks={blocks} />
          {mine.length > 0 && (
            <div>
              <p className="text-sm">{t.empty.wait}</p>
              <Commands text={'qm list | grep running\npct list | grep running'} />
            </div>
          )}
        </RunStep>
      )}
      {still.length > 0 && (
        <Banner tone="error" title={t.empty.still(still.join(', '))}>
          {isNew ? t.empty.moreText : t.empty.stillText}
          {isNew && (
            <span className="mt-2 block">
              <Button onClick={() => onPlan(wider)}>{t.empty.more}</Button>
            </span>
          )}
        </Banner>
      )}
      {/* Nobody has to say that it is empty where a read can: only who switches it off knows better. */}
      {mine.length > 0 && !went && still.length === 0 && seen === null && (
        <div className="flex flex-col gap-1 text-sm">
          <p>{t.empty.look}</p>
          <ReadLine primary={jobs === null} />
        </div>
      )}
      <Next
        label={
          still.length > 0
            ? t.empty.anyway
            : went || (!unsure && (mine.length === 0 || seen !== null))
              ? t.empty.done
              : t.empty.unseen
        }
        onNext={() => onNext(still)}
        quiet={!went && (unsure || (mine.length > 0 && (seen === null || still.length > 0)))}
      />
    </>
  );
}

/** And back again. */
export function Back({ kind, node, round, config, host, onNext }: PartProps) {
  const t = useT().guided.updates;
  const jobs = useRunning();
  const blocks = backBlocks(round, host, config);
  const mine = round.guests.filter((g) => g.node === host);
  const has = (how: (typeof mine)[number]['how']) => mine.some((g) => g.how === how);
  const lines = [
    ...(usesHa(round, config) ? [t.backText.ha] : []),
    ...(has('move') ? [t.backText.move] : []),
    ...(has('stop') ? [t.backText.stop] : []),
  ];
  return (
    <>
      <Texts lines={lines.length > 0 ? lines : [t.backText.none]} />
      {blocks.length > 0 && (
        <RunStep kind={kind} step="back" node={node} host={host} primary>
          <Blocks blocks={blocks} />
        </RunStep>
      )}
      <Next
        label={t.backText.done}
        onNext={onNext}
        quiet={jobs !== null && blocks.length > 0 && !wentThrough(jobs, 'back', node)}
      />
    </>
  );
}

/** The way out in the middle: what is moved or switched has to go back first. */
export function GiveUp({
  kind,
  hostOf,
  round,
  config,
  text,
  onGo,
}: {
  kind: PartProps['kind'];
  hostOf: (node: number) => string;
  round: UpdateRound;
  config: ProjectConfig;
  /** What stays as it is, and what the commands below do. */
  text?: string;
  onGo: () => void;
}) {
  const t = useT().guided.updates.giveUp;
  const servers = useProject((s) => s.servers);
  const [open, setOpen] = useState(false);
  const all = giveUpBlocks(round, config, servers);
  const node = currentServer(round);
  const one = round.for === 'maintenance';
  /** Nobody brings guests back to a server that is off. */
  const isOff = node !== null && serverStates({ config, servers, updateRound: round }).some((s) => s.node === node && (s.is === 'off' || s.is === 'out')); // prettier-ignore
  const blocks = isOff ? all.filter((b) => b.on === '') : all;
  const at = { kind, config, node: node ?? round.order[0]!, host: hostOf(node ?? round.order[0]!) };
  if (!open)
    return (
      <div>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t.title}
        </Button>
      </div>
    );
  return (
    <section className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-300 p-4 dark:border-slate-700">
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="text-sm">
        {text ?? (blocks.length > 0 ? (one ? t.one : t.text) : one ? t.oneNothing : t.nothing)}
      </p>
      {isOff && <p className="text-sm">{t.isOff(hostOf(node))}</p>}
      {node !== null && blocks.some((b) => b.on !== '') && (
        <RunStep kind={kind} step="back" node={node} host={hostOf(node)}>
          <Blocks blocks={blocks.filter((b) => b.on !== '')} />
        </RunStep>
      )}
      <Noout {...at} off />
      {blocks.length > 0 && (
        <>
          <p className="text-sm">{t.read}</p>
          <ReadLine />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onGo}>{blocks.length > 0 ? t.goBack : t.go}</Button>
        {blocks.length > 0 && (
          <Button variant="ghost" onClick={onGo}>
            {t.goLeave}
          </Button>
        )}
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t.keep}
        </Button>
      </div>
    </section>
  );
}
