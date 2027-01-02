// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { taggedBy, untaggedBeside, withTaggedBy, type TaggedBy } from '../../engine/plainVlans.ts';
import { useT } from '../../i18n/index.ts';
import type { TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** Who gives the packets of a network their VLAN: the server with a tag, or the port of the switch. */
export function TaggedField({ role }: { role: TrafficRole }) {
  const T = useT();
  const t = T.wizard.network.tagBy;
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeHardware);
  const now = useMemo(() => taggedBy(config, role), [config, role]);
  const beside = useMemo(() => untaggedBeside(config, role), [config, role]);
  if (now === undefined) return null;
  const other = beside && T.common.labels.trafficRole[beside.role];
  return (
    <Field label={t.label} hint={t.hint}>
      {(id, hint) => (
        <>
          <select
            id={id}
            aria-describedby={hint}
            className={inputClass}
            value={now ?? ''}
            onChange={(e) => {
              const by = e.target.value as TaggedBy;
              change((c) => withTaggedBy(c, role, by));
            }}
          >
            {now === null && (
              <option value="" disabled>
                {T.wizard.serverNets.differs}
              </option>
            )}
            <option value="server">{t.server}</option>
            <option value="switch" disabled={now !== 'switch' && beside?.stays === true}>
              {now !== 'switch' && other && !beside.stays
                ? `${t.switch} · ${t.gives(other)}`
                : t.switch}
            </option>
          </select>
          {now !== 'switch' && other && beside.stays && (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{t.stays(other)}</p>
          )}
        </>
      )}
    </Field>
  );
}
