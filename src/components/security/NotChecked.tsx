// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { deviceList } from '../../engine/deviceList.ts';
import { handDevices } from '../../engine/handDevices.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { SecurityReport } from '../../model/securityFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';

/** What nobody looked into, as plainly as what was found: silence would look like safety. */
export function NotChecked({ reports }: { reports: SecurityReport[] }) {
  const t = useT().security;
  const machines = reports.flatMap((r) => r.machines);
  const left = reports.reduce((n, r) => n + (r.appsLeft ?? 0), 0);
  const other = reports.reduce((n, r) => n + (r.appsOther ?? 0), 0);
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const devices = useProject((s) => s.devices);
  const backup = useProject((s) => s.followsBackup);
  const planned = deviceList(config, locale)
    .filter((d) => !devices?.some((x) => x.of === d.key) && !(backup && d.key === 'pbs'))
    .map((d) => (d.name ? `${d.name} (${d.label})` : d.label));
  const byHand = handDevices(devices).map((d) => d.name);
  const unread = reports.flatMap((r) => r.unread);
  const names = (list: { name: string; id?: number; image?: string }[]) =>
    list
      .map((m) => {
        const more = m.image ?? m.id;
        return more === undefined ? m.name : `${m.name} (${more})`;
      })
      .join(', ');
  const groups = [
    { text: t.not.vm, list: unread.filter((g) => g.why === 'allow') },
    { text: t.not.vmSoon, list: unread.filter((g) => g.why === 'soon') },
    { text: t.not.vmSystem, list: unread.filter((g) => g.why === 'system') },
    {
      text: t.not.vmAgent,
      list: [
        ...unread.filter((g) => g.why === 'agent'),
        ...machines.filter((m) => m.unknown === 'agent'),
      ],
    },
    {
      text: t.not.vmRefused,
      list: machines.filter((m) => m.unknown === 'refused' || m.unknown === 'files'),
    },
    { text: t.not.unread, list: machines.filter((m) => m.unknown === 'unread') },
    {
      text: t.not.container,
      list: unread.filter((g) => g.kind === 'container' && g.why !== 'off'),
    },
    { text: t.not.late, list: machines.filter((m) => m.unknown === 'late') },
    { text: t.not.cut, list: machines.filter((m) => m.cut && !m.unknown) },
    { text: t.not.noAdvisories, list: machines.filter((m) => m.noAdvisories && !m.unknown) },
    { text: t.not.off, list: unread.filter((g) => g.why === 'off') },
    { text: t.not.system, list: machines.filter((m) => m.unknown === 'system') },
    { text: t.not.old, list: machines.filter((m) => m.unknown === 'old') },
    { text: t.not.packages, list: machines.filter((m) => m.unknown === 'packages') },
    { text: t.not.list, list: machines.filter((m) => m.unknown === 'list') },
    { text: t.not.image, list: machines.filter((m) => m.unknown === 'image') },
    { text: t.not.database, list: machines.filter((m) => m.unknown === 'database') },
    { text: t.not.release, list: machines.filter((m) => m.unknown === 'release') },
    { text: t.not.quiet, list: machines.filter((m) => m.quietSince !== undefined && !m.unknown) },
    { text: t.not.noApps, list: machines.filter((m) => m.noApps && !m.firewall && !m.unknown) },
    {
      text: t.not.firewallPackages,
      list: machines.filter((m) => m.noApps && m.firewall && m.firewall !== 'unifi' && !m.unknown),
    },
    {
      text: t.not.unifi,
      list: machines.filter((m) => m.noApps && m.firewall === 'unifi' && !m.unknown),
    },
    { text: t.not.noList, list: machines.filter((m) => m.noList && !m.unknown) },
    { text: t.not.base, list: machines.filter((m) => m.noBase && !m.noApps && !m.unknown) },
    { text: t.not.docker, list: machines.filter((m) => m.docker) },
    { text: t.not.elsewhere, list: machines.filter((m) => m.elsewhere.length > 0) },
  ].filter((g) => g.list.length > 0);
  return (
    <FormSection id="security-not" title={t.not.title} description={t.not.intro}>
      <ul className="flex flex-col gap-3 text-sm">
        {groups.map((g) => (
          <li key={g.text}>
            <p className="font-medium">{g.text}</p>
            <p className="break-words text-slate-600 dark:text-slate-400">{names(g.list)}</p>
          </li>
        ))}
        {left > 0 && <li className="font-medium">{t.not.appsLeft(left)}</li>}
        {other > 0 && <li className="font-medium">{t.not.appsOther(other)}</li>}
        {byHand.length > 0 && (
          <li>
            <p className="font-medium">{t.not.byHand}</p>
            <p className="break-words text-slate-600 dark:text-slate-400">{byHand.join(', ')}</p>
          </li>
        )}
        {planned.length > 0 && (
          <li>
            <p className="font-medium">{t.not.devices}</p>
            <p className="break-words text-slate-600 dark:text-slate-400">{planned.join(', ')}</p>
            <p className="text-slate-600 dark:text-slate-400">{t.not.devicesText}</p>
          </li>
        )}
        <li>
          <p className="font-medium">{t.not.always}</p>
          <p className="text-slate-600 dark:text-slate-400">{t.not.alwaysText}</p>
        </li>
      </ul>
    </FormSection>
  );
}
