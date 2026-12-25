import { useMemo } from 'react';
import { roomLinks, type RoomLine } from '../../engine/roomLinks.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { integerParser } from '../../lib/parsers.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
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
  return (
    <SubPanel title={b.title} field="rooms.between">
      {links.lines.length === 0 ? (
        <PanelRow cols={1}>
          <p className="text-sm">{b.none}</p>
        </PanelRow>
      ) : (
        <>
          <PanelRow cols={1} note={b.less}>
            <div className="text-sm">
              <p>{b.text(links.fibres, links.copper + links.fixed)}</p>
              <ul className="mt-1 list-disc pl-5">
                {links.lines.map((l) => (
                  <li key={[l.use, l.device, l.speed, l.kind].join()}>
                    {b.line(l.count, what(l), t.wizard.cable.short[l.kind])}
                  </li>
                ))}
              </ul>
            </div>
          </PanelRow>
          <PanelRow cols={1}>
            <Segmented
              label={b.title}
              hideLabel
              variant="cards"
              columns={3}
              value={between?.way ?? null}
              onChange={(way) => update({ between: { way, fibres: between?.fibres ?? 0 } })}
              options={(['direct', 'fibre', 'none'] as const).map((value) => ({
                value,
                label: b.ways[value].label,
                description: b.ways[value].text,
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
          </PanelRow>
        </>
      )}
    </SubPanel>
  );
}
