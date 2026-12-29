import { HardDrive, TriangleAlert } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { dataPools, poolSteps } from '../../engine/poolRepair.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { commandsIn } from '../../lib/stepCommands.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { CommandStep } from '../operation/CommandStep.tsx';
import { Fold } from '../ui/Fold.tsx';
import { inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

/** A disk of a ZFS pool beside the system: no change of the design, only the steps on its server. */
export function PoolRepairCard() {
  const servers = useProject((s) => s.servers);
  const pools = useMemo(() => dataPools(Object.values(currentReads(servers))), [servers]);
  const locale = useLocale();
  const T = useT();
  const t = T.projects.change.poolRepair;
  const { states } = T.storage.step.ssdWear;
  const [chosen, setChosen] = useState<string | null>(null);
  const heading = useId();
  const pool = pools.find((p) => p.key === chosen) ?? pools[0];
  if (!pool) return null;
  return (
    <li
      data-change-card="pool-disk"
      aria-labelledby={heading}
      className="flex min-w-0 flex-col gap-2 md:col-span-2 rounded-sm border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <h3 id={heading} className="flex items-center gap-2 text-sm font-semibold">
        <HardDrive aria-hidden className="h-4 w-4 shrink-0 text-accent-700 dark:text-accent-400" />
        {t.title}
      </h3>
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.text}</p>
      <label className="flex w-fit max-w-full flex-col gap-1 text-sm font-medium">
        {t.which}
        <select
          value={pool.key}
          onChange={(e) => setChosen(e.target.value)}
          className={`${inputClass} w-auto! font-normal`}
        >
          {pools.map((p) => (
            <option key={p.key} value={p.key}>
              {t.option(p.name, p.host, p.well === false)}
            </option>
          ))}
        </select>
      </label>
      {pool.well === false && (
        <p className="flex items-start gap-1.5 text-sm font-medium text-red-700 dark:text-red-400">
          <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          {t.bad}
        </p>
      )}
      {pool.suspects.length > 0 && (
        <div className="text-sm">
          <p>{t.suspects}</p>
          <ul className="mt-1 list-disc pl-5">
            {pool.suspects.map((d) => (
              <li key={d.name}>
                <span className="font-mono">{d.name}</span> · {t.serial(d.serial)} · {d.model} ·{' '}
                {states[d.state]}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Fold key={pool.key} title={t.stepsTitle} startsOpen={pool.well === false}>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
          {poolSteps(pool, locale).map((x) => (
            <li key={x}>
              <CommandStep commands={commandsIn(x)}>
                <InlineCode text={x} />
              </CommandStep>
            </li>
          ))}
        </ol>
      </Fold>
    </li>
  );
}
