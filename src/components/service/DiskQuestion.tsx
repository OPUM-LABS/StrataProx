// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useT } from '../../i18n/index.ts';
import type { DeployQuestion } from '../../lib/serviceTypes.ts';
import { usedDisksOf, type DiskContent } from '../../lib/usedDisks.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';

/** The cluster script asks with it which empty disks become OSDs. */
export const OSD_TAG = 'osd';

/**
 * Which old data disks to clear, or which empty ones Ceph gets. Of the old ones none is chosen to
 * begin with, of the empty ones all, as the plan wants them. It takes the typed name of
 * the server; the script on the server looks at each chosen disk again before it clears it.
 */
export function DiskQuestion({
  question: q,
  open,
  waiting = false,
  onAnswer,
}: {
  question: DeployQuestion;
  open: boolean;
  /** The server cannot be reached at the moment. */
  waiting?: boolean;
  onAnswer: (id: number, text: string) => Promise<void>;
}) {
  const t = useT().service.deploy.disks;
  const shared = useT().service.deploy.question;
  const locale = useLocale();
  const osd = q.tag === OSD_TAG;
  const disks = usedDisksOf(q.text);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(osd ? disks.map((d) => d.name) : []),
  );
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const id = useId();
  const off = !open || waiting || sending;
  const size = (bytes: number) => {
    const [n, unit] = bytes >= 1e12 ? [bytes / 1e12, 'TB'] : [bytes / 1e9, 'GB'];
    return `${n.toLocaleString(locale, { maximumFractionDigits: n >= 10 ? 0 : 1 })} ${unit}`;
  };
  const holds = (c: DiskContent) =>
    c.kind === 'zfs'
      ? t.holds.zfs(c.name)
      : c.kind === 'lvm'
        ? t.holds.lvm(c.name)
        : c.kind === 'fs'
          ? t.holds.fs(c.type, c.name)
          : c.kind === 'partitions'
            ? t.holds.partitions(c.count)
            : t.holds[c.kind];
  // It opens where the button was, and what stands above can grow: whoever asked for it sees it,
  // and not under the bar at the top, with the box of the next server below.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!osd) form.current?.scrollIntoView({ block: 'nearest' });
  }, [osd]);
  const send = (answer: string) => {
    setSending(true);
    void onAnswer(q.id, answer).finally(() => setSending(false));
  };
  const toggle = (disk: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(disk);
    else next.delete(disk);
    setChosen(next);
  };
  return (
    <form
      ref={form}
      role="group"
      aria-labelledby={`${id}-title`}
      className="scroll-mt-[calc(var(--header-h,4rem)+var(--guide-room,0px)+1rem)] flex flex-col gap-3 rounded-md border-2 border-amber-500 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!off && chosen.size > 0 && name.trim() === q.host)
          send(disks.flatMap((d) => (chosen.has(d.name) ? [d.name] : [])).join(' '));
      }}
    >
      <p id={`${id}-title`} className="text-sm font-semibold">
        {osd ? t.osd.title(q.host) : t.title(q.host)}
      </p>
      <p className="text-sm">{osd ? t.osd.intro : t.intro}</p>
      <ul className="divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-sm border border-slate-300 dark:divide-slate-800 dark:border-slate-700">
        {disks.map((d) => (
          <li key={d.name}>
            <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
              <input
                type="checkbox"
                checked={chosen.has(d.name)}
                disabled={off}
                onChange={(e) => toggle(d.name, e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-accent-500"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  <span className="font-mono">{d.name}</span> · {size(d.bytes)}
                </span>
                <span className="block text-sm">
                  {osd ? t.osd.empty : d.holds.map(holds).join(', ')}
                </span>
                <span className="block text-xs break-words text-slate-600 dark:text-slate-400">
                  {[d.model, d.serial ? t.serial(d.serial) : t.noSerial]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {chosen.size > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm">
            {shared.erase(q.host)}
          </label>
          <input
            id={id}
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${inputClass} max-w-sm font-mono`}
          />
        </div>
      )}
      {!open && <p className="text-sm">{shared.locked}</p>}
      {open && waiting && <p className="text-sm">{shared.waiting}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="danger"
          disabled={off || chosen.size === 0 || name.trim() !== q.host}
        >
          {osd ? t.osd.use(chosen.size) : t.erase(chosen.size)}
        </Button>
        <Button disabled={off} onClick={() => send('')}>
          {osd ? t.osd.none : t.none}
        </Button>
      </div>
    </form>
  );
}
