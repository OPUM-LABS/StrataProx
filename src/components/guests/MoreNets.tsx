// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import {
  GuestAddressSchema,
  MAX_MORE_NETS,
  type Guest,
  type GuestNet,
} from '../../model/guests.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { PlanSelect } from './PlanSelect.tsx';

const parseAddress = zodParser(GuestAddressSchema);

/** The network cards next to the first one: add, change, remove. */
export function MoreNets({
  guest,
  networks,
  onChange,
}: {
  guest: Guest;
  networks: readonly { id: string; label: string }[];
  onChange: (nets: GuestNet[]) => void;
}) {
  const b = useT().guests.builder;
  const t = b.nets;
  const { nets } = guest;
  const addressed = guest.kind === 'container' || guest.kind === 'cloud';
  const used = [guest.network, ...nets.map((n) => n.network)];
  // A second card is there to reach another network.
  const next = networks.find((n) => !used.includes(n.id)) ?? networks[0];
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      {nets.length > 0 && (
        <div>
          <h3 className="text-sm font-medium">{t.title}</h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{t.hint}</p>
        </div>
      )}
      {nets.map((net, i) => {
        const patch = (p: Partial<GuestNet>) =>
          onChange(nets.map((x, j) => (j === i ? { ...x, ...p } : x)));
        return (
          <SubPanel
            key={i}
            title={t.name(i + 2)}
            meta={
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                onClick={() => onChange(nets.filter((_, j) => j !== i))}
              >
                {t.remove(i + 2)}
              </Button>
            }
          >
            <PanelRow cols={2}>
              <PlanSelect
                label={b.fields.network}
                value={net.network}
                options={networks}
                onChange={(network) => patch({ network })}
              />
              <Field label={b.fields.address}>
                {(id) => (
                  <ValidatedInput
                    id={id}
                    mono
                    value={net.address}
                    parse={parseAddress}
                    placeholder={addressed ? 'DHCP' : undefined}
                    onCommit={(address) => patch({ address })}
                  />
                )}
              </Field>
            </PanelRow>
          </SubPanel>
        );
      })}
      {nets.length < MAX_MORE_NETS && (
        <Button
          className="self-start"
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() => onChange([...nets, { network: next?.id ?? '', address: '' }])}
        >
          {t.add}
        </Button>
      )}
    </section>
  );
}
