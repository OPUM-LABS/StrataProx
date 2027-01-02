// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { changedVlans, freePortKey, linkKey, listOf, planVlans, portVlans, withPortVlans, type PortVlans } from '../../engine/portVlans.ts'; // prettier-ignore
import { sameLink } from '../../engine/devicePorts.ts';
import { portSets, serverVlans, setServerVlan, withLinks, withoutDefaultVlan, type VlanKey } from '../../engine/serverPorts.ts'; // prettier-ignore
import type { FacePort, SwitchFace } from '../../engine/switchFaces.ts';
import { planForNode } from '../../engine/networkGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { configForNode } from '../../model/nicNames.ts';
import { useProject } from '../../store/projectStore.ts';
import { VlanPick, type PickedVlan } from './VlanPick.tsx';

/** `server-2/1.0` */
const SERVER = /^server-(\d+)\/(\d+\.\d+)$/;
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * The VLANs of ports of a switch. A cable has one setting for both of its ends: for one of a server
 * it is that of the server's port, and counts for every server that is alike.
 */
export function CableVlans({
  face,
  faces,
  ports,
}: {
  face: SwitchFace;
  faces: readonly SwitchFace[];
  ports: readonly FacePort[];
}) {
  const s = useT().wizard.faces.vlans;
  const config = useProject((x) => x.config);
  const change = useProject((x) => x.changeSwitches);
  const plan = useNetworkPlan();
  const known = useMemo(() => planVlans(config, plan).map((v): VlanKey => (v.key === 'native' ? v.key : Number(v.key))), [config, plan]); // prettier-ignore
  const { now, needs } = useMemo(
    () => ({
      now: portVlans(config, plan, faces).get(face.id),
      needs: portVlans(config, plan, faces, true).get(face.id),
    }),
    [config, plan, faces, face.id],
  );
  const servers = ports.flatMap((p) => {
    const m = p.cable && SERVER.exec(p.cable.key);
    return m ? [{ node: Number(m[1]), ref: m[2]! }] : [];
  });
  const mine = servers[0];
  if (mine && ports.length === 1) {
    const own = configForNode(config, mine.node);
    const here = planForNode(config, mine.node, plan);
    const at = portSets(config).find((x) => x.nodes.includes(mine.node))!;
    const link = here.links.find((l) => l.members.some((m) => m.ref === mine.ref));
    return (
      <>
        <VlanPick
          vlans={serverVlans(own, here, mine.ref, known)}
          here={link?.name ?? ''}
          onSet={(vlan, as) => {
            const r = vlan === null ? withoutDefaultVlan(own, mine.ref) : setServerVlan(own, mine.ref, vlan, as); // prettier-ignore
            if ('no' in r) return r.no;
            change((c) => withLinks(c, at, () => r.layout));
            return null;
          }}
        />
        {at.nodes.length > 1 && <p className={muted}>{s.alsoAlike(at.nodes.length)}</p>}
      </>
    );
  }
  // Those of the servers carry what runs on the servers: they are not set all at once.
  if (servers.length > 0) return <p className={muted}>{s.oneByOne}</p>;
  const keyOf = (p: FacePort) => (p.cable ? p.cable.key : freePortKey(face.id, p.number));
  /** The cables of one bond carry the same, so that either can take over. */
  const saved = (p: FacePort): string[] => {
    if (p.cable?.far) return [linkKey(face.id, p.cable.far.on)];
    const all = faces.flatMap((f) => f.cables.map((x) => x.key));
    return p.cable?.of === 'device' ? sameLink(config, p.cable.key, all) : [keyOf(p)];
  };
  const has = ports.map((p) => now?.get(keyOf(p)));
  const list = [...new Set([...known, ...has.flatMap((v) => (v ? listOf(v) : []))])];
  const vlans = list.map((vlan): PickedVlan => {
    const plain = has.every((v) => v?.untagged === vlan);
    const tagged = vlan !== 'native' && has.every((v) => v?.tagged.includes(vlan));
    return { vlan, as: plain ? 'untagged' : tagged ? 'tagged' : null };
  });
  return (
    <>
      <VlanPick
        vlans={vlans}
        here={face.title}
        onSet={(vlan, as) => {
          const next: { p: FacePort; must: PortVlans | undefined; to: PortVlans }[] = [];
          for (const p of ports) {
            const must = needs?.get(keyOf(p));
            const to = changedVlans(now?.get(keyOf(p)), must, vlan, as);
            if ('no' in to) return to.no;
            next.push({ p, must, to });
          }
          change((c) =>
            next.reduce((x, { p, must, to }) => withPortVlans(x, saved(p), to, must), c),
          );
          return null;
        }}
      />
      {has.some((v) => JSON.stringify(v) !== JSON.stringify(has[0])) && (
        <p className={muted}>{s.differ}</p>
      )}
    </>
  );
}
