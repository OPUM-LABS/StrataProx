// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** English texts — namespace "startValues" (components/customers/StartValuesForm.tsx). */
export const startValues = {
  title: 'Defaults for new projects',
  intro:
    'New projects begin with these names, this domain and these time servers. Every field can still be changed in the project, and existing projects stay as they are. An empty field shows in grey what counts then. A customer can have other ones: Customers → the customer → Settings.',
  customer: 'Defaults for new projects',
  customerText:
    'Only what is different for this customer. An empty field shows in grey what counts for all customers.',
  timeHint:
    'Cluster and Ceph need the same time on every server. Empty: what stands in grey counts. Separate several with commas.',
  example: 'A new project begins with:',
  pattern: 'Name pattern of the servers',
  startWrong: (max: number) => `A number from 0 to ${max}, or empty`,
  asForAll: 'as for all customers',
  saved: 'Saved.',
  begins: (servers: string) => `As set in the defaults, the servers are called ${servers} …`,
  take: 'Use the defaults',
  takeText:
    'Sets the name patterns, the domain and the time servers of this project as they are in the defaults for new projects. Servers and devices with a name of their own keep it.',
};
