import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { OWN_CUSTOMER, type Customer } from '../src/lib/rights.ts';
import type { CustomerMail } from '../src/lib/serviceTypes.ts';
import { ADDRESS } from '../src/lib/mailAddress.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * Whose projects and connections these are. Everything belongs to exactly one customer; what
 * nobody has given to one belongs to the own one, which is always there. It stands beside the
 * projects, not in them: who may change a project must not be able to move it to somebody else.
 */

interface Kept extends Customer {
  createdAt: string;
  mail?: CustomerMail;
}
interface File {
  version: 1;
  customers: Kept[];
  /** By project and by connection, the customer; missing = the own one. */
  projects: Record<string, string>;
  servers: Record<string, string>;
}

const MAX_CUSTOMERS = 500;
const fold = (name: string) => name.normalize('NFKC').trim().toLowerCase();
const isFile = (v: unknown): v is File =>
  !!v &&
  typeof v === 'object' &&
  Array.isArray((v as File).customers) &&
  typeof (v as File).projects === 'object' &&
  typeof (v as File).servers === 'object';

export class Customers {
  private readonly path: string;
  private readonly now: () => number;
  private data: File;
  /** Goes up with every change, so that the pages take the list again. */
  changes = 0;

  constructor(dataDir: string, log: (line: string) => void = () => {}, now = Date.now) {
    this.path = join(dataDir, 'customers.json');
    this.now = now;
    const read = readPrivate(this.path, log, isFile) as File | null;
    this.data = read ?? { version: 1, customers: [], projects: {}, servers: {} };
    if (!this.data.customers.some((c) => c.id === OWN_CUSTOMER))
      this.data.customers.unshift({ id: OWN_CUSTOMER, name: '', createdAt: '' });
  }

  private save(next: File) {
    writePrivate(this.path, `${JSON.stringify(next)}\n`);
    this.data = next;
    this.changes++;
  }
  private get(id: string): Kept {
    const found = this.data.customers.find((c) => c.id === id);
    if (!found) throw new ServiceError('notFound');
    return found;
  }
  private patch(id: string, change: (c: Kept) => Kept) {
    this.get(id);
    this.save({
      ...this.data,
      customers: this.data.customers.map((c) => (c.id === id ? change(c) : c)),
    });
  }

  /** All of them, the own one first, then by name. */
  list(): (Customer & { mail?: CustomerMail })[] {
    return this.data.customers
      .map(({ id, name, mail }) => ({ id, name, ...(mail && { mail }) }))
      .sort(
        (a, b) =>
          Number(b.id === OWN_CUSTOMER) - Number(a.id === OWN_CUSTOMER) ||
          a.name.localeCompare(b.name),
      );
  }
  has = (id: string) => this.data.customers.some((c) => c.id === id);
  nameOf = (id: string) => this.data.customers.find((c) => c.id === id)?.name ?? '';
  private known = (id: string | undefined) => (id && this.has(id) ? id : OWN_CUSTOMER);
  ofProject = (id: string) => this.known(this.data.projects[id]);
  ofServer = (id: string) => this.known(this.data.servers[id]);
  projectsOf = (customer: string) =>
    Object.keys(this.data.projects).filter((p) => this.ofProject(p) === customer);

  private nameFrom(name: string, own = ''): string {
    const wanted = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
    // eslint-disable-next-line no-control-regex
    if (!wanted || wanted.length > 80 || /[\u0000-\u001f]/.test(wanted))
      throw new ServiceError('input');
    if (this.data.customers.some((c) => c.id !== own && fold(c.name) === fold(wanted)))
      throw new ServiceError('known');
    return wanted;
  }

  add(name: string): string {
    const wanted = this.nameFrom(name);
    if (this.data.customers.length >= MAX_CUSTOMERS) throw new ServiceError('input');
    const id = randomBytes(6).toString('hex');
    const createdAt = new Date(this.now()).toISOString();
    this.save({
      ...this.data,
      customers: [...this.data.customers, { id, name: wanted, createdAt }],
    });
    return id;
  }
  rename(id: string, name: string) {
    const wanted = this.nameFrom(name, id);
    this.patch(id, (c) => ({ ...c, name: wanted }));
  }

  private put(what: 'projects' | 'servers', id: string, customer: string) {
    this.get(customer);
    const list = { ...this.data[what] };
    if (customer === OWN_CUSTOMER) delete list[id];
    else list[id] = customer;
    if (JSON.stringify(list) !== JSON.stringify(this.data[what]))
      this.save({ ...this.data, [what]: list });
  }
  giveProject = (id: string, customer: string) => this.put('projects', id, customer);
  giveServer = (id: string, customer: string) => this.put('servers', id, customer);

  /** Who gets the report about this customer after the nightly read; null = nobody. */
  setMail(id: string, mail: CustomerMail | null) {
    if (
      mail &&
      (mail.to.length < 1 || mail.to.length > 20 || !mail.to.every((a) => ADDRESS.test(a)))
    )
      throw new ServiceError('input');
    this.patch(id, ({ id: own, name, createdAt }) => ({
      ...{ id: own, name, createdAt },
      ...(mail && { mail }),
    }));
  }

  /** The customer goes; whatever still belongs to them has to be gone before (offboard.ts). */
  remove(id: string) {
    if (id === OWN_CUSTOMER) throw new ServiceError('input');
    this.get(id);
    const rest = (list: Record<string, string>) =>
      Object.fromEntries(Object.entries(list).filter(([, c]) => c !== id));
    this.save({
      version: 1,
      customers: this.data.customers.filter((c) => c.id !== id),
      projects: rest(this.data.projects),
      servers: rest(this.data.servers),
    });
  }
}
