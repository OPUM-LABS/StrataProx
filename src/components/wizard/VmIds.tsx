// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { VmIdRangeSchema, type VmIdRange } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/** `2000-2999`; empty = as Proxmox VE does it. */
const parseVmIds = (text: string): ParseResult<VmIdRange | null> => {
  if (!text.trim()) return { ok: true, value: null };
  const m = /^\s*(\d{1,9})\s*[-–]\s*(\d{1,9})\s*$/.exec(text);
  const r = VmIdRangeSchema.safeParse(m && { from: Number(m[1]), to: Number(m[2]) });
  return r.success
    ? { ok: true, value: r.data }
    : { ok: false, error: 'Two numbers from 100 on, such as 2000-2999' };
};

/** The numbers of the VMs of this cluster, `2000-2999`, so that no other one has them. */
export function VmIds() {
  const vmIds = useProject((s) => s.config.cluster.vmIds);
  const change = useProject((s) => s.changeHardware);
  const b = useT().wizard.load;
  return (
    <Field label={b.vmIds} hint={b.vmIdsHint} field="cluster.vmIds">
      {(id, hint) => (
        <ValidatedInput
          id={id}
          describedBy={hint}
          value={vmIds ?? null}
          format={(v) => (v ? `${v.from}-${v.to}` : '')}
          parse={parseVmIds}
          onCommit={(next) =>
            change((c) => {
              const cluster = { ...c.cluster };
              delete cluster.vmIds;
              return { ...c, cluster: next ? { ...cluster, vmIds: next } : cluster };
            })
          }
          placeholder={b.vmIdsExample}
          className="max-w-56"
          mono
        />
      )}
    </Field>
  );
}
