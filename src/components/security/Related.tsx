// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { FormSection } from '../ui/FormSection.tsx';

/** Findings of the health check that are about who gets in, or about what gets no updates. */
const ABOUT_SECURITY: readonly string[] = [
  'security.ssh-passwords',
  'security.wide-sources',
  'operations.only-root',
  'operations.no-subscription',
  'cluster.pve-eol',
  'live.pve-eol',
  'live.guest-eol',
  'live.versions',
  'network.no-vlan',
  'network.oob-shared',
  'backup.unencrypted',
];

export function Related() {
  const t = useT().security.related;
  const { findings } = useEvaluation();
  const mine = findings.filter((f) => ABOUT_SECURITY.includes(f.ruleId) && f.status !== 'accepted');
  if (mine.length === 0) return null;
  return (
    <FormSection id="security-related" title={t.title} description={t.intro}>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {mine.map((f) => (
          <li key={`${f.ruleId} ${f.fingerprint}`}>{f.title}</li>
        ))}
      </ul>
      <p className="text-sm">
        <a
          className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
          href={toHash({ view: 'health' })}
        >
          {t.link}
        </a>
      </p>
    </FormSection>
  );
}
