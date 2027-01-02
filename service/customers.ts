// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { OWN_CUSTOMER, type Customer } from '../src/lib/rights.ts';
import { withFitChange, type CustomerFit, type FitChange } from '../src/lib/customerFit.ts';
import { CUSTOMER_LOGO_MAX } from '../src/lib/customerLogo.ts';
import {
  hasStart,
  StartValuesSchema,
  tidyStart,
  type StartValues,
} from '../src/model/startValues.ts';
import type { CustomerMail } from '../src/lib/serviceTypes.ts';
import { isNumber, nextNumber, projectCode, sameNumber, type NumberKind, type ProjectLabel } from '../src/lib/ownNumbers.ts'; // prettier-ignore
import { ADDRESS } from '../src/lib/mailAddress.ts';
import { readPrivate, writeBinaryPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * Whose projects and connections these are. Everything belongs to exactly one customer; what
 * nobody has given to one belongs to the own one, which is always there. It stands beside the
 * projects, not in them: who may change a project must not be able to move it to somebody else.
 */

interface Kept extends Customer {
  createdAt: string;
  mail?: CustomerMail;
  /** Names the picture beside this file; another one has another name. */
  logo?: string;
  /** How their clusters get along. */
  fit?: CustomerFit;
  /** What a new project of theirs begins with, where that is not as for all. */
  start?: StartValues;
}
interface File {
  version: 1;
  customers: Kept[];
  /** By project and by connection, the customer; missing = the own one. */
  projects: Record<string, string>;
  servers: Record<string, string>;
  /**
   * By customer and by project. Those of what is gone stay in here: StrataProx gives none of them
   * to another one, as it may stand on a stick or in a folder. Missing = from before there were any.
   */
  numbers?: Record<NumberKind, Record<string, string>>;
  /** What every new project begins with; missing = as StrataProx has it. */
  start?: StartValues;
}

const MAX_CUSTOMERS = 500;
/** What a picture is, by its first bytes: nothing that could hold a script. */
export function pictureType(data: Buffer): 'image/webp' | 'image/png' | null {
  if (data.length < 30 || data.length > CUSTOMER_LOGO_MAX) return null;
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP')
    return 'image/webp';
  return data.toString('hex', 0, 8) === '89504e470d0a1a0a' ? 'image/png' : null;
}
const fold = (name: string) => name.normalize('NFKC').trim().toLowerCase();
const isFile = (v: unknown): v is File =>
  !!v &&
  typeof v === 'object' &&
  Array.isArray((v as File).customers) &&
  typeof (v as File).projects === 'object' &&
  typeof (v as File).servers === 'object';

export class Customers {
  private readonly path: string;
  private readonly logos: string;
  private readonly now: () => number;
  private data: File;
  /** Goes up with every change, so that the pages take the list again. */
  changes = 0;

  constructor(dataDir: string, log: (line: string) => void = () => {}, now = Date.now) {
    this.path = join(dataDir, 'customers.json');
    this.logos = join(dataDir, 'customer-logos');
    this.now = now;
    const read = readPrivate(this.path, log, isFile) as File | null;
    this.data = read ?? { version: 1, customers: [], projects: {}, servers: {} };
    if (!this.data.customers.some((c) => c.id === OWN_CUSTOMER))
      this.data.customers.unshift({ id: OWN_CUSTOMER, name: '', createdAt: '' });
    this.numberAll(
      'customers',
      this.data.customers.map((c) => c.id),
    );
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

  private numbers = (kind: NumberKind) => this.data.numbers?.[kind] ?? {};
  numberOf = (kind: NumberKind, id: string): string => this.numbers(kind)[id] ?? '';
  /** What StrataProx would give the next one. */
  nextNumber = (kind: NumberKind) => nextNumber(kind, Object.values(this.numbers(kind)));
  private withNumbers(kind: NumberKind, numbers: Record<string, string>) {
    const { customers = {}, projects = {} } = this.data.numbers ?? {};
    return { ...this.data, numbers: { customers, projects, [kind]: numbers } };
  }
  /** Gives a number to those of them that have none. */
  numberAll(kind: NumberKind, ids: readonly string[]) {
    const numbers = { ...this.numbers(kind) };
    const without = ids.filter((id) => !numbers[id]);
    if (without.length === 0) return;
    for (const id of without) numbers[id] = nextNumber(kind, Object.values(numbers));
    this.save(this.withNumbers(kind, numbers));
  }
  /** `there`: whether another one with this number still is; one that is gone gives it back. */
  setNumber(kind: NumberKind, id: string, given: string, there: (id: string) => boolean) {
    const number = given.trim();
    if (!isNumber(number)) throw new ServiceError('input');
    const others = Object.entries(this.numbers(kind)).filter(([x]) => x !== id);
    const same = others.filter(([, n]) => sameNumber(n, number));
    if (same.some(([x]) => there(x))) throw new ServiceError('numberKnown');
    const rest = others.filter(([, n]) => !sameNumber(n, number));
    this.save(this.withNumbers(kind, { ...Object.fromEntries(rest), [id]: number }));
  }
  /** What names a project outside of StrataProx. */
  labelOf = (project: string, name: string): ProjectLabel => ({
    code: projectCode(
      this.numberOf('customers', this.ofProject(project)),
      this.numberOf('projects', project),
    ),
    name,
  });

  /** All of them, the own one first, then by name. */
  list(): (Customer & {
    mail?: CustomerMail;
    logo?: string;
    fit?: CustomerFit;
    start?: StartValues;
  })[] {
    // prettier-ignore
    return this.data.customers
      .map(({ id, name, mail, logo, fit, start }) => ({
        ...{ id, name, number: this.numberOf('customers', id) },
        ...(mail && { mail }),
        ...(logo && { logo }),
        ...(fit && { fit }),
        ...(start && { start }),
      }))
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

  /** `number`: their own, else the next free one. */
  add(name: string, number = ''): string {
    const wanted = this.nameFrom(name);
    if (this.data.customers.length >= MAX_CUSTOMERS) throw new ServiceError('input');
    const id = randomBytes(6).toString('hex');
    const createdAt = new Date(this.now()).toISOString();
    const added = [...this.data.customers, { id, name: wanted, createdAt }];
    // First: with a number that cannot be, there is no new customer either.
    if (number.trim()) this.setNumber('customers', id, number, this.has);
    else this.numberAll('customers', [id]);
    this.save({ ...this.data, customers: added });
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
    this.patch(id, (c) => {
      const next = { ...c };
      delete next.mail;
      return mail ? { ...next, mail } : next;
    });
  }

  /** What somebody says about how the clusters of this customer get along. */
  setFit(id: string, change: FitChange, by: string) {
    const { projects = {} } = change;
    // Only of projects that are theirs.
    if (Object.keys(projects).some((p) => this.ofProject(p) !== id))
      throw new ServiceError('input');
    const at = new Date(this.now()).toISOString();
    this.patch(id, (c) => {
      const fit = withFitChange(c.fit, change, by, at);
      const own = Object.entries(fit.projects ?? {}).filter(([p]) => this.ofProject(p) === id);
      return { ...c, fit: { ...fit, ...(fit.projects && { projects: Object.fromEntries(own) }) } };
    });
  }

  /** For all customers; a customer can have others (`setStart`). */
  get start(): StartValues {
    return this.data.start ?? {};
  }
  /** Only what is different for this customer. */
  startOf = (id: string): StartValues => this.list().find((c) => c.id === id)?.start ?? {};
  /** What new projects begin with: for all with `id` '', else for this customer. */
  setStart(id: string, given: unknown) {
    const parsed = StartValuesSchema.safeParse(given);
    if (!parsed.success) throw new ServiceError('input');
    const start = tidyStart(parsed.data);
    const put = <T extends { start?: StartValues }>(x: T): T => {
      const next = { ...x };
      delete next.start;
      return hasStart(start) ? { ...next, start } : next;
    };
    if (id) this.patch(id, put);
    else this.save(put(this.data));
  }

  /** The picture of a customer, in base64; null takes it away. */
  setLogo(id: string, picture: string | null) {
    this.get(id);
    if (picture !== null) {
      const data = Buffer.from(/^[A-Za-z0-9+/]+={0,2}$/.test(picture) ? picture : '', 'base64');
      if (!pictureType(data)) throw new ServiceError('logo');
      mkdirSync(this.logos, { recursive: true, mode: 0o700 });
      writeBinaryPrivate(join(this.logos, id), data);
      const logo = createHash('sha256').update(data).digest('hex').slice(0, 12);
      return this.patch(id, (c) => ({ ...c, logo }));
    }
    this.patch(id, (c) => {
      const next = { ...c };
      delete next.logo;
      return next;
    });
    rmSync(join(this.logos, id), { force: true });
  }
  /** null = there is none. */
  logoOf(id: string): { data: Buffer; type: string } | null {
    if (!this.data.customers.some((c) => c.id === id && c.logo)) return null;
    try {
      const data = readFileSync(join(this.logos, id));
      const type = pictureType(data);
      return type && { data, type };
    } catch {
      // Lost, or a backup without it: the name is shown.
      return null;
    }
  }

  /** What a backup of StrataProx has of the customers; null = nothing that can be read. */
  static in(
    dir: string,
  ): Pick<File, 'customers' | 'projects' | 'servers' | 'numbers' | 'start'> | null {
    try {
      const read: unknown = JSON.parse(readFileSync(join(dir, 'customers.json'), 'utf8'));
      return isFile(read) ? read : null;
    } catch {
      return null;
    }
  }
  /** Whether what is here is the same: name, number, mail and picture. */
  same(theirs: Kept, number?: string): boolean {
    const now = this.data.customers.find((c) => c.id === theirs.id);
    const of = (c: Kept | undefined) =>
      JSON.stringify([c?.name, c?.mail ?? null, c?.logo ?? null, c?.fit ?? null, c?.start ?? null]);
    return of(now) === of(theirs) && (!number || number === this.numberOf('customers', theirs.id));
  }

  /** The number something had in a backup, unless another one has it by now. */
  numberBack(dir: string, kind: NumberKind, id: string, there: (id: string) => boolean) {
    const then = Customers.in(dir)?.numbers?.[kind]?.[id];
    try {
      if (then) this.setNumber(kind, id, String(then), there);
    } catch {
      // Then it gets another one.
    }
    this.numberAll(kind, [id]);
  }

  /** Takes a customer out of a backup, under the same ID; one that is here gets what it had then. */
  takeBack(dir: string, theirs: Kept) {
    const { id } = theirs;
    if (id !== OWN_CUSTOMER && !/^[0-9a-f]{12}$/.test(id)) throw new ServiceError('input');
    const here = this.data.customers.some((c) => c.id === id);
    if (!here && this.data.customers.length >= MAX_CUSTOMERS) throw new ServiceError('input');
    let name = '';
    if (id !== OWN_CUSTOMER) {
      // Another one may be called the same by now.
      const taken = (n: string) =>
        this.data.customers.some((c) => c.id !== id && fold(c.name) === fold(n));
      const base = String(theirs.name).slice(0, 70);
      name = base;
      for (let n = 2; taken(name); n++) name = `${base} (${n})`;
      name = this.nameFrom(name, id);
    }
    const createdAt = String(theirs.createdAt ?? '');
    const next: Kept = { id, name, createdAt, ...(theirs.fit && { fit: theirs.fit }) };
    this.save({
      ...this.data,
      customers: here
        ? this.data.customers.map((c) => (c.id === id ? next : c))
        : [...this.data.customers, next],
    });
    this.numberBack(dir, 'customers', id, this.has);
    if (theirs.mail) this.setMail(id, theirs.mail);
    if (theirs.start) this.setStart(id, theirs.start);
    if (!theirs.logo) return rmSync(join(this.logos, id), { force: true });
    try {
      this.setLogo(id, readFileSync(join(dir, 'customer-logos', id)).toString('base64'));
    } catch {
      // The picture is not in it, or is none: the name is shown.
    }
  }

  /** The customer goes; whatever still belongs to them has to be gone before (offboard.ts). */
  remove(id: string) {
    if (id === OWN_CUSTOMER) throw new ServiceError('input');
    this.get(id);
    const rest = (list: Record<string, string>) =>
      Object.fromEntries(Object.entries(list).filter(([, c]) => c !== id));
    this.save({
      ...this.data,
      customers: this.data.customers.filter((c) => c.id !== id),
      projects: rest(this.data.projects),
      servers: rest(this.data.servers),
    });
    rmSync(join(this.logos, id), { force: true });
  }
}
