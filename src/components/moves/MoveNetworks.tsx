import { ArrowRight } from 'lucide-react';
import { guestNetworks } from '../../engine/guestGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** The networks of the old platform, each with the one it becomes here, once for all its VMs. */
export function MoveNetworks() {
  const t = useT().moves.networks;
  const config = useProject((s) => s.config);
  const moves = useProject((s) => s.moves) ?? [];
  const setMoves = useProject((s) => s.setMoves);
  const plan = useNetworkPlan();
  const old = [...new Set(moves.map((m) => m.oldNetwork).filter(Boolean))].sort();
  if (old.length === 0) return null;
  const networks = guestNetworks(config, plan);
  const open = moves.some((m) => m.oldNetwork && !m.network);
  return (
    <FormSection id="moves-networks" title={t.title} description={t.text} startsFolded={!open}>
      <ul className="flex flex-col gap-2">
        {old.map((name) => {
          const own = moves.filter((m) => m.oldNetwork === name);
          const chosen = new Set(own.map((m) => m.network));
          return (
            <li key={name} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="w-56 wrap-anywhere">
                <span className="font-medium">{name}</span>{' '}
                <span className="text-slate-600 dark:text-slate-400">({t.vms(own.length)})</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
              <select
                aria-label={name}
                // Several for one: some VMs were given another by hand.
                value={chosen.size === 1 ? own[0]!.network : ''}
                onChange={(e) => {
                  const network = e.target.value;
                  setMoves((all) =>
                    all.map((m) => (m.oldNetwork === name ? { ...m, network } : m)),
                  );
                }}
                className={`${inputClass} w-80! max-w-full`}
              >
                <option value="">{t.open}</option>
                {networks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
    </FormSection>
  );
}
