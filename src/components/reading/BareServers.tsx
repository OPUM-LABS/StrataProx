// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, Cable, ScanSearch, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useT } from '../../i18n/index.ts';
import { keepChoices, readChoices, readingOf } from '../../lib/guideChoices.ts';
import { beginReading, dhcpState, endReading, isoState, stopDhcp } from '../../lib/serviceApi.ts';
import { goToField } from '../../lib/focusField.ts';
import { goToGuide } from '../../lib/scroll.ts';
import type { ReadingState } from '../../lib/serviceTypes.ts';
import type { StepState } from '../ui/StepGuide.tsx';
import { useProject } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { AddressChoice } from '../service/AddressChoice.tsx';
import { DhcpPanel } from '../service/DhcpPanel.tsx';
import { IsoDownload } from '../service/IsoDownload.tsx';
import { IsoPanel } from '../service/IsoPanel.tsx';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { GuidePart } from '../ui/GuidePart.tsx';
import { Fold } from '../ui/Fold.tsx';
import { Info } from '../ui/Info.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { StepText } from '../ui/StepText.tsx';
import { StayOn } from './PortFinder.tsx';
import type { ReadPlaces } from './useReadPlaces.ts';
import type { ReadingLink } from './useReadingState.ts';

/**
 * Servers that are there without Proxmox VE: StrataProx reads them for the design, before anything
 * is installed (service/readings.ts). Only the self-hosted StrataProx that may deploy has this.
 * What they told stands in the list of the servers, each in its own row (ReadMachine.tsx).
 */
export function BareServers({
  project,
  link: { state, error, working, dismiss, act },
  open,
}: {
  project: string;
  link: ReadingLink;
  /** Those that reported and are not in the design yet. */
  open: ReadPlaces['open'];
}) {
  const T = useT();
  const t = T.bare;
  const finder = T.portFinder;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  if (!state) return null;
  const planned = allNodes(config).length;
  const { machines, since, installs } = state;
  const read = Object.entries(servers).filter(([n, f]) => Number(n) <= planned && f.bare).length;
  const wrong = error && <Banner tone="error" title={error} onDismiss={dismiss} />;
  if (!since)
    return (
      <div data-guide="reading" className="flex flex-col gap-3">
        {wrong}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-72 text-sm">
            {t.offer} <Info of={t.title}>{t.offerMore}</Info>
          </p>
          <Button
            variant="primary"
            icon={<ScanSearch className="h-4 w-4" aria-hidden />}
            busy={working}
            disabled={working}
            onClick={() =>
              void act(async () => {
                // The service only knows a project once it has a copy of it.
                await serviceProjects()?.pass();
                await beginReading();
              })
            }
          >
            {t.begin}
          </Button>
        </div>
      </div>
    );
  const done = read >= planned && open.length === 0;
  const steps = !installs && (
    <Steps
      project={project}
      seen={machines.map((m) => m.at)}
      open={open.length}
      state={state}
      act={act}
    />
  );
  return (
    <div data-guide="reading" className="flex flex-col gap-3">
      <h3 className="flex flex-wrap items-center gap-x-3 text-sm font-semibold">
        {t.title}
        <span className="font-normal text-slate-600 dark:text-slate-400">
          {t.count(machines.length, read, planned)}
        </span>
      </h3>
      {wrong}
      {installs && <p className="text-sm">{t.installs}</p>}
      {installs && <StayOn state={state} act={act} />}
      {state.live.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="font-medium">{finder.on(state.live.length)}</span>
          {read > 0 ? (
            <Button
              icon={<Cable className="h-4 w-4" aria-hidden />}
              onClick={() => goToField('network', 'network.nicNames')}
            >
              {finder.title}
            </Button>
          ) : (
            // There it would only say that they have to be taken over first.
            <span>{finder.first}</span>
          )}
        </div>
      )}
      {!installs && <StillGiving done={done} act={act} />}
      {done && steps ? <Fold title={t.more}>{steps}</Fold> : steps}
      {!installs && (
        <div>
          <Button
            variant="ghost"
            icon={<Square className="h-3.5 w-3.5" aria-hidden />}
            disabled={working}
            onClick={() => window.confirm(t.endConfirm) && void act(endReading)}
          >
            {t.end}
          </Button>
        </div>
      )}
    </div>
  );
}

