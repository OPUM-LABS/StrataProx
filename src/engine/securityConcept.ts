// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { directoriesOf, hasAdmin, peopleOf, rolesUsed } from '../model/people.ts';
import { hearsFailures, targetsOf } from './notifications.ts';
import { storageTargets } from '../model/backupTargets.ts';
import { answerOf, openQuestions, questionTopic, unsaid, type QuestionId } from './confirm.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { isMetro, isTwoSites, siteName } from '../model/derive.ts';
import { disksStay, zfsReplication, hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, SecurityFramework } from '../model/schema.ts';
import { simulateFailure, worstServer, type FailureScenario } from './failures.ts';
import { firewallPlan } from './firewall.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import type { Evaluation } from './rulesEngine.ts';
import { switchCount } from './switchFailure.ts';
import { networkSwitches, onlyForMaintenance } from '../model/switches.ts';

/**
 * The security concept of the documents: what the plan does per topic, what stays open, and
 * what only the organisation can settle. It never says that a plan complies with anything:
 * the frameworks are mostly about processes and people, which a plan cannot know.
 *
 * Open points come from the checks and the failure simulation, so the chapter cannot
 * contradict the design review.
 */

export const SECURITY_TOPICS = [
  'access',
  'network',
  'encryption',
  'backup',
  'availability',
  'logging',
  'updates',
] as const;
export type SecurityTopic = (typeof SECURITY_TOPICS)[number];

export const ORG_TOPICS = [
  'responsibility',
  'risk',
  'incident',
  'physical',
  'guests',
  'training',
  'suppliers',
  'disposal',
] as const;
export type OrgTopic = (typeof ORG_TOPICS)[number];

/**
 * Where each topic is found. Checked on 2026-12-19:
 * - NIS2: Directive (EU) 2022/2555, Article 21(2) on EUR-Lex; which point a topic belongs to
 *   follows the headings of Implementing Regulation (EU) 2024/2690.
 * - DSG/DSV: SR 235.1 and SR 235.11 (as at 1 December 2025) on Fedlex.
 * - IT-Grundschutz: the BSI's lists of the building blocks of Edition 2023 and its standards.
 * - ISO/IEC 27001:2022: the standard is not public; the numbers and names of Annex A were
 *   compared in two independent lists.
 */
export const REFERENCES: Record<SecurityFramework, Record<SecurityTopic | OrgTopic, string>> = {
  iso27001: {
    access: 'A.5.16, A.8.2, A.8.5',
    network: 'A.8.20, A.8.22',
    encryption: 'A.8.24',
    backup: 'A.8.13',
    availability: 'A.8.14',
    logging: 'A.8.15, A.8.16',
    updates: 'A.8.8, A.8.32',
    responsibility: 'A.5.2',
    risk: '6.1.2, 8.2',
    incident: 'A.5.24, A.5.26',
    physical: 'A.7.2, A.7.5',
    guests: 'A.8.7, A.8.8',
    training: 'A.6.3',
    suppliers: 'A.5.19',
    disposal: 'A.7.14, A.8.10',
  },
  grundschutz: {
    access: 'ORP.4, OPS.1.1.2',
    network: 'NET.1.1, NET.3.2',
    encryption: 'CON.1',
    backup: 'CON.3',
    availability: 'SYS.1.5, SYS.1.8, DER.4',
    logging: 'OPS.1.1.5, DER.1',
    updates: 'OPS.1.1.3',
    responsibility: 'ISMS.1, ORP.1',
    risk: 'BSI 200-2, 200-3',
    incident: 'DER.2.1',
    physical: 'INF.2, INF.5',
    guests: 'SYS.1.1, OPS.1.1.4',
    training: 'ORP.3',
    suppliers: 'OPS.2.3',
    disposal: 'CON.6',
  },
  nis2: {
    access: 'Art. 21(2)(i), (j)',
    network: 'Art. 21(2)(e)',
    encryption: 'Art. 21(2)(h)',
    backup: 'Art. 21(2)(c)',
    availability: 'Art. 21(2)(c)',
    logging: 'Art. 21(2)(b)',
    updates: 'Art. 21(2)(e)',
    responsibility: 'Art. 20, 21(2)(a)',
    risk: 'Art. 21(2)(a)',
    incident: 'Art. 21(2)(b), 23',
    physical: 'Art. 21(2)(c), (e), (i)',
    guests: 'Art. 21(2)(e)',
    training: 'Art. 21(2)(g)',
    suppliers: 'Art. 21(2)(d)',
    disposal: 'Art. 21(2)(i)',
  },
  dsv: {
    access: 'Art. 3(1)(a), (c) DSV',
    network: 'Art. 3(1)(c) DSV',
    encryption: 'Art. 3(2)(a), (b), (c) DSV',
    backup: 'Art. 3(2)(d) DSV',
    availability: 'Art. 3(2)(e) DSV',
    logging: 'Art. 3(3)(c), Art. 4 DSV',
    updates: 'Art. 3(2)(f) DSV',
    responsibility: 'Art. 5, 6 DSV',
    risk: 'Art. 1 DSV',
    incident: 'Art. 24 DSG',
    physical: 'Art. 3(1)(b) DSV',
    guests: 'Art. 3(1)(a), Art. 3(2)(f) DSV',
    training: 'Art. 8 DSG',
    suppliers: 'Art. 9 DSG, Art. 7 DSV',
    disposal: 'Art. 3(2)(a) DSV',
  },
};

