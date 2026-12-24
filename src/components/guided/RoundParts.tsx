import { Check } from 'lucide-react';
import { useState } from 'react';
import { backBlocks, emptyBlocks, giveUpBlocks, usesHa } from '../../engine/updateRound.ts';
import { useT } from '../../i18n/index.ts';
import type { ProjectConfig, UpdateRound } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Blocks } from './Blocks.tsx';

/** What every round through the servers has: updates, and new names for the network cards. */

export interface PartProps {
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
export function Empty({ round, config, host, onNext }: PartProps) {
  const t = useT().guided.updates;
  const mine = round.guests.filter((g) => g.node === host);
  const by = (how: (typeof mine)[number]['how']) => mine.filter((g) => g.how === how);
  const blocks = emptyBlocks(round, host, config);
  return (
    <>
      <Texts
        lines={[
          mine.length === 0 ? t.empty.none : t.empty.text(mine.length),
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
      <Blocks blocks={blocks} />
      {mine.length > 0 && (
        <div>
          <p className="text-sm">{t.empty.wait}</p>
          <Commands text={'qm list | grep running\npct list | grep running'} />
        </div>
      )}
      <Next label={t.empty.done} onNext={onNext} />
    </>
  );
}

/** And back again. */
export function Back({ round, config, host, onNext }: PartProps) {
  const t = useT().guided.updates;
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
      <Blocks blocks={backBlocks(round, host, config)} />
      <Next label={t.backText.done} onNext={onNext} />
    </>
  );
}

/** The way out in the middle: what is moved or switched has to go back first. */
export function GiveUp({
  round,
  config,
  text,
  onGo,
}: {
  round: UpdateRound;
  config: ProjectConfig;
  /** What stays as it is, and what the commands below do. */
  text?: string;
  onGo: () => void;
}) {
  const t = useT().guided.updates.giveUp;
  const servers = useProject((s) => s.servers);
  const [open, setOpen] = useState(false);
  const blocks = giveUpBlocks(round, config, servers);
  if (!open)
    return (
      <div>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          {t.title}
        </Button>
      </div>
    );
  return (
    <section className="flex flex-col gap-3 rounded-md border border-slate-300 p-4 dark:border-slate-700">
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="text-sm">{text ?? (blocks.length > 0 ? t.text : t.nothing)}</p>
      <Blocks blocks={blocks} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onGo}>{t.go}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t.keep}
        </Button>
      </div>
    </section>
  );
}
