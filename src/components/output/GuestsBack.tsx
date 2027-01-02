// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestNetworks } from '../../engine/guestGuide.ts';
import { useMemo } from 'react';
import { liveGuests } from '../../engine/guestCompare.ts';
import { guestStatus } from '../../engine/guestStatus.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { canRestore, renderRestoreScript, toRestore } from '../../engine/restoreScript.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { FormSection } from '../ui/FormSection.tsx';

/** So many guests are named. */
const NAMED = 12;

/**
 * On a project that sets a lost cluster up again: which guests of that night are back, by the
 * last read, and the script that restores them, for whoever does it by hand.
 */
export function GuestsBack({ byHand, onServers }: { byHand: boolean; onServers: () => void }) {
  const t = useT().projects.rebuild.guests;
  const locale = useLocale();
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const rebuild = useProject((s) => s.rebuild);
  const can = useProject((s) => canRestore(s));
  const network = useNetworkPlan();
  const script = useMemo(
    () =>
      can && byHand
        ? renderRestoreScript(pickProjectData(projectStore.getState()), network, locale)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [can, byHand, network, locale, guests, rebuild, config],
  );
  const wanted = toRestore({ guests });
  if (!rebuild || wanted.length === 0) return null;

  const live = liveGuests(currentReads(servers), allNodes(config).length);
  const states = wanted.map((guest) => ({
    guest,
    ...guestStatus(guest, live, locale, guestNetworks(config, network, locale)),
  }));
  const missing = states.filter((s) => !s.check?.live).map((s) => s.guest);
  const differs = states.filter((s) => s.status === 'different').map((s) => s.guest);
  const back = wanted.length - missing.length;
  const names = (list: { id: number; name: string }[]) =>
    list
      .slice(0, NAMED)
      .map((g) => `${g.id} ${g.name}`)
      .join(', ') + (list.length > NAMED ? ', …' : '');
  const at = rebuild.at
    ? new Date(rebuild.at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' })
    : null;

  return (
    <FormSection id="guests-back" title={t.title} description={at ? t.text(at) : t.textNewest}>
      <Banner
        tone={live && missing.length === 0 ? (differs.length > 0 ? 'warning' : 'success') : 'info'}
        title={live ? t.back(back, wanted.length) : t.unread}
      >
        {live && missing.length > 0 && <p>{t.missing(names(missing))}</p>}
        {differs.length > 0 && <p>{t.differs(names(differs))}</p>}
        {live && missing.length === 0 && <p>{t.then}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {!byHand && missing.length > 0 && can && (
            <Button onClick={onServers}>{t.toServers}</Button>
          )}
          <Button onClick={() => openPage({ view: 'guests' })}>{t.toList}</Button>
        </div>
      </Banner>
      {!can && <p className="text-sm">{t.noScript}</p>}
      {script && (
        <>
          <p className="text-sm">{t.byHand(allNodes(config)[0]!.hostname)}</p>
          <CodeBlock
            title={script.filename}
            code={script.code}
            filename={script.filename}
            foldable
          />
        </>
      )}
    </FormSection>
  );
}
