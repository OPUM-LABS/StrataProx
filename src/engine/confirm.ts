// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isAdmin, whoMay } from './accessState.ts';
import { hasAdmin } from '../model/people.ts';
import { channelsOf, withChannels } from './notifications.ts';
import { createDefaultConfig } from '../model/defaults.ts';
import { derive, type Derived } from '../model/derive.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, ReportChapter, RestoreTests, TaskLog } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { WizardStep } from '../lib/routes.ts';
import { unreadRules } from './rules/unread.ts';
import type { SecurityTopic } from './securityConcept.ts';

/**
 * What a document says about a running cluster though no server tells it (Documentation round 1):
 * one list of questions for the documents and their page. Until someone answers one, the
 * documents say “not confirmed” in its place. An answer behind which there is a setting changes
 * that setting; the others are kept in `meta.answers`. A planned installation asks nothing: its
 * documents describe the plan. Pure.
 */

export const QUESTION_IDS = [
  'switches',
  'ups',
  'bootDisk',
  'replication',
  'schedule',
  'retention',
  'backupPlace',
  'offsite',
  'restoreTest',
  'backupRights',
  'backupChecked',
  'accounts',
  'secondFactor',
  'ssh',
  'firewall',
  'oob',
  'certificate',
  'diskEncryption',
  'syslog',
  'alerts',
  'updates',
] as const;
export type QuestionId = (typeof QUESTION_IDS)[number];

/** `unknown` = nobody has answered. */
export type Answer =
  | 'unknown'
  | 'yes'
  | 'no'
  | 'asSet'
  | 'own'
  | 'vm'
  | 'remote'
  | 'separate'
  | 'shared'
  | 'none'
  | 'single'
  | 'zfs-mirror'
  | 'hw-raid';

interface Question {
  options: readonly Exclude<Answer, 'unknown'>[];
  topic: SecurityTopic;
  /** Chapters that say something about it; the security concept and the review name all. */
  chapters: readonly ReportChapter[];
  setting?: { step: WizardStep; field: string };
  applies?: (config: ProjectConfig, d: Derived) => boolean;
  /** Its entry in `meta.unread`; without one, no server can ever tell it. */
  unread?: string;
  /** The answer its setting gives; without a setting only `meta.answers` has it. */
  get?: (config: ProjectConfig) => Answer;
  /** Puts an answer into the setting. */
  set?: (config: ProjectConfig, answer: Answer) => ProjectConfig;
  /** What the setting is as long as nobody touched it. */
  base?: Answer;
  /** Checks besides its own that an answer can set off; tests/score.test.ts finds a missing one. */
  sets?: readonly string[];
  /** Instead of `base`, for settings with more values than answers. */
  untouched?: (config: ProjectConfig) => boolean;
}

const yes = (v: boolean): Answer => (v ? 'yes' : 'no');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const withBackup = (_: ProjectConfig, d: Derived) => d.hasBackup;
const withPbs = (_: ProjectConfig, d: Derived) => d.usesPbs;
const backup = (c: ProjectConfig, patch: Partial<ProjectConfig['backup']>): ProjectConfig => ({
  ...c,
  backup: { ...c.backup, ...patch },
});
const security = (c: ProjectConfig, patch: Partial<ProjectConfig['security']>): ProjectConfig => ({
  ...c,
  security: { ...c.security, ...patch },
});

