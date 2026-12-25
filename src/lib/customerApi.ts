import type { CustomerLeft, CustomerMail, CustomerState } from './serviceTypes.ts';
import { postJson, readJson } from './serviceApi.ts';

/** Customers of the self-hosted edition, for administrators. */
export const customers = async () =>
  (await readJson<{ customers: CustomerState[] }>('customers')).customers;
export const addCustomer = async (name: string) =>
  (await postJson<{ id: string }>('customers/add', { name })).id;
export const renameCustomer = (id: string, name: string) =>
  postJson('customers/rename', { id, name });
/** Moves a project to another customer, with the connections only it uses. */
export const giveProject = (project: string, id: string) =>
  postJson('customers/project', { project, id });
export const giveServer = (server: string, id: string) =>
  postJson('customers/server', { server, id });
/** Who gets the nightly report about this customer only; null = nobody. */
export const setCustomerMail = (id: string, mail: CustomerMail | null) =>
  postJson('customers/mail', { id, ...(mail ?? { to: null }) });
/** The logo as a small picture in base64; null takes it away. */
export const setCustomerLogo = (id: string, picture: string | null) =>
  postJson('customers/logo', { id, picture });
/** Everything of theirs goes for good. An error of the login comes as `{ error }`. */
export const customerLeaves = (id: string, people: string[]) =>
  postJson<CustomerLeft | { error: string }>('customers/leave', { id, people });