/** A reference as the language writes it: `Art. 3(1)(a), (c)` is `Art. 3 Abs. 1 lit. a, c`. */
export const reference = (
  framework: SecurityFramework,
  topic: SecurityTopic | OrgTopic,
  locale: Locale,
): string => {
  const ref = REFERENCES[framework][topic];
  return locale === 'de'
    ? ref
        .replace(/\((\d)\)/g, ' Abs. $1')
        .replace(/, \(([a-z])\)/g, ', $1')
        .replace(/\(([a-z])\)/g, ' lit. $1')
    : ref;
};

export interface SecurityRow {
  topic: SecurityTopic;
  /** What nobody confirmed of a running cluster; nothing for a planned one. */
  unknown: string[];
  planned: string[];
  open: string[];
}

/** Findings that leave a topic open, in the words of the design review. */
const RULES: Record<SecurityTopic, readonly string[]> = {
  access: ['operations.only-root', 'security.ssh-passwords'],
  network: ['network.no-vlan', 'network.oob-none', 'network.oob-shared', 'security.wide-sources'],
  encryption: ['backup.unencrypted', 'security.acme-domain'],
  backup: [
    'backup.none',
    'backup.no-offsite',
    'backup.offsite-building',
    'backup.pbs-in-cluster',
    'backup.same-storage',
    'backup.short-retention',
  ],
  availability: [],
  logging: ['operations.no-alerts', 'operations.ceph-alerts'],
  updates: ['operations.no-subscription'],
};

/** Somebody is entered who gets it. */
const reaches = (t: ReturnType<typeof targetsOf>[number]) => t.kind !== 'smtp' || t.to.length > 0;
const NAMED = 8;
const shortList = (names: readonly string[]) =>
  `${names.slice(0, NAMED).join(', ')}${names.length > NAMED ? ` … (${names.length})` : ''}`;

