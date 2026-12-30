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
  return (
    <ValidatedInput
      value={socket}
      parse={parse}
      onCommit={(x) => set(node, port, x)}
      {...(named ? {} : { placeholder: t.socket })}
      ariaLabel={t.socketAria(port)}
      className="w-24"
      mono
    />
  );
}
