// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CustomerLeft, CustomerState } from '../src/lib/serviceTypes.ts';
import { OWN_CUSTOMER } from '../src/lib/rights.ts';
import type { Customers } from './customers.ts';
import type { Deployments } from './deployments.ts';
import type { FileStore } from './fileStore.ts';
import type { Journal } from './journal.ts';
import type { Snippets } from './snippets.ts';
import type { Login } from './login.ts';
import type { Projects } from './projects.ts';
import type { Security } from './security.ts';
import { ServiceError, type Servers } from './servers.ts';
import type { Who } from './signIns.ts';

/** What administrators do with customers, under `/api/customers`. */

export interface CustomerContext {
  customers: Customers;
  projects: Projects;
  servers: Servers;
  security: Security | null;
  deployments: Deployments | null;
  login: Login;
  files?: FileStore | null;
  snippets?: Snippets | null;
  journal?: Journal | null;
  session: string;
  who: Who;
}

type Given = Record<string, unknown>;
const text = (given: Given, name: string) => (typeof given[name] === 'string' ? given[name] : '');

/** Every customer with what belongs to them. */
export function customerList({
  customers,
  projects,
  servers,
  files,
  snippets,
}: CustomerContext): CustomerState[] {
  const connections = servers.state().servers;
  const deleted = projects.deletedProjects();
  return customers.list().map((c) => ({
    ...c,
    projects: projects
      .ids()
      .filter((p) => customers.ofProject(p) === c.id)
      .map((id) => ({ id, name: projects.nameOf(id) })),
    deleted: new Set(deleted.filter((d) => customers.ofProject(d.id) === c.id).map((d) => d.id))
      .size,
    servers: connections
      .filter((s) => customers.ofServer(s.id) === c.id)
      .map((s) => ({ id: s.id, name: s.last?.name || s.address, address: s.address })),
    ...(files && { files: files.list((f) => f.customer === c.id).length }),
    ...(snippets && { snippets: snippets.list((s) => s.customer === c.id).length }),
  }));
}

/**
 * A customer leaves: everything of theirs goes for good, the versions and the reads too. What
 * StrataProx cannot take away itself, the key on their servers, it names.
 */
function leave(x: CustomerContext, id: string, people: string[]) {
  const { customers, projects, servers, login } = x;
  if (id === OWN_CUSTOMER) throw new ServiceError('input');
  const own = customerList(x).find((c) => c.id === id);
  if (!own) throw new ServiceError('notFound');
  // A script may still run on their servers, and its key is needed to end it.
  if (own.projects.some((p) => x.deployments?.get(p.id))) throw new ServiceError('running');
  return login.whileUnlocked(x.session, (by): CustomerLeft => {
    // First: when their folder is not there, nothing is gone yet.
    x.files?.forget(id);
    x.snippets?.forget(id);
    for (const name of people)
      if (name !== by.name && login.users().some((u) => u.name === name && u.role !== 'admin'))
        login.removeUser(x.who, x.session, name);
    const ids = projects.ids().filter((p) => customers.ofProject(p) === id);
    const gone = [
      ...ids,
      ...projects
        .deletedProjects()
        .map((d) => d.id)
        .filter((p) => customers.ofProject(p) === id),
    ];
    for (const p of ids) projects.remove(p, projects.get(p).revision);
    for (const p of new Set(gone)) projects.purge(p);
    const keys = servers
      .state()
      .servers.filter((s) => customers.ofServer(s.id) === id)
      .map((s) => {
        servers.remove(s.id);
        x.security?.forget(s.id);
        return s;
      })
      .filter((s) => !s.manual)
      .map((s) => s.address);
    customers.remove(id);
    login.forgetRights('customers', [id]);
    login.forgetRights('projects', gone);
    x.journal?.forget(id);
    login.note(x.who, 'customerRemoved', by.name, own.name);
    return { keys };
  });
}

/** null = no such path. */
export function customerApi(x: CustomerContext, path: string, given: Given | null): object | null {
  if (!given)
    return path === ''
      ? { customers: customerList(x), next: x.customers.nextNumber('customers') }
      : null;
  const id = text(given, 'id');
  switch (path) {
    case 'add': {
      const made = x.customers.add(text(given, 'name'), text(given, 'number'));
      const by = x.login.user(x.session)?.name;
      x.login.note(x.who, 'customerAdded', by, text(given, 'name').trim());
      return { id: made };
    }
    case 'rename':
      x.customers.rename(id, text(given, 'name'));
      return {};
    case 'number':
      if (!x.customers.has(id)) throw new ServiceError('notFound');
      x.customers.setNumber('customers', id, text(given, 'number'), x.customers.has);
      return {};
    case 'project': {
      const project = text(given, 'project');
      if (!x.projects.ids().includes(project)) throw new ServiceError('notFound');
      if (!x.customers.has(id)) throw new ServiceError('notFound');
      // Its files first: when their folder is not there, the project stays too.
      x.files?.follow(project, id);
      x.customers.giveProject(project, id);
      // What it reads goes along, as long as no project of somebody else uses it too.
      for (const s of x.projects.connections(project))
        if (x.projects.using(s).every((p) => x.customers.ofProject(p) === id))
          x.customers.giveServer(s, id);
      return {};
    }
    case 'server':
      if (!x.servers.state().servers.some((s) => s.id === text(given, 'server')))
        throw new ServiceError('notFound');
      x.customers.giveServer(text(given, 'server'), id);
      return {};
    case 'mail':
      x.customers.setMail(
        id,
        given.to === null
          ? null
          : {
              to: (Array.isArray(given.to) ? given.to : []).map((t) => String(t).trim()),
              when: given.when === 'always' ? 'always' : 'new',
              locale: given.locale === 'de' ? 'de' : 'en',
            },
      );
      return {};
    case 'start':
      x.customers.setStart(id, given.values);
      return {};
    case 'logo':
      x.customers.setLogo(id, given.picture === null ? null : text(given, 'picture'));
      return {};
    case 'leave':
      return leave(x, id, Array.isArray(given.people) ? given.people.map(String) : []);
    default:
      return null;
  }
}
