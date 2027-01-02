// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { projectLibrary } from '../store/projectLibrary.ts';
import { projectCode } from './ownNumbers.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { getAccess, type Access } from '../store/access.ts';
import { OWN_CUSTOMER } from './rights.ts';

/** `Example Ltd (10002-100001)`: whom the open project is for, as StrataProx knows it; '' = nobody. */
export function customerOfProject(id: string, access: Access = getAccess()): string {
  const mine = access.projects[id];
  const whose = mine && access.customers.find((c) => c.id === mine.customer);
  if (!whose || whose.id === OWN_CUSTOMER || !whose.name) return '';
  // Both halves, as on the page of the customer: one alone looks like the number of the other.
  const code = projectCode(whose.number, mine.number);
  return code ? `${whose.name} (${code})` : whose.name;
}

/** Only the name, for a file or a script; '' = nobody, or one's own. */
export function customerNameOf(id: string, access: Access = getAccess()): string {
  const mine = access.projects[id];
  const whose = mine && access.customers.find((c) => c.id === mine.customer);
  return !whose || whose.id === OWN_CUSTOMER ? '' : whose.name;
}

/** What a file is called after: the customer, then the project. Two of them are soon in one folder. */
export function paperName(project: string, id?: string, access: Access = getAccess()): string {
  const mine = access.projects[id ?? projectLibrary().getIndex().activeId];
  const whose = mine && access.customers.find((c) => c.id === mine.customer);
  const name = !whose || whose.id === OWN_CUSTOMER ? '' : whose.name;
  // Often the project is called after them already.
  return name === '' || project.toLowerCase().includes(name.toLowerCase()) ? project : `${name} ${project}`; // prettier-ignore
}

/** With several customers, a paper without a name on it is soon in the wrong folder. */
export function withPaperCustomer<T extends { config: ProjectConfig }>(
  project: T,
  customer: string,
): T & { whose?: string; customerFilled?: true } {
  if (customer === '') return project;
  // The scripts are called after them, without the numbers: the papers have to name them alike.
  const whose = customer.replace(/ \([^()]*\)$/, '');
  const { report } = project.config;
  return report.customer.trim() !== ''
    ? { ...project, whose }
    : {
        ...project,
        whose,
        customerFilled: true,
        config: { ...project.config, report: { ...report, customer } },
      };
}
