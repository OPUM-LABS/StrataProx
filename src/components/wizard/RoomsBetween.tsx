import { ArrowLeftRight } from 'lucide-react';
import { useMemo } from 'react';
import { roomLinks, type RoomLine } from '../../engine/roomLinks.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { More } from '../ui/Info.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseFibres = integerParser(0, 9999, { emptyAs: 0 });

/** The cables of the plan between room A and B, and what there is to carry them. */
export function RoomsBetween() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateRooms);
  const plan = useNetworkPlan();
  const links = useMemo(() => roomLinks(config, plan), [config, plan]);
  const t = useT();
  const b = t.wizard.cluster.sites.between;
  const bom = t.engine.bom;
  if (!links) return null;
  const { between } = config.rooms;
  const what = (l: RoomLine): string =>
    l.use === 'server'
      ? b.servers
      : l.use === 'mesh'
        ? b.mesh
        : l.use === 'device'
          ? bom.device[l.device!]('').replace(/ {2,}/g, ' ')
          : bom.use[l.use];
  const r = t.rooms.between;
  return (
    <div
      data-field="rooms.between"
      className="flex flex-col gap-3 rounded-sm border border-slate-300 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900"
    >
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <ArrowLeftRight className="h-4 w-4" aria-hidden />
          {r.title}
        </span>
        {links.lines.length === 0 ? (
          b.none
        ) : (
          <>
            <span>{b.text(links.fibres, links.copper + links.fixed).replace(/:$/, '.')}</span>
            <More>
              {links.lines.map((l) => (
                <span key={[l.use, l.device, l.speed, l.kind].join()} className="block">
                  {b.line(l.count, what(l), t.wizard.cable.short[l.kind])}
                </span>
              ))}
              <span className="mt-1.5 block">{b.less}</span>
            </More>
          </>
        )}
      </p>
      {links.lines.length > 0 && (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <Segmented
            label={b.title}
            hint={(['direct', 'fibre', 'none'] as const).map((w) => (
              <span key={w} className="block">
                {b.ways[w].label}: {b.ways[w].text}
              </span>
            ))}
            value={between?.way ?? null}
            onChange={(way) => update({ between: { way, fibres: between?.fibres ?? 0 } })}
            options={(['direct', 'fibre', 'none'] as const).map((value) => ({
              value,
              label: b.ways[value].label,
            }))}
          />
          {between?.way === 'fibre' && (
            <Field label={b.fibres} hint={b.fibresHint} className="w-56">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={between.fibres}
                  parse={parseFibres}
                  format={(n) => (n === 0 ? '' : String(n))}
                  onCommit={(fibres) => update({ between: { way: 'fibre', fibres } })}
                  mono
                />
              )}
            </Field>
          )}
        </div>
      )}
    </div>
  );
}
