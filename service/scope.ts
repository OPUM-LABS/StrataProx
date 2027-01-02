// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash } from 'node:crypto';
import { better, customerRight, projectRight, type Right, type Rights } from '../src/lib/rights.ts';
import type { User } from '../src/lib/serviceTypes.ts';
import type { Customers } from './customers.ts';
import type { Projects } from './projects.ts';

/**
 * What one person may see and change, asked with every request. An administrator everything; the
 * others what their rights give them (lib/rights.ts). A connection is seen through the projects
 * that use it: whoever may not see any of them does not see it either. A project says by itself
 * which connections it uses, so that counts only within the same customer.
 */
export class Scope {
  readonly admin: boolean;
  private readonly rights: Rights;
  private readonly customers: Customers;
  private readonly projects: Projects;

  constructor(user: Pick<User, 'role' | 'rights'>, customers: Customers, projects: Projects) {
    this.admin = user.role === 'admin';
    this.rights = user.rights;
    this.customers = customers;
    this.projects = projects;
  }

  /** Changes when the rights do, so that a page takes the list again. */
  get stamp(): string {
    return createHash('sha256').update(JSON.stringify([this.admin, this.rights])).digest('hex').slice(0, 12); // prettier-ignore
  }

  customer(id: string): Right | null {
    return this.admin ? 'edit' : customerRight(this.rights, id);
  }
  project(id: string): Right | null {
    return this.admin ? 'edit' : projectRight(this.rights, id, this.customers.ofProject(id));
  }
  /** Names of colleagues and their notes. */
  notes(id: string): boolean {
    return this.admin || this.rights.team === true || this.project(id) === 'edit';
  }
  /** The same for what is of the customer and of no project. */
  team(customer: string): boolean {
    return this.admin || this.rights.team === true || this.customer(customer) === 'edit';
  }
  /**
   * What is for all customers is of the own team: whoever has rights for every customer, or is said
   * to be of the team, sees it; a customer who can sign in does not.
   */
  get everyone(): Right | null {
    return this.admin ? 'edit' : (this.rights.all ?? (this.rights.team === true ? 'view' : null));
  }
  server(id: string): Right | null {
    if (this.admin) return 'edit';
    const customer = this.customers.ofServer(id);
    const users = this.projects.using(id).filter((p) => this.customers.ofProject(p) === customer);
    if (users.length === 0) return this.customer(customer);
    return users.reduce<Right | null>((r, p) => better(r, this.project(p)), null);
  }
  /** Customers of whom they see anything, if only a single project. */
  seesCustomer(id: string): boolean {
    return (
      this.customer(id) !== null ||
      this.projects.ids().some((p) => this.customers.ofProject(p) === id && this.project(p))
    );
  }
  /** Customers for whom they may make a new project. */
  makesFor = (id: string) => this.customer(id) === 'edit';
}
