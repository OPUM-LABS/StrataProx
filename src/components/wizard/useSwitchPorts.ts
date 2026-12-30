import { useMemo } from 'react';
import { planForNode } from '../../engine/networkGenerator.ts';
import { routerLinks } from '../../engine/switchFailure.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { switchFaces } from '../../engine/switchFaces.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { switchIndex } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';

interface SwitchPort {
  /** `Switch A · 17` */
  long: string;
  /** `A · 17`, for a phone. */
  short: string;
}

/** Where the cable of each port of a server ends, as in the pictures of the switches. */
export function useSwitchPorts(node: number): ReadonlyMap<string, SwitchPort> {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT().wizard;
  return useMemo(() => {
    const mine = `server-${node}/`;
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
        const name = /^[A-Z]$/.test(word) ? t.portLayout.switchTo(word, 1) : word;
        return f.cables
          .filter((c) => c.key.startsWith(mine))
          .map((c): [string, SwitchPort] => {
            const at = f.ports.find((p) => p.cable?.key === c.key)?.label;
            const ending = (x: string) => (at ? `${x} · ${at}` : x);
            return [c.key.slice(mine.length), { long: ending(name), short: ending(word) }];
          });
      }),
    ]);
  }, [config, servers, plan, locale, node, t]);
}
