import { Server, ServerCog, ShoppingCart } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { readsBare } from '../../lib/service.ts';
import { SERVER_STATES, type ServerState } from '../../lib/serverState.ts';
import { Segmented } from '../ui/Segmented.tsx';

const ICON: Record<ServerState, typeof Server> = {
  planned: ShoppingCart,
  bare: Server,
  installed: ServerCog,
};

/** How far the servers are, on the start page and in the design. */
export function ServerStateCards({
  value,
  onChange,
  field,
}: {
  value: ServerState;
  onChange: (state: ServerState) => void;
  /** In the design, whose section has the question as its line. */
  field?: string;
}) {
  const m = useT().wizard.mode;
  return (
    <Segmented<ServerState>
      {...(field ? { field, hideLabel: true } : {})}
      label={m.question}
      variant="cards"
      columns={3}
      value={value}
      onChange={onChange}
      options={SERVER_STATES.map((id) => {
        const Icon = ICON[id];
        return {
          value: id,
          ...m.states[id],
          ...(id === 'bare' && readsBare && { description: m.bareRead }),
          icon: <Icon className="h-4 w-4" aria-hidden />,
        };
      })}
    />
  );
}
