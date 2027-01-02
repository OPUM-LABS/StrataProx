// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Pencil } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { planStorages, storageDetails, type PlanStorage } from '../../model/extraStorage.ts';
import { StorageIdSchema } from '../../model/schema.ts';
import { idTaken, kindOf, withStorageId } from '../../model/storageEdit.ts';
import { isInUse } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Explained } from '../ui/Explained.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/** What the storage is called in Proxmox VE, to be changed right there. */
export function StorageName({ p }: { p: PlanStorage }) {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeStorages);
  /** The design the servers run by now, when they do: what is there keeps its name. */
  const runs = useProject((s) =>
    s.change ? s.change.before : (s.asRuns ?? (isInUse(s) ? s.config : null)),
  );
  const t = useT().storage;
  const l = t.list;
  const [open, setOpen] = useState(false);
  const there =
    runs !== null && planStorages(runs).some((x) => x.id === p.id && kindOf(x) === kindOf(p));
  const fixed =
    storageDetails(config, p).place === 'system' ? l.nameSystem : there ? l.nameThere : null;
  if (open && !fixed)
    return (
      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <span className="w-52" ref={(el) => el?.querySelector('input')?.focus()}>
          <ValidatedInput
            mono
            value={p.id}
            ariaLabel={t.step.extra.id}
            parse={(text) => {
              const r = StorageIdSchema.safeParse(text);
              if (!r.success) return { ok: false, error: t.step.extra.idFormat };
              const wrong = idTaken(config, p, r.data);
              return wrong
                ? { ok: false, error: t.step.extra.idProblem[wrong](r.data) }
                : { ok: true, value: r.data };
            }}
            onCommit={(id) => change((c) => withStorageId(c, p, id))}
          />
        </span>
        <Button type="submit" icon={<Check className="h-4 w-4" aria-hidden />}>
          {l.nameDone}
        </Button>
      </form>
    );
  const pencil = <Pencil className="h-3.5 w-3.5" aria-hidden />;
  return (
    <h3 className="flex items-center gap-1.5 text-base font-semibold">
      <span translate="no" className="font-mono wrap-anywhere">
        {p.id}
      </span>
      {fixed ? (
        <Explained
          text={fixed}
          ariaLabel={l.rename(p.id)}
          className="cursor-help rounded-sm p-1 text-slate-500 opacity-60 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400"
        >
          {pencil}
        </Explained>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={l.rename(p.id)}
          title={l.rename(p.id)}
          className="cursor-pointer rounded-sm p-1 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          {pencil}
        </button>
      )}
    </h3>
  );
}