/** What has to be there once, then what is done at each server. */
function Steps({
  project,
  seen,
  open,
  state,
  act,
}: {
  state: ReadingState;
  act: ReadingLink['act'];
  project: string;
  /** When each machine reported last; empty as long as nobody has. */
  seen: string[];
  /** How many reported and wait below to be taken over. */
  open: number;
}) {
  const t = useT().bare;
  const media = useT().engine.checklist['install.service'];
  const kept = readingOf(project);
  const [ownDhcp, setOwnDhcp] = useState(() => readChoices(kept).ownDhcp);
  const [dhcp, setDhcp] = useState(false);
  const [iso, setIso] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  // Both panels say it once they are there; until then nothing jumps.
  const [known, setKnown] = useState(false);
  useEffect(() => {
    let gone = false;
    void Promise.allSettled([dhcpState('reading'), isoState('reading')]).then(([d, i]) => {
      if (gone) return;
      if (d.status === 'fulfilled') setDhcp(d.value.running !== null);
      if (i.status === 'fulfilled') setIso(!!i.value.built && !i.value.building?.running);
      setKnown(true);
    });
    return () => {
      gone = true;
    };
  }, []);
  if (!known) return null;
  // Whoever has an ISO already has thought of the addresses.
  const network = dhcp || ownDhcp;
  const states: Record<'network' | 'iso' | 'start', StepState> = {
    network: network ? 'done' : 'now',
    iso: iso ? 'done' : network ? 'now' : 'later',
    start: iso && network ? 'now' : 'later',
  };
  const part = (id: 'network' | 'iso' | 'start', label: string) => ({
    ...{ id: `reading-${id}`, label, title: t.parts[id], state: states[id] },
    ...(id !== 'network' && states[id] === 'later' && !(id === 'start' && iso)
      ? { locked: t.locked[id] }
      : {}),
  });
  return (
    <div className="flex flex-col gap-2">
      <GuidePart {...part('network', 'a')}>
        <AddressChoice
          reading
          own={ownDhcp}
          onChange={(own) => {
            setOwnDhcp(own);
            keepChoices(kept, { ...readChoices(kept), ownDhcp: own });
          }}
        >
          <DhcpPanel of="reading" onAddress={setAddress} onRunning={setDhcp} />
        </AddressChoice>
      </GuidePart>
      <GuidePart {...part('iso', 'b')}>
        <IsoPanel of="reading" installAddress={address} onBuilt={setIso} />
      </GuidePart>
      <GuidePart {...part('start', 'c')}>
        <IsoDownload of="reading" seen={seen} />
        <StayOn state={state} act={act} />
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
          {(state.stay ? [...t.steps.slice(0, -1), t.staysOn] : t.steps).map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        {seen.length === 0 && (
          <p role="status" className="text-sm font-medium">
            {t.waiting}
          </p>
        )}
        {open > 0 && (
          <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <span className="font-semibold">{t.reported(open)}</span>
            <Button
              icon={<ArrowDown className="h-4 w-4" aria-hidden />}
              onClick={() => goToGuide('reported')}
            >
              {t.showReported}
            </Button>
          </p>
        )}
        <Fold title={media.mediaTitle}>
          <p className="text-sm">
            <InlineCode text={media.media} />
          </p>
        </Fold>
        <Fold title={t.silent.title}>
          <StepText text={t.silent.text} className="text-sm" />
        </Fold>
      </GuidePart>
    </div>
  );
}

/** Its DHCP server goes on although nobody needs it: a risk for the network it is in. */
function StillGiving({
  done,
  act,
}: {
  done: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useT().bare;
  const [card, setCard] = useState<string | null>(null);
  useEffect(() => {
    if (!done) return;
    let gone = false;
    void dhcpState('reading').then(
      (s) => !gone && setCard(s.running?.mine ? s.running.card : null),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [done]);
  if (!done || card === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-500/10">
      <span className="min-w-0 flex-1 basis-60">{t.still(card)}</span>
      <Button onClick={() => void act(() => stopDhcp('reading')).then(() => setCard(null))}>
        {t.stopDhcp}
      </Button>
    </div>
  );
}