const QUESTIONS: Record<QuestionId, Question> = {
  switches: {
    options: ['yes', 'no'],
    topic: 'availability',
    chapters: ['diagram', 'failures', 'switchPorts', 'emCases'],
    setting: { step: 'network', field: 'network.switch.redundantSwitches' },
    applies: (_, d) => d.isCluster,
    unread: 'spof.single-switch',
    sets: ['quorum.site-loss', 'spof.single-uplink', 'backup.single-uplink', 'network.mlag-without-lacp'], // prettier-ignore
    get: (c) => yes(c.network.switch.redundantSwitches),
    set: (c, a) => ({
      ...c,
      network: {
        ...c.network,
        switch: { ...c.network.switch, redundantSwitches: a === 'yes' },
      },
    }),
    base: 'yes',
  },
  ups: {
    options: ['yes', 'no'],
    topic: 'availability',
    chapters: ['failures', 'emCases'],
    setting: { step: 'backup', field: 'power.ups' },
    unread: 'power.no-ups',
    get: (c) => yes(c.power.ups !== 'none'),
    set: (c, a) => ({ ...c, power: { ...c.power, ups: a === 'yes' ? 'one' : 'none' } }),
    base: 'no',
  },
  bootDisk: {
    options: ['single', 'zfs-mirror', 'hw-raid'],
    topic: 'availability',
    chapters: ['failures', 'facts', 'emCases'],
    setting: { step: 'storage', field: 'storage.bootDisk' },
    unread: 'read.boot-disk',
    get: (c) => c.storage.bootDisk,
    set: (c, a) => ({
      ...c,
      storage: { ...c.storage, bootDisk: a as ProjectConfig['storage']['bootDisk'] },
    }),
    base: createDefaultConfig().storage.bootDisk,
  },
  replication: {
    options: ['yes', 'no'],
    topic: 'availability',
    chapters: ['failures', 'emCases', 'facts'],
    applies: (c, d) => d.isCluster && c.storage.primary === 'zfs-replication',
    unread: 'read.replication',
    get: (c) => (c.storage.zfs.replicated === false ? 'no' : 'yes'),
    set: (c, a) => ({
      ...c,
      storage: { ...c.storage, zfs: { ...c.storage.zfs, replicated: a === 'yes' } },
    }),
    base: 'yes',
  },
  schedule: {
    options: ['asSet'],
    topic: 'backup',
    chapters: ['backup'],
    setting: { step: 'backup', field: 'backup.schedule' },
    applies: withPbs,
    unread: 'read.schedule',
    get: () => 'asSet',
    untouched: (c) => same(c.backup.schedule, createDefaultConfig().backup.schedule),
  },
  retention: {
    options: ['asSet'],
    topic: 'backup',
    chapters: ['backup', 'failures'],
    setting: { step: 'backup', field: 'backup.retention' },
    applies: withPbs,
    unread: 'read.retention',
    get: () => 'asSet',
    untouched: (c) => same(c.backup.retention, createDefaultConfig().backup.retention),
  },
  backupPlace: {
    options: ['own', 'vm', 'remote'],
    topic: 'backup',
    chapters: ['backup', 'diagram', 'facts'],
    setting: { step: 'backup', field: 'backup.pbsPlacement' },
    applies: withPbs,
    unread: 'backup.pbs-in-cluster',
    sets: ['backup.vm-space', 'network.vm-cut-off', 'network.address-outside', 'backup.no-offsite'],
    get: (c) => (c.backup.pbsPlacement === 'dedicated' ? 'own' : c.backup.pbsPlacement),
    set: (c, a) =>
      backup(c, { pbsPlacement: a === 'vm' ? 'vm' : a === 'remote' ? 'remote' : 'dedicated' }),
    base: 'own',
  },
  offsite: {
    options: ['yes', 'no'],
    topic: 'backup',
    chapters: ['backup', 'facts'],
    setting: { step: 'backup', field: 'backup.offsiteCopy' },
    // Backups at another site are that copy.
    applies: (c, d) => d.hasBackup && !(d.usesPbs && c.backup.pbsPlacement === 'remote'),
    unread: 'backup.no-offsite',
    get: (c) => yes(c.backup.offsiteCopy),
    set: (c, a) => backup(c, { offsiteCopy: a === 'yes' }),
    base: 'no',
  },
  restoreTest: {
    options: ['yes', 'no'],
    topic: 'backup',
    chapters: ['backup'],
    setting: { step: 'operations', field: 'operations.restoreTestEvery' },
    applies: withBackup,
  },
  backupRights: { options: ['yes', 'no'], topic: 'backup', chapters: [], applies: withPbs },
  backupChecked: { options: ['yes', 'no'], topic: 'backup', chapters: [], applies: withPbs },
  accounts: {
    // Own accounts are entered by name.
    options: ['no'],
    topic: 'access',
    chapters: [],
    setting: { step: 'operations', field: 'security.admins' },
    unread: 'operations.only-root',
    get: (c) => yes(hasAdmin(c)),
    base: 'no',
  },
  secondFactor: { options: ['yes', 'no'], topic: 'access', chapters: [] },
  ssh: {
    options: ['yes', 'no'],
    topic: 'access',
    chapters: [],
    setting: { step: 'operations', field: 'security.sshKeysOnly' },
    unread: 'security.ssh-passwords',
    get: (c) => yes(c.security.sshKeysOnly),
    set: (c, a) => security(c, { sshKeysOnly: a === 'yes' }),
    base: 'no',
  },
  firewall: { options: ['yes', 'no'], topic: 'network', chapters: [] },
  oob: {
    options: ['separate', 'shared', 'none'],
    topic: 'network',
    chapters: [],
    setting: { step: 'network', field: 'network.oob.placement' },
    unread: 'network.oob-none',
    get: (c) => c.network.oob.placement,
    set: (c, a) => ({
      ...c,
      network: {
        ...c.network,
        // On a cluster that runs, the number and the addresses of a new design are nobody's.
        oob: {
          ...c.network.oob,
          placement: a as ProjectConfig['network']['oob']['placement'],
          ...(c.meta.running && !c.network.oob.addresses && { vlan: null, ...(a === 'shared' && { uses: 'management' as const }) }), // prettier-ignore
        },
      },
    }),
    base: 'none',
  },
  certificate: {
    options: ['yes', 'no'],
    topic: 'encryption',
    chapters: [],
    setting: { step: 'operations', field: 'security.certificate' },
    get: (c) => yes(c.security.certificate !== 'self-signed'),
    set: (c, a) => security(c, { certificate: a === 'yes' ? 'custom' : 'self-signed' }),
    base: 'no',
  },
  diskEncryption: {
    options: ['yes', 'no'],
    topic: 'encryption',
    chapters: [],
    applies: (c) =>
      hasCeph(c) || (c.storage.primary !== 'shared-block' && c.storage.primary !== 'shared-file'),
    setting: { step: 'operations', field: 'security.osdEncryption' },
    set: (c, a) => (hasCeph(c) ? security(c, { osdEncryption: a === 'yes' }) : c),
  },
  syslog: {
    // A log server is entered with its address.
    options: ['no'],
    topic: 'logging',
    chapters: [],
    setting: { step: 'operations', field: 'security.syslogServer' },
    get: (c) => yes(c.security.syslogServer !== ''),
    base: 'no',
  },
  alerts: {
    options: ['yes', 'no'],
    topic: 'logging',
    chapters: [],
    setting: { step: 'operations', field: 'notifications.channel' },
    unread: 'operations.no-alerts',
    get: (c) => yes(c.notifications.channel !== 'none'),
    set: (c, a) => ({
      ...c,
      notifications: withChannels(
        c.notifications,
        a === 'no' ? [] : c.notifications.channel === 'none' ? ['smtp'] : channelsOf(c),
      ),
    }),
    base: 'yes',
  },
  updates: {
    options: ['yes', 'no'],
    topic: 'updates',
    chapters: [],
    setting: { step: 'operations', field: 'operations.updateEvery' },
  },
};