export function securityConcept(
  config: ProjectConfig,
  plan: NetworkPlan,
  evaluation: Evaluation,
  locale: Locale = 'en',
  /** HA watches only some of the guests. */
  someHa = false,
  /** Those of a running cluster no backup brings back, by name. */
  without: readonly string[] = [],
  /** As it is on the servers, without what only the design has: that is what can fail. */
  real: { config: ProjectConfig; plan: NetworkPlan } = { config, plan },
  /** What was restored last, and when; '' = nothing is on record. */
  tested = '',
  /** The day the updates were last installed, in words. */
  updated = '',
): SecurityRow[] {
  const t = MESSAGES[locale].engine.report.security;
  const p = t.planned;
  const o = t.open;
  const d = plan.derived;
  /** What the servers have of the backups: a plan saves nothing. */
  const made = real.plan.derived;
  const { security: s, backup: b, storage, operations } = config;
  const ceph = hasCeph(config);
  const ok = (scenario: FailureScenario) =>
    simulateFailure(config, plan, scenario).verdict !== 'outage';

  const zfsNotUnknown =
    storage.primary !== 'zfs-replication' || zfsReplication(config) !== 'unknown';
  const server =
    d.isCluster &&
    !disksStay(config) &&
    zfsNotUnknown &&
    ok({ kind: 'server', node: worstServer(config) });
  const verdicts = networkSwitches(real.config).map(
    (index) => simulateFailure(real.config, real.plan, { kind: 'switch', index }).verdict,
  );
  const switches = !verdicts.includes('outage');
  /** The virtual machines run on, and something else does not. */
  const partly = switches && verdicts.includes('partly');
  const rooms = isTwoSites(config);
  const room = rooms && ([0, 1] as const).every((site) => ok({ kind: 'site', site }));
  const central = storage.primary === 'shared-block' || storage.primary === 'shared-file';
  const mirrored = isMetro(storage) && storage.sanMirror.witness;
  const fw = firewallPlan(config, plan, locale);
  // Of a running cluster only what was read or confirmed; the rest is named as not confirmed.
  const built = config.meta.built === true;
  // One that StrataProx set up follows its design. What no setting says nobody has confirmed there either.
  const asked = new Set([...openQuestions(config), ...(built ? unsaid(config) : [])]);
  const running = config.meta.running === true;
  const answer = (id: QuestionId) => (running ? answerOf(config, id) : 'yes');
  const told = (id: QuestionId) => !asked.has(id);
  const has = (id: QuestionId) => told(id) && answer(id) !== 'no';
  const lacks = (id: QuestionId) => told(id) && answer(id) === 'no';
  const heard = targetsOf(config).filter(hearsFailures);
  const separate = new Set(plan.assignments.map((a) => a.vlan)).size > 1;
  const found = (id: string) => evaluation.findings.some((f) => f.ruleId === id);
  const remote = d.usesPbs && b.pbsPlacement === 'remote';
  const otherPlace = d.hasBackup && !found('backup.offsite-building');

  const rows: Record<SecurityTopic, { planned: (string | false)[]; open: (string | false)[] }> = {
    access: {
      planned: [
        hasAdmin(config) && (directoriesOf(config).length === 0 ? p.admins : p.adminsDirectory),
        rolesUsed(peopleOf(config)).some((r) => r !== 'all') && p.fewerRights,
        has('secondFactor') && p.secondFactor,
        s.sshKeysOnly && p.sshKeys,
      ],
      open: [lacks('secondFactor') && o.noSecondFactor],
    },
    network: {
      planned: [
        // The design can have them apart while the switch puts them together.
        separate && !found('network.plain-together') && p.vlans,
        running
          ? has('firewall') && p.firewallOn
          : fw.adminSources.length > 0 && p.firewall(fw.adminSources.join(', ')),
        onlyForMaintenance(config) && !inManagement(config) && p.oob,
      ],
      open: [lacks('firewall') && o.noFirewall],
    },
    encryption: {
      planned: [
        made.usesPbs && b.encrypt && p.backupsEncrypted,
        running && !built
          ? has('diskEncryption') && p.dataDisksEncrypted
          : ceph && s.osdEncryption && p.disksEncrypted,
        s.certificate !== 'self-signed' && !found('security.acme-domain') && p.certificate,
      ],
      open: [
        central && o.centralEncryption,
        running && !built
          ? lacks('diskEncryption') && (!central || ceph) && o.disksPlain
          : (!central || ceph) && !(ceph && s.osdEncryption && storage.primary === 'ceph')
            ? ceph && s.osdEncryption
              ? o.disksPartly
              : o.disksPlain
            : false,
        told('certificate') && s.certificate === 'self-signed' && o.ownCertificate,
        d.usesVeeam && o.veeamEncryption,
        d.usesOther && o.otherEncryption(b.product ?? ''),
        storageTargets(config).length > 0 &&
          o.storageBackupsPlain(
            storageTargets(config)
              .map((p) => p.id)
              .join(', '),
          ),
      ],
    },
    backup: {
      planned: [
        made.hasBackup && (without.length > 0 ? p.backupSome(shortList(without)) : p.backup),
        made.hasBackup && otherPlace && b.offsiteCopy && p.offsite,
        made.hasBackup && otherPlace && !b.offsiteCopy && remote && p.remote,
        made.usesPbs && has('backupRights') && p.backupRights,
        made.usesPbs && has('backupChecked') && p.backupVerified,
        d.hasBackup && tested !== '' && !has('restoreTest') && p.restoreTestedOnly(tested),
        d.hasBackup &&
          has('restoreTest') &&
          (tested
            ? p.restoreTested(tested, t.every[operations.restoreTestEvery])
            : p.restoreTest(t.every[operations.restoreTestEvery])),
      ],
      open: [
        d.hasBackup && !made.hasBackup && MESSAGES[locale].engine.report.summary.backups.notYet,
        d.usesPbs && lacks('backupRights') && o.backupRights,
        d.usesPbs && lacks('backupChecked') && o.backupUnchecked,
        d.hasBackup && lacks('restoreTest') && o.noRestoreTest,
      ],
    },
    availability: {
      planned: [
        server &&
          (!config.cluster.haRequired ? p.serverManual : someHa ? p.serverHaSome : p.serverHa),
        told('switches') &&
          switches &&
          switchCount(config) > 1 &&
          (partly ? p.switchesPart : p.switches),
        told('bootDisk') && storage.bootDisk !== 'single' && p.bootDisks,
        ceph && p.copies,
        mirrored && p.mirrored,
        config.power.ups !== 'none' && p.ups,
        room && p.rooms(siteName(config, 0), siteName(config, 1)),
      ],
      open: [
        !server && (d.isCluster ? o.server : o.single),
        told('switches') && !switches && o.switch,
        told('switches') && partly && o.switchPart,
        central && !mirrored && o.centralStorage,
        told('bootDisk') && storage.bootDisk === 'single' && o.bootDisk,
        rooms && !room && o.room,
        told('ups') && config.power.ups === 'none' && (running ? o.withoutUps : o.noUps),
      ],
    },
    logging: {
      planned: [
        hasAdmin(config) && p.taskLog,
        s.syslogServer !== '' && p.syslog(s.syslogServer),
        told('alerts') && heard.some(reaches) && p.alerts,
        config.monitoring.system !== 'none' && p.monitoring,
      ],
      open: [
        told('alerts') && heard.length > 0 && !heard.some(reaches) && o.alertsToNobody,
        told('syslog') && s.syslogServer === '' && o.noSyslog,
      ],
    },
    updates: {
      planned: [
        updated !== '' && p.updated(updated),
        has('updates') && p.updates(t.every[operations.updateEvery], d.isCluster),
        b.repository === 'enterprise' && (has('updates') ? p.enterprise : p.enterpriseOnly),
        // Of a cluster that runs nobody has said that; whoever answers for the updates did not (round 31).
        !running && p.lifecycle,
      ],
      open: [lacks('updates') && o.noUpdates],
    },
  };

  return SECURITY_TOPICS.map((topic) => ({
    topic,
    unknown: [...asked]
      // What somebody did and wrote down is no open question, though no rhythm is agreed.
      .filter((id) => !(id === 'restoreTest' && tested) && !(id === 'updates' && updated))
      .filter((id) => questionTopic(id) === topic)
      .map((id) => MESSAGES[locale].engine.confirm.questions[id].label),
    planned: rows[topic].planned.filter((x): x is string => !!x),
    open: [
      ...evaluation.findings
        .filter((f) => RULES[topic].includes(f.ruleId))
        .map((f) => (f.status === 'accepted' ? t.accepted(f.title) : `${f.title}.`)),
      ...rows[topic].open.filter((x): x is string => !!x),
    ],
  }));
}
