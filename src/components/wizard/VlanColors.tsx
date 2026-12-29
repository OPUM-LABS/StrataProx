import { RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { planVlans, type PlanVlan } from '../../engine/portVlans.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Info } from '../ui/Info.tsx';

/** Every VLAN with its colour, as the ports below show it: what it means, and to change it. */
export function VlanColors() {
  const t = useT().wizard.faces.vlans;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const vlans = useMemo(() => planVlans(config, plan, locale), [config, plan, locale]);
  return (
    <div data-field="network.vlanColors" className="flex flex-col gap-2 text-sm">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-1 font-medium">
          {t.title} <Info of={t.title}>{t.how}</Info>
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <span aria-hidden className="h-1 w-6 bg-current" /> {t.line}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <span aria-hidden className="flex gap-px">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 rounded-[1px] bg-current" />
            ))}
          </span>
          {t.square}
        </span>
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {vlans.map((v) => (
          <Vlan key={v.key} vlan={v} />
        ))}
      </ul>
    </div>
  );
}

function Vlan({ vlan: v }: { vlan: PlanVlan }) {
  const t = useT().wizard.faces.vlans;
  const set = useProject((s) => s.setVlanColor);
  const input = useRef<HTMLInputElement>(null);
  const names = v.names.join(', ');
  const title = v.key === 'native' ? names : `VLAN ${v.key}, ${names}`;
  // React calls every step in the colour picker a change; the browser only the chosen one.
  useEffect(() => {
    const el = input.current;
    const chosen = () => set(v.key, el!.value);
    el?.addEventListener('change', chosen);
    return () => el?.removeEventListener('change', chosen);
    // With another colour it is another field.
  }, [set, v.key, v.color]);
  return (
    <li className="flex items-center gap-1 rounded-sm border border-slate-300 py-0.5 pr-2 pl-1 text-[13px] dark:border-slate-700">
      <label className="flex cursor-pointer items-center gap-1.5">
        <input
          key={v.color}
          ref={input}
          type="color"
          defaultValue={v.color}
          aria-label={t.change(title)}
          title={t.change(title)}
          className="h-5 w-5 cursor-pointer rounded-xs border-0 bg-transparent p-0"
        />
        <span className="font-mono">{v.key === 'native' ? '–' : v.key}</span>
        <span>{names}</span>
      </label>
      {v.chosen && (
        <button
          type="button"
          onClick={() => set(v.key, null)}
          aria-label={t.usual(title)}
          title={t.usual(title)}
          className="cursor-pointer rounded-xs p-0.5 text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-400 dark:hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </li>
  );
}
