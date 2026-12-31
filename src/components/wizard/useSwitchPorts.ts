import { useMemo } from 'react';
import { planForNode } from '../../engine/networkGenerator.ts';
import { routerLinks } from '../../engine/switchFailure.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { switchFaces } from '../../engine/switchFaces.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale } from '../../i18n/index.ts';
import { switchIndex } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';

interface SwitchPort {
  /** `Switch A · 17` */
  long: string;
  /** `A · 17`, for a phone. */
  short: string;
}

/** Where the cable of each port ends, as in the pictures of the switches: server by server. */
export function useSwitchPorts(nodes: readonly number[]): ReadonlyMap<string, SwitchPort> {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const of = nodes.join();
  return useMemo(() => {
    const list = of.split(',').map(Number);
    const node = list[0]!;
    const router = MESSAGES[locale].engine.router.box.router;
    const direct = routerLinks(planForNode(config, node, plan)).flatMap(
      (l) =>
      l.members.map((m): [string, SwitchPort] => [m.ref, { long: `→ ${router}`, short: `→ ${router}` }]), // prettier-ignore
    );
    return new Map([
      ...direct,
      ...switchFaces(config, plan, servers, locale, true).flatMap((f) => {
        const word = switchWord(config, switchIndex(f.id));
        // One with a name of its own is known by that; the room is for the port.
        const name = /^[A-Z]$/.test(word) ? f.title : word;
        const refs = new Map<string, string[]>();
        for (const n of list)
          for (const c of f.cables.filter((x) => x.key.startsWith(`server-${n}/`))) {
            const ref = c.key.slice(`server-${n}/`.length);
            const at = f.ports.find((p) => p.cable?.key === c.key)?.label;
            refs.set(ref, [...(refs.get(ref) ?? []), ...(at ? [at] : [])]);
          }
        return [...refs].map(([ref, at]): [string, SwitchPort] => {
          const ending = (x: string) => (at.length > 0 ? `${x} · ${at.join(', ')}` : x);
          return [ref, { long: ending(name), short: ending(word) }];
        });
      }),
    ]);
  }, [config, servers, plan, locale, of]);
}
