// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { guestNetworks, networkCalled } from '../../engine/guestGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/routes.ts';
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
  /** '' = those somebody entered by hand: nobody has said what their network was called. */
  const old = [...new Set(moves.map((m) => m.oldNetwork))].sort();
  if (moves.length === 0) return null;
  const networks = guestNetworks(config, plan);
  const open = moves.some((m) => !m.network && m.state === 'planned');
  return (
    <FormSection id="moves-networks" title={t.title} description={t.text} startsFolded={!open}>
      <ul className="flex flex-col gap-2">
        {old.map((name) => {
          const own = moves.filter((m) => m.oldNetwork === name);
          const chosen = new Set(own.map((m) => m.network));
          /** Those nobody has given a network yet; the others keep what was said for each (round 32). */
          const free = own.filter((m) => !m.network);
          const vlan = own.find((m) => m.oldVlan)?.oldVlan;
          // A bridge that passes all VLANs on has the old one, too.
          const same = vlan
            ? networks.flatMap((n) => networkCalled(networks, `${n.id} VLAN ${vlan}`) ?? [])
            : [];
          const here = chosen.size === 1 ? networkCalled(networks, own[0]!.network) : undefined;
          const tag = here && (here.tag ?? config.network.sdn.vnets.find((v) => v.id === here.id)?.tag ?? null); // prettier-ignore
          return (
            <li key={name} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="w-56 wrap-anywhere">
                <span className="font-medium">{name || t.unnamed}</span>{' '}
                <span className="text-slate-600 dark:text-slate-400">
                  ({[vlan && t.vlan(vlan), t.vms(own.length)].filter(Boolean).join(', ')})
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
              <select
                aria-label={name || t.unnamed}
                // Several for one: some VMs were given another by hand.
                value={chosen.size === 1 ? own[0]!.network : ''}
                onChange={(e) => {
                  const network = e.target.value;
                  const all1 = chosen.size === 1;
                  const others = own.filter((m) => m.network !== network);
                  // All of them have one already, and not the same: to change that is asked.
                  if (!all1 && free.length === 0 && !window.confirm(t.overwrite(others.map((m) => m.name).join(', ')))) return; // prettier-ignore
                  setMoves(
                    (all) =>
                    all.map((m) => (m.oldNetwork === name && (all1 || free.length === 0 || !m.network) ? { ...m, network } : m)), // prettier-ignore
                  );
                }}
                className={`${inputClass} w-80! max-w-full`}
              >
                <option value="">{free.length > 0 || chosen.size < 2 ? t.open : t.several}</option>
                {[...networks, ...same].map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              {chosen.size > 1 && (
                <p className="basis-full text-slate-600 dark:text-slate-400">
                  {own
                    .filter((m) => m.network)
                    .map((m) => `${m.name} → ${m.network}`)
                    .slice(0, 6)
                    .join('; ')}
                </p>
              )}
              {here && vlan && tag !== vlan && (
                <p className="basis-full border-l-4 border-amber-500 pl-3">
                  {t.other(vlan, tag ? t.vlan(tag) : t.untagged)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() =>
          goToElement(toHash({ view: 'wizard', step: 'network' }), [
            '[data-field="network.addressing.networks"]',
          ])
        }
        className="w-fit cursor-pointer text-left text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
      >
        {t.missing}
      </button>
    </FormSection>
  );
}
