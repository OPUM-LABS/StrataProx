// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { DEVICE_DOCS, deviceTopic, guestGuide, guideItems } from '../../engine/guestGuide.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash, useRoute } from '../../lib/hashNav.ts';
import type { Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { GuideItems } from './GuideItems.tsx';

/** What the guide says that matters for this guest; the whole guide has a page of its own. */
export function GuestTips({ guest }: { guest: Guest }) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const t = useT().guests;
  const [, navigate] = useRoute();
  const guide = useMemo(() => guestGuide(config, servers, locale), [config, servers, locale]);
  const { device } = guest;
  const mistakes = guide.find((s) => s.id === 'mistakes');
  const wrong = new Set(mistakes?.items.map((i) => i.id));
  const items = [
    ...(device === 'none'
      ? []
      : [
          {
            id: device,
            title: t.devices.kinds[deviceTopic(device)].title,
            text: `${t.devices.kinds[deviceTopic(device)].text} ${t.devices.kinds[deviceTopic(device)].effect}`,
            doc: DEVICE_DOCS[device],
          },
        ]),
    ...guideItems(guide, guest),
  ];
  return (
    <FormSection
      id="guest-tips"
      title={t.tips.title(items.length)}
      description={t.tips.intro}
      startsFolded
      aside={
        <a
          href={toHash({ view: 'guests', guide: true })}
          onClick={(e) => {
            e.preventDefault();
            navigate({ view: 'guests', guide: true });
          }}
          className="font-medium underline underline-offset-2"
        >
          {t.tips.all}
        </a>
      }
    >
      <GuideItems items={items.filter((i) => !wrong.has(i.id))} />
      {items.some((i) => wrong.has(i.id)) && (
        <section className="flex flex-col gap-2">
          {/* Without the heading their titles would read as advice. */}
          <h3 className="text-base font-semibold">{mistakes!.title}</h3>
          <GuideItems items={items.filter((i) => wrong.has(i.id))} />
        </section>
      )}
    </FormSection>
  );
}