/** Checks on something the files of a server may leave out; until it is answered nobody knows. */
const READ_FOR: Record<string, QuestionId> = {
  'spof.boot-disk': 'bootDisk',
  'backup.short-retention': 'retention',
  'storage.local-ha': 'replication',
};

/** The question whose answer a check of the health check waits for. */
export const questionOfRule = (ruleId: string): QuestionId | undefined =>
  READ_FOR[ruleId] ?? QUESTION_IDS.find((id) => QUESTIONS[id].unread === ruleId);

/** Every check an answer to it can change. */
export const questionRules = (id: QuestionId): string[] => [
  ...(QUESTIONS[id].unread ? [QUESTIONS[id].unread] : []),
  ...Object.keys(READ_FOR).filter((rule) => READ_FOR[rule] === id),
  ...(QUESTIONS[id].sets ?? []),
];

/** Checks that found nothing only because nobody said how it is. */
export function unreadChecks(config: ProjectConfig): ReadonlySet<string> {
  const open = new Set(openQuestions(config));
  return new Set(Object.keys(READ_FOR).filter((rule) => open.has(READ_FOR[rule]!)));
}

/** The check that asks this question while nobody has answered it. */
export const ruleOfQuestion = (id: QuestionId): string | undefined => QUESTIONS[id].unread;
export const questionTopic = (id: QuestionId): SecurityTopic => QUESTIONS[id].topic;
export const questionOptions = (id: QuestionId) => QUESTIONS[id].options;
export const questionSetting = (id: QuestionId) => QUESTIONS[id].setting;

/** The answer to a question as it stands; `unknown` until someone gave it. */
export function answerOf(config: ProjectConfig, id: QuestionId): Answer {
  const q = QUESTIONS[id];
  const kept = config.meta.answers?.[id] as Answer | undefined;
  if (!q.get) return kept ?? 'unknown';
  const untouched = q.untouched ? q.untouched(config) : q.get(config) === q.base;
  if (config.meta.built) return q.get(config);
  const open = q.unread ? unreadRules(config).includes(q.unread) : kept === undefined;
  return open && untouched ? 'unknown' : q.get(config);
}

/** The questions nobody has answered yet; none for a planned installation. */
export function openQuestions(config: ProjectConfig): QuestionId[] {
  if (!config.meta.running || config.meta.built) return [];
  const d = derive(config);
  return QUESTION_IDS.filter(
    (id) => (QUESTIONS[id].applies?.(config, d) ?? true) && answerOf(config, id) === 'unknown',
  );
}

/** Of a cluster built from its design: what no setting of it says, and nobody has confirmed. */
export function unsaid(config: ProjectConfig): QuestionId[] {
  const d = derive(config);
  return QUESTION_IDS.filter((id) => {
    const q = QUESTIONS[id];
    // The disks are encrypted where the design says so.
    if (q.get || id === 'diskEncryption' || !(q.applies?.(config, d) ?? true)) return false;
    return (config.meta.answers?.[id] ?? 'unknown') === 'unknown';
  });
}

