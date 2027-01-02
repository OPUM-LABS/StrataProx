// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Info } from '../ui/Info.tsx';
import { ArrowLeftRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { asDrawn, cableName, switchFaces, type SwitchFace } from '../../engine/switchFaces.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/** Where each cable is, on switches whose ports are known but not said to be so. */
const placesOf = (faces: readonly SwitchFace[]) =>
  new Map(
    faces
      .filter((f) => !f.guessed && !f.byUser)
      .flatMap((f) =>
        f.ports.flatMap((p) => (p.cable ? [[p.cable.key, `${f.id} ${p.label}`] as const] : [])),
      ),
  );

/** More than these are counted, not named. */
const NAMED = 6;

/**
 * An edit of one server can give the cables of the others another port, as long as the ports are
 * only proposed. Whoever has printed the port plan has to know it.
 */
export function MovedPorts() {
  const t = useT().netStart.have;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const set = useProject((s) => s.setSwitchFaces);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const faces = useMemo(
    () => switchFaces(config, plan, servers, locale, true),
    [config, plan, servers, locale],
  );
  const now = useMemo(() => placesOf(faces), [faces]);
  const of = config.meta.createdAt;
  const [was, setWas] = useState({ of, places: now });
  // Another project: nothing of this one has moved.
  if (was.of !== of) setWas({ of, places: now });
  // A cable counts from when it has a port at all, such as after the switch was described.
  else if ([...now.keys()].some((k) => !was.places.has(k)))
    setWas({ of, places: new Map([...now, ...was.places]) });
  const moved = faces.flatMap(
    (f) =>
    f.cables.filter((c) => now.has(c.key) && was.places.has(c.key) && now.get(c.key) !== was.places.get(c.key)), // prettier-ignore
  );
  // Before anything is there, nobody has plugged a cable in that could be in the wrong port.
  if (moved.length === 0 || (config.meta.mode === 'new' && !config.meta.running && !config.install.done)) return null; // prettier-ignore
  const names = moved.slice(0, NAMED).map(cableName).join(', ');
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {t.moved(moved.length)}
      <Info of={t.moved(moved.length)}>
        {t.movedText(moved.length > NAMED ? `${names} …` : names)}
      </Info>
      <Button
        className="px-2! py-1! text-xs!"
        onClick={() => {
          const [first, ...rest] = faces.filter((f) => !f.guessed && !f.byUser);
          if (first) set(rest.reduce((all, f) => asDrawn(all, f), asDrawn(config.switchFaces ?? { faces: {} }, first))); // prettier-ignore
          setWas({ of, places: now });
        }}
      >
        {t.keepNow}
      </Button>
    </p>
  );
}
