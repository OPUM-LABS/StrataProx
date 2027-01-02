// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { fit } from './en/fit.ts';
import { leave } from './en/leave.ts';
import { fit as deFit } from './de/fit.ts';
import { leave as deLeave } from './de/leave.ts';
import { app as deApp } from './de/app.ts';
import { admin as deAdmin } from './de/admin.ts';
import { bare as deBare } from './de/bare.ts';
import { serverList as deServerList } from './de/serverList.ts';
import { backups as deBackups } from './de/backups.ts';
import { branding as deBranding } from './de/branding.ts';
import { startValues as deStartValues } from './de/startValues.ts';
import { portFinder as dePortFinder } from './de/portFinder.ts';
import { common as deCommon } from './de/common.ts';
import { customers as deCustomers } from './de/customers.ts';
import { files as deFiles } from './de/files.ts';
import { snippets as deSnippets } from './de/snippets.ts';
import { guests as deGuests } from './de/guests.ts';
import { guided as deGuided } from './de/guided.ts';
import { health as deHealth } from './de/health.ts';
import { home as deHome } from './de/home.ts';
import { engine as deEngine } from './de/engine/index.ts';
import { output as deOutput } from './de/output.ts';
import { projects as deProjects } from './de/projects.ts';
import { rooms as deRooms } from './de/rooms.ts';
import { rules as deRules } from './de/rules/index.ts';
import { bare } from './en/bare.ts';
import { serverList } from './en/serverList.ts';
import { security as deSecurity } from './de/security.ts';
import { servers as deServers } from './de/servers.ts';
import { service as deService } from './de/service.ts';
import { services as deServices } from './de/services.ts';
import { storage as deStorage } from './de/storage.ts';
import { journal as deJournal } from './de/journal.ts';
import { moves as deMoves } from './de/moves.ts';
import { ceph as deCeph } from './de/ceph.ts';
import { trouble as deTrouble } from './de/trouble.ts';
import { ups as deUps } from './de/ups.ts';
import { selfBackup as deSelfBackup } from './de/selfBackup.ts';
import { version as deVersion } from './de/version.ts';
import { netStart as deNetStart } from './de/netStart.ts';
import { wizard as deWizard } from './de/wizard.ts';
import { app } from './en/app.ts';
import { admin } from './en/admin.ts';
import { backups } from './en/backups.ts';
import { branding } from './en/branding.ts';
import { startValues } from './en/startValues.ts';
import { portFinder } from './en/portFinder.ts';
import { common } from './en/common.ts';
import { customers } from './en/customers.ts';
import { files } from './en/files.ts';
import { snippets } from './en/snippets.ts';
import { guests } from './en/guests.ts';
import { guided } from './en/guided.ts';
import { health } from './en/health.ts';
import { home } from './en/home.ts';
import { engine } from './en/engine/index.ts';
import { output } from './en/output.ts';
import { projects } from './en/projects.ts';
import { journal } from './en/journal.ts';
import { moves } from './en/moves.ts';
import { rooms } from './en/rooms.ts';
import { rules } from './en/rules/index.ts';
import { security } from './en/security.ts';
import { servers } from './en/servers.ts';
import { service } from './en/service.ts';
import { services } from './en/services.ts';
import { storage } from './en/storage.ts';
import { ceph } from './en/ceph.ts';
import { trouble } from './en/trouble.ts';
import { ups } from './en/ups.ts';
import { selfBackup } from './en/selfBackup.ts';
import { version } from './en/version.ts';
import { netStart } from './en/netStart.ts';
import { wizard } from './en/wizard.ts';
import type { Locale, Translation } from './types.ts';

/** English catalog: the source of all keys. */
export const en = {
  admin,
  backups,
  bare,
  serverList,
  fit,
  leave,
  rooms,
  branding,
  startValues,
  portFinder,
  selfBackup,
  version,
  common,
  customers,
  files,
  snippets,
  app,
  health,
  home,
  netStart,
  wizard,
  storage,
  output,
  rules,
  engine,
  projects,
  guests,
  journal,
  moves,
  security,
  guided,
  servers,
  ceph,
  trouble,
  ups,
  service,
  services,
};
export type Messages = typeof en;

export const de: Translation<Messages> = {
  admin: deAdmin,
  backups: deBackups,
  bare: deBare,
  serverList: deServerList,
  fit: deFit,
  leave: deLeave,
  rooms: deRooms,
  branding: deBranding,
  startValues: deStartValues,
  portFinder: dePortFinder,
  selfBackup: deSelfBackup,
  version: deVersion,
  common: deCommon,
  customers: deCustomers,
  files: deFiles,
  snippets: deSnippets,
  app: deApp,
  health: deHealth,
  home: deHome,
  netStart: deNetStart,
  wizard: deWizard,
  storage: deStorage,
  output: deOutput,
  rules: deRules,
  engine: deEngine,
  projects: deProjects,
  guests: deGuests,
  journal: deJournal,
  moves: deMoves,
  security: deSecurity,
  guided: deGuided,
  servers: deServers,
  ceph: deCeph,
  trouble: deTrouble,
  ups: deUps,
  service: deService,
  services: deServices,
};

export const MESSAGES: Record<Locale, Messages> = { en, de: de as Messages };
