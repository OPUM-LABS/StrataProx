// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  BACKUP_PARTS,
  RESTORE_SETTINGS,
  type BackupPart,
  type RestoreChoice,
  type RestoreSetting,
} from '../src/lib/backupTypes.ts';
import type { Backups } from './backups.ts';
import {
  allowedLine,
  allowKey,
  scanTarget,
  targetFrom,
  targetKey,
  testTarget,
} from './backupTarget.ts';
import type { Login } from './login.ts';
import type { Restore } from './restore.ts';
import { ServiceError } from './servers.ts';
import type { Who } from './signIns.ts';

/**
 * Requests under `/api/backup`, for administrators. A backup holds every key and login there is, so
 * whatever decides who can open one, or brings something back, needs password and code once more,
 * like a change of the people (login.ts). Making one does not: it is encrypted for whoever knows the
 * passphrase.
 */

export interface BackupContext {
  backups: Backups;
  restore: Restore;
  login: Login;
  session: string;
  who: Who;
  /** Who is noted at what comes back. */
  by: string;
}

type Given = Record<string, unknown>;
const text = (given: Given, name: string) => (typeof given[name] === 'string' ? given[name] : '');
const texts = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 10_000) : [];

/** As the page sent it, without anything that is none. */
export function choiceFrom(given: Given): RestoreChoice {
  const map = <T extends string>(v: unknown, of: readonly T[]) =>
    Object.fromEntries(
      Object.entries(v && typeof v === 'object' ? (v as Given) : {}).filter((e): e is [string, T] =>
        of.includes(e[1] as T),
      ),
    );
  return {
    ...{ customers: texts(given.customers), connections: texts(given.connections) },
    projects: map(given.projects, ['backup', 'both'] as const),
    people: map(given.people, ['login', 'invite'] as const),
    settings: texts(given.settings).filter((s): s is RestoreSetting =>
      (RESTORE_SETTINGS as readonly string[]).includes(s),
    ),
    log: given.log === true,
    files: given.files === true,
    snippets: given.snippets === true,
    deployments: texts(given.deployments),
  };
}

/** null = no such path. `given` null = only looks. */
export async function backupApi(
  { backups, restore, login, session, who, by }: BackupContext,
  path: string,
  given: Given | null,
): Promise<object | null> {
  if (!given)
    return path === '' ? backups.state(restore.view(), login.unlockedSeconds(session)) : null;
  /** Goes on being unlocked with everything that needs it. */
  const unlocked = () => {
    const r = login.whileUnlocked(session, () => ({}));
    if ('error' in r) throw new ServiceError('unlock');
  };
  switch (path) {
    case 'plan':
      unlocked();
      backups.setPlan(given);
      return {};
    case 'passphrase':
      unlocked();
      await backups.setPassphrase(text(given, 'passphrase'));
      return {};
    case 'make': {
      const parts = texts(given.parts).filter((p): p is BackupPart =>
        (BACKUP_PARTS as readonly string[]).includes(p),
      );
      const projects = Array.isArray(given.projects) ? texts(given.projects) : null;
      const name = await backups.make('manual', { parts, projects });
      void backups.copy().catch(() => undefined);
      return { name };
    }
    case 'remove':
      unlocked();
      backups.remove(text(given, 'name'));
      return {};
    case 'open':
      unlocked();
      await restore.look(text(given, 'name'), text(given, 'passphrase'));
      return {};
    case 'close':
      if (!backups.working) restore.close();
      return {};
    case 'restore': {
      unlocked();
      const suffix = text(given, 'suffix').trim().slice(0, 40);
      // eslint-disable-next-line no-control-regex
      if (!suffix || /[\u0000-\u001f]/.test(suffix)) throw new ServiceError('input');
      return restore.take(choiceFrom(given), { who, session, by, suffix });
    }
    case 'target/scan':
      return {
        ...(await scanTarget(text(given, 'address'))),
        line: allowedLine(targetKey(backups.dataDir)),
      };
    case 'target': {
      unlocked();
      const target = targetFrom(given);
      if (text(given, 'password')) await allowKey(backups.dataDir, target, text(given, 'password'));
      backups.setTarget(target);
      return {};
    }
    case 'target/off':
      unlocked();
      backups.setTarget(null);
      return {};
    case 'target/copy':
      return { result: await backups.copy() };
    case 'target/list': {
      const target = backups.targetStored;
      if (!target) throw new ServiceError('notFound');
      try {
        return { names: (await testTarget(backups.dataDir, target)).sort().reverse() };
      } catch {
        throw new ServiceError('backupCopy');
      }
    }
    case 'target/fetch':
      return { name: await backups.fetch(text(given, 'name')) };
    default:
      return null;
  }
}
