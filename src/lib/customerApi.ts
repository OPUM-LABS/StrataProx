// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CustomerLeft, CustomerMail, CustomerState } from './serviceTypes.ts';
import type { StartValues } from '../model/startValues.ts';
import { postJson, readJson } from './serviceApi.ts';

/** Customers of the self-hosted edition, for administrators. */
export const customers = async () =>
  (await readJson<{ customers: CustomerState[] }>('customers')).customers;
/** The number StrataProx would give the next one. */
export const nextCustomerNumber = async () => (await readJson<{ next: string }>('customers')).next;
/** `number` '' = as StrataProx gives it. */
export const addCustomer = async (name: string, number = '') =>
  (await postJson<{ id: string }>('customers/add', { name, number })).id;
export const numberCustomer = (id: string, number: string) =>
  postJson('customers/number', { id, number });
export const numberProject = (id: string, number: string) =>
  postJson(`projects/${id}/number`, { number });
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
/** What new projects begin with; `id` '' = those of every customer. */
export const setStartValues = (id: string, values: StartValues) =>
  postJson('customers/start', { id, values });
/** Everything of theirs goes for good. An error of the login comes as `{ error }`. */
export const customerLeaves = (id: string, people: string[]) =>
  postJson<CustomerLeft | { error: string }>('customers/leave', { id, people });
