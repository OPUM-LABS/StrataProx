// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { SocketSchema } from '../../model/schema.ts';
import { socketOf } from '../../model/sockets.ts';
import { useProject } from '../../store/projectStore.ts';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const known = zodParser(SocketSchema);
const parse = (text: string): ParseResult<string> =>
  text.trim() === '' ? { ok: true, value: '' } : known(text);

/** Which socket at the back of the server a port is; found out once, and kept. */
export function Socket({
  node,
  port,
  named = false,
}: {
  node: number;
  port: string;
  /** The column says what it is. */
  named?: boolean;
}) {
  const t = useT().portFinder;
  const socket = useProject((s) => socketOf(s.config, node, port));
  const set = useProject((s) => s.setSocket);
  const all = useProject((s) => s.config.network.sockets?.[String(node)]);
  /** Two ports are not one socket: a slip must not take it from the other one without a word. */
  const mine = (text: string): ParseResult<string> => {
    const r = parse(text);
    if (!r.ok || !r.value) return r;
    const same = r.value.toLowerCase();
    const other = Object.entries(all ?? {}).find(
      ([p, x]) => p !== port && x.toLowerCase() === same,
    );
    return other ? { ok: false, error: t.socketTaken(r.value, other[0]) } : r;
  };
  return (
    <ValidatedInput
      value={socket}
      parse={mine}
      onCommit={(x) => set(node, port, x)}
      {...(named ? {} : { placeholder: t.socket })}
      ariaLabel={t.socketAria(port)}
      className="w-36"
      mono
    />
  );
}
