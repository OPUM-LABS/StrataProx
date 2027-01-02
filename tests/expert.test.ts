// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createElement as h, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { Field } from '../src/components/ui/Field.tsx';
import { FormSection } from '../src/components/ui/FormSection.tsx';
import { Segmented } from '../src/components/ui/Segmented.tsx';
import { ShortContext } from '../src/components/ui/short.ts';
import { Toggle } from '../src/components/ui/Toggle.tsx';
import { MESSAGES } from '../src/i18n/index.ts';
import { setExpert } from '../src/lib/expert.ts';

/** The expert view: less to read, but nothing that warns is away. */

const html = (short: boolean, node: ReactNode) =>
  renderToStaticMarkup(h(ShortContext, { value: short }, node));
const nothing = () => undefined;
const field = (always = false) =>
  h(Field, {
    ...{ label: 'Name', hint: 'About the name', always },
    children: (id: string, by?: string) => h('input', { id, 'aria-describedby': by }),
  });
const section = (children?: ReactNode) =>
  h(FormSection, {
    ...{ id: 'names', title: 'Names', question: 'What is it called?', terms: ['quorum'] as const },
    children,
  } as never);

afterEach(() => setExpert(false));

describe('the expert view', () => {
  it('leaves hints away in the design, and nothing points to them any more', () => {
    expect(html(false, field())).toContain('About the name');
    const short = html(true, field());
    expect(short).toContain('Name');
    expect(short).not.toContain('About the name');
    expect(short).not.toContain('aria-describedby');
    const toggle = { label: 'On', description: 'What it does', checked: true, onChange: nothing };
    expect(html(true, h(Toggle, toggle))).not.toContain('What it does');
    const cards = {
      ...{ label: 'Kind', value: 'a', onChange: nothing, variant: 'cards' as const },
      options: [{ value: 'a', label: 'Ceph', description: 'Long text', badge: 'Good' }],
    };
    expect(html(true, h(Segmented, cards))).toMatch(/Ceph.*Good/s);
    expect(html(true, h(Segmented, cards))).not.toContain('Long text');
  });

  it('keeps what one has to know', () => {
    expect(html(true, field(true))).toContain('About the name');
    const inactive = { label: 'On', checked: false, onChange: nothing, inactive: 'Needs Ceph' };
    expect(html(true, h(Toggle, inactive))).toContain('Needs Ceph');
  });

  it('gives each section of the design a button that brings its explanations back', async () => {
    const { termsLabel } = MESSAGES.en.common;
    const button = 'aria-pressed="false"';
    expect(html(false, section())).toContain(termsLabel);
    expect(html(false, section())).not.toContain(button);
    await setExpert(true);
    const short = html(true, section(field()));
    expect(short).toContain(button);
    for (const gone of ['What is it called?', 'About the name', termsLabel])
      expect(short).not.toContain(gone);
    // Outside the design there is no such button, so only the terms are away.
    const elsewhere = html(false, section(field()));
    expect(elsewhere).not.toContain(termsLabel);
    expect(elsewhere).toContain('About the name');
    expect(elsewhere).toContain('What is it called?');
  });

  it('does not speak of a score that is not shown', () => {
    for (const [locale, word] of [
      ['en', /score|points|of 100/i],
      ['de', /\bNote\b|Punkte|Zahl|von 100/],
    ] as const) {
      const { health, projects } = MESSAGES[locale];
      const says = (scored: boolean) => [
        health.page.unknownText(scored),
        health.page.recommendationsText(scored),
        health.questions.open(1, scored),
        health.questions.open(2, scored),
        projects.importCluster.gapsHint(scored ? 80 : null),
      ];
      for (const text of says(true)) expect(text).toMatch(word);
      for (const text of says(false)) expect(text).not.toMatch(word);
    }
  });
});
