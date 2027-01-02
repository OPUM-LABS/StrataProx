// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { readsBare } from '../../lib/service.ts';
import { SERVER_STATES, type ServerState } from '../../lib/serverState.ts';
import { Segmented } from '../ui/Segmented.tsx';

/** How far the servers are, on the start page and in the design. */
export function ServerStateCards({
  value,
  onChange,
  field,
  label,
}: {
  value: ServerState;
  onChange: (state: ServerState) => void;
  /** In the design, which has a shorter question. */
  field?: string;
  label?: string;
}) {
  const m = useT().wizard.mode;
  return (
    <Segmented<ServerState>
      {...(field ? { field } : {})}
      label={label ?? m.question}
      variant="cards"
      columns={3}
      value={value}
      onChange={onChange}
      options={SERVER_STATES.map((id) => {
        return {
          value: id,
          ...m.states[id],
          ...(id === 'bare' && readsBare && { description: m.bareRead, line: m.bareReadLine }),
          picture: `servers-${id}` as const,
        };
      })}
    />
  );
}
