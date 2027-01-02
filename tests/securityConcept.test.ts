// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportDocx } from '../src/engine/report/docx.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  reference,
  securityConcept,
  SECURITY_TOPICS,
  type SecurityTopic,
} from '../src/engine/securityConcept.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  ProjectConfigSchema,
  REPORT_LEVELS,
  SECURITY_FRAMEWORKS,
  type ProjectConfig,
  type ReportConfig,
} from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const NOW = new Date('2026-12-19T12:00:00Z');
const concept = (config: ProjectConfig, accepted = {}) => {
  const rows = securityConcept(config, planNetwork(config), evaluate(config, accepted));
  return (topic: SecurityTopic) => {
    const { planned, open } = rows.find((r) => r.topic === topic)!;
    return { planned: planned.join(' '), open: open.join(' ') };
  };
};
const doc = (
  config: ProjectConfig,
  report: Partial<ReportConfig>,
  locale: 'en' | 'de' = 'en',
  riskAcceptances = {},
) => {
  const level = report.level ?? 'overview';
  return buildReport(
    {
      config: {
        ...config,
        report: { ...config.report, chapters: { [level]: { security: true } }, ...report },
      },
      riskAcceptances,
      checklistState: {},
      servers: {},
    },
    { locale, now: NOW },
  );
};

/** The emergency sheet has chapters of its own (emergency.test.ts). */
const DOCUMENTS = REPORT_LEVELS.filter((l) => l !== 'emergency' && l !== 'page');

describe('security concept', () => {
  it('is offered at every level, but only written when chosen', () => {
    for (const level of DOCUMENTS) {
      const { report, available } = doc(cleanConfig(), { level, chapters: {} });
      expect(available).toContain('security');
      expect(report.chapters.map((c) => c.id)).not.toContain('security');
      expect(doc(cleanConfig(), { level }).report.chapters.map((c) => c.id)).toContain('security');
    }
  });

  it.each(SAMPLES.map((s) => [s.id, s.build(NOW).config] as const))(
    '%s: every reference in both languages, never a claim of compliance',
    (_, config) => {
      for (const locale of ['en', 'de'] as const)
        for (const framework of [null, ...SECURITY_FRAMEWORKS]) {
          const { report } = doc(config, { framework }, locale);
          const text = reportMarkdown({
            ...report,
            chapters: report.chapters.filter((c) => c.id === 'security'),
          });
          expect(text).not.toMatch(/undefined|NaN|\[object/);
          expect(text).not.toMatch(/compliant|complies|konform|zertifiziert|certified/i);
          expect(text).toContain(
            locale === 'en' ? 'neither a certificate nor legal' : 'weder ein Zertifikat noch',
          );
          expect(/Reference \||Verweis \|/.test(text)).toBe(framework !== null);
          expect(reportDocx(report).length).toBeGreaterThan(0);
        }
    },
  );

  it('has something planned or open for every topic of every sample', () => {
    for (const s of SAMPLES) {
      const c = concept(s.build(NOW).config);
      for (const t of SECURITY_TOPICS) expect(c(t).planned + c(t).open).not.toBe('');
    }
  });

  it('follows the settings', () => {
    const base = cleanConfig();
    const off = concept({
      ...base,
      security: {
        ...base.security,
        admins: [],
        sshKeysOnly: false,
        syslogServer: '',
        certificate: 'self-signed',
      },
      backup: { ...base.backup, encrypt: false, offsiteCopy: false, pbsPlacement: 'dedicated' },
      notifications: { ...base.notifications, channel: 'none' },
    });
    expect(off('access').planned).not.toMatch(/account of their own|SSH/);
    expect(off('access').open).not.toBe('');
    expect(off('encryption').planned).not.toMatch(/Backups|certificate/);
    expect(off('encryption').open).toMatch(/backups are not encrypted.*own certificate/);
    expect(off('backup').planned).not.toContain('another place');
    expect(off('logging').planned).toBe('');
    expect(off('logging').open).toContain('only on the servers');

    const on = concept({
      ...base,
      security: {
        ...base.security,
        admins: ['alice'],
        sshKeysOnly: true,
        syslogServer: '10.10.10.8',
        certificate: 'custom',
      },
      backup: { ...base.backup, encrypt: true, offsiteCopy: true },
    });
    expect(on('access').planned).toMatch(/account of their own.*SSH/);
    expect(on('encryption').planned).toMatch(/Backups are encrypted.*trusted certificate/);
    expect(on('encryption').open).not.toContain('own certificate');
    expect(on('backup').planned).toContain('second copy');
    expect(on('logging').planned).toContain('10.10.10.8');
    expect(on('logging').open).not.toContain('only on the servers');
  });

  it('says what stays unencrypted', () => {
    const base = cleanConfig();
    const ceph = (osdEncryption: boolean) =>
      concept({
        ...base,
        storage: { ...base.storage, primary: 'ceph' },
        security: { ...base.security, osdEncryption },
      })('encryption');
    expect(ceph(false).open).toContain('data disks in the servers are not encrypted');
    expect(ceph(true).planned).toContain('Ceph data disks are encrypted');
    expect(ceph(true).open).not.toContain('disks');
  });

  it('without a backup, promises none', () => {
    const base = cleanConfig();
    const c = concept({ ...base, backup: { ...base.backup, solution: 'none' } });
    expect(c('backup').planned).toBe('');
    expect(c('backup').open).toContain('No backup planned');
    expect(c('encryption').planned).not.toContain('Backups');
  });

  it('marks an accepted risk as accepted and keeps it open', () => {
    const base = cleanConfig();
    const config = {
      ...base,
      security: { ...base.security, certificate: 'acme' as const },
      network: {
        ...base.network,
        addressing: { ...base.network.addressing, domain: 'prod.internal' },
      },
    };
    const { fingerprint } = evaluate(config, {}).findings.find(
      (f) => f.ruleId === 'security.acme-domain',
    )!;
    const accepted = {
      'security.acme-domain': { reason: 'Own site', acceptedAt: NOW.toISOString(), fingerprint },
    };
    expect(concept(config)('encryption').open).not.toContain('accepted risk');
    expect(concept(config, accepted)('encryption').open).toContain('accepted risk');
  });

  it('writes the articles as each language does', () => {
    expect(reference('dsv', 'access', 'en')).toBe('Art. 3(1)(a), (c) DSV');
    expect(reference('dsv', 'access', 'de')).toBe('Art. 3 Abs. 1 lit. a, c DSV');
    expect(reference('nis2', 'responsibility', 'de')).toBe('Art. 20, 21 Abs. 2 lit. a');
    expect(reference('iso27001', 'backup', 'de')).toBe('A.8.13');
  });

  it('opens projects saved before it existed', () => {
    const old = structuredClone(cleanConfig()) as { report: Partial<ReportConfig> };
    delete old.report.framework;
    expect(ProjectConfigSchema.parse(old).report.framework).toBeNull();
  });
});
