// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Asked } from '../service/api.ts';
import { Customers } from '../service/customers.ts';
import { Presence } from '../service/presence.ts';
import { Projects } from '../service/projects.ts';
import { Scope } from '../service/scope.ts';
import type { Rights } from '../src/lib/rights.ts';

/** A request of an administrator, or of somebody with these rights, to these parts of the service. */
export function asked(parts: object, rights: Rights | 'admin' = 'admin'): Asked {
  const given = parts as Partial<Asked>;
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-asked-'));
  const projects = given.projects ?? new Projects(dir);
  const customers = given.customers ?? new Customers(dir);
  const user = rights === 'admin' ? { role: 'admin' as const, rights: {} } : { role: 'member' as const, rights }; // prettier-ignore
  return {
    ...{ deployments: null, presence: new Presence(), scope: new Scope(user, customers, projects) },
    ...(parts as Asked),
    ...{ projects, customers },
  };
}
