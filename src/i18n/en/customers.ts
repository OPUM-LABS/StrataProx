// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Standing } from '../../lib/customerOverview.ts';

/** English texts — namespace "customers" (components/customers). */
export const customers = {
  title: 'Customers',
  intro: 'Whom you look after, and where somebody is needed.',
  /** `unsure`: of so many others not everything is known. */
  needed: (n: number, all: number, unsure: number) =>
    n > 0
      ? `${n} of ${all} customers need${n === 1 ? 's' : ''} you`
      : unsure > 0
        ? `Nothing wrong found, but not everything is known of ${unsure} ${unsure === 1 ? 'customer' : 'customers'}`
        : 'No customer needs you now',
  find: 'Search by name or number',
  notFound: (what: string) => `No customer has “${what}” as name or number.`,
  first:
    'So far everything is your own. Add a customer, then move their projects to them on the page “Projects”.',
  onlyService: 'Customers are there in the self-hosted StrataProx only.',
  gone: 'This customer is not there, or not for you to see.',
  back: 'All customers',
  toProjects: 'To the projects',
  standing: {
    needs: 'needs you',
    unknown: 'Not everything is known: some servers were not read lately, or not completely.',
    well: 'All is well',
    planned: 'Nothing runs yet, only plans',
    empty: 'No project yet',
  } satisfies Record<Standing, string>,
  needsTitle: 'What needs you',
  begun: 'something begun is not finished',
  oldRead: 'the last read is too old',
  projects: 'Projects',
  events: 'What happened last',
  settings: 'Settings',
  settingsText:
    'Name, number, logo, defaults for new projects, who has access, and the nightly report. Only administrators see this.',
  logo: {
    title: 'Logo',
    choose: 'Choose a picture',
    other: 'Choose another one',
    remove: 'Remove the logo',
    hint: 'PNG, JPG, WebP or SVG of any size. It is made small before it is kept, and shown in StrataProx only, not on the documents.',
  },
};