/**
 * The config with the answers a read of the servers gives to questions nobody has answered: that
 * every stored backup was checked, and whether the firewall is on. For what the documents say.
 */
export function withSeenAnswers(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  tests?: RestoreTests,
  /** What was done of the routines: whoever installs updates has answered whether anybody does. */
  log: readonly Pick<TaskLog, 'task' | 'result' | 'day'>[] = [],
): ProjectConfig {
  const open = new Set([...openQuestions(config), ...(config.meta.built ? unsaid(config) : [])]);
  const reads = Object.values(currentReads(servers));
  const seen: Partial<Record<QuestionId, Answer>> = {};
  const stored = reads.flatMap((f) => (f.stored ?? []).filter((s) => s.type === 'pbs').flatMap((s) => s.guests)); // prettier-ignore
  // The newest ones wait for the next check: that most are checked and none is bad says that it runs.
  const checked = stored.filter((g) => g.verified === true).length;
  if (
    open.has('backupChecked') &&
    checked * 2 > stored.length &&
    stored.every((g) => g.verified !== false)
  )
    seen.backupChecked = 'yes';
  if (open.has('restoreTest') && tests?.done.some((x) => x.result === 'ok')) seen.restoreTest = 'yes'; // prettier-ignore
  // Once is no routine: “every month” stood on the paper of a cluster taken over that day (round 31).
  const rounds = new Set(log.filter((e) => e.task === 'operate.updates' && e.result === 'ok').map((e) => e.day.slice(0, 7))); // prettier-ignore
  if (open.has('updates') && rounds.size > 1) seen.updates = 'yes';
  // Who may do everything the servers tell, and another page of the app has shown it all along.
  const access = reads.find((f) => f.access)?.access;
  const others =
    access && whoMay(access).filter((w) => !w.token && isAdmin(w) && w.id !== 'root@pam');
  if (open.has('accounts') && others) seen.accounts = others.length > 0 ? 'yes' : 'no';
  const walls = reads.map((f) => f.firewall);
  if (open.has('firewall') && walls.length > 0 && walls.every((w) => w !== undefined)) {
    if (walls.every((w) => w.on && w.running)) seen.firewall = 'yes';
    else if (walls.every((w) => !w.on)) seen.firewall = 'no';
  }
  return (Object.entries(seen) as [QuestionId, Answer][]).reduce((c, [id, a]) => {
    const q = QUESTIONS[id];
    // The setting itself stays: a read answers the question, it does not design anything.
    const answers = { ...c.meta.answers, [id]: a };
    const unread = q.unread ? { unread: unreadRules(c).filter((x) => x !== q.unread) } : {};
    return { ...c, meta: { ...c.meta, answers, ...unread } };
  }, config);
}

/** By setting: what nobody confirmed there yet, and the answer its present value stands for. */
export function assumedAt(
  config: ProjectConfig,
): Map<string, { id: QuestionId; answer: Answer | null }> {
  return new Map(
    openQuestions(config).flatMap((id) => {
      const q = QUESTIONS[id];
      if (!q.setting) return [];
      const answer = q.get?.(config) ?? (q.options.includes('asSet') ? 'asSet' : 'unknown');
      return [[q.setting.field, { id, answer: answer === 'unknown' ? null : answer }] as const];
    }),
  );
}

/**
 * The questions to show for the chosen chapters: open ones, and those answered here, so an answer
 * can be changed. What the import read is no question.
 */
export function askedQuestions(
  config: ProjectConfig,
  chapterOn: (id: ReportChapter) => boolean,
): QuestionId[] {
  if (!config.meta.running || config.meta.built) return [];
  const open = new Set(openQuestions(config));
  const d = derive(config);
  return QUESTION_IDS.filter((id) => {
    const q = QUESTIONS[id];
    if (!(q.applies?.(config, d) ?? true)) return false;
    if (!open.has(id) && config.meta.answers?.[id] === undefined) return false;
    return chapterOn('security') || q.chapters.some(chapterOn);
  });
}

/** The project with this answer; `unknown` takes an earlier one back. */
export function withAnswer(config: ProjectConfig, id: QuestionId, answer: Answer): ProjectConfig {
  const q = QUESTIONS[id];
  const answers = { ...config.meta.answers };
  if (answer === 'unknown') delete answers[id];
  else answers[id] = answer;
  const unread = q.unread
    ? [
        ...unreadRules(config).filter((x) => x !== q.unread),
        ...(answer === 'unknown' ? [q.unread] : []),
      ]
    : config.meta.unread;
  const next = {
    ...config,
    meta: { ...config.meta, answers, ...(unread ? { unread: [...unread] } : {}) },
  };
  const value = answer === 'unknown' ? q.base : answer;
  // Without a base, taking an answer back leaves the setting: the documents then say nothing.
  return q.set && value ? q.set(next, value) : next;
}
