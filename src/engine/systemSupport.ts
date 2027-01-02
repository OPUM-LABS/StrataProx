// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Until when a system gets free security updates, from what its maker says (as of December 2026,
 * collected by endoflife.date). Paid extensions do not count. By the ID and version that the
 * system gives in /etc/os-release, or the guest agent for Windows. Pure.
 */

const DEBIAN = {
  '7': '2018-05-31',
  '8': '2020-06-30',
  '9': '2022-07-01',
  '10': '2024-06-30',
  '11': '2026-08-31',
  '12': '2028-06-30',
  '13': '2030-06-30',
};
/** RHEL, AlmaLinux and Rocky Linux. */
const ENTERPRISE = { '8': '2029-05-31', '9': '2032-05-31', '10': '2035-05-31' };

/** Each service pack has its own end; with LTSS, which is paid, some years later. */
const SLES = {
  '12.5': '2024-10-31',
  '15': '2019-12-31',
  '15.1': '2021-01-31',
  '15.2': '2021-12-31',
  '15.3': '2022-12-31',
  '15.4': '2023-12-31',
  '15.5': '2024-12-31',
  '15.6': '2025-12-31',
  '15.7': '2031-07-31',
  '16.0': '2027-11-30',
  '16.1': '2028-11-30',
};

const ENDS: Record<string, Record<string, string>> = {
  debian: DEBIAN,
  // Each is made from the Debian three versions later.
  devuan: {
    '2': '2022-06-30',
    '3': '2024-06-30',
    '4': '2026-08-31',
    '5': '2028-06-30',
    '6': '2030-06-30',
  },
  ubuntu: {
    '14.04': '2019-04-02',
    '16.04': '2021-04-02',
    '18.04': '2023-05-31',
    '20.04': '2025-05-31',
    '20.10': '2021-07-22',
    '21.04': '2022-01-20',
    '21.10': '2022-07-14',
    '22.04': '2027-06-01',
    '22.10': '2023-07-20',
    '23.04': '2024-01-20',
    '23.10': '2024-07-12',
    '24.04': '2029-05-31',
    '24.10': '2025-07-10',
    '25.04': '2026-01-15',
    '25.10': '2026-07-09',
    '26.04': '2031-05-29',
    '26.10': '2027-07-15',
  },
  alpine: {
    '3.10': '2021-05-01',
    '3.11': '2021-11-01',
    '3.12': '2022-05-01',
    '3.13': '2022-11-01',
    '3.14': '2023-05-01',
    '3.15': '2023-11-01',
    '3.16': '2024-05-23',
    '3.17': '2024-11-22',
    '3.18': '2025-05-09',
    '3.19': '2025-11-01',
    '3.20': '2026-04-01',
    '3.21': '2026-11-01',
    '3.22': '2027-05-01',
    '3.23': '2027-11-01',
    '3.24': '2028-06-01',
    '3.25': '2028-11-01',
  },
  rhel: { '7': '2024-06-30', ...ENTERPRISE },
  sles: SLES,
  sles_sap: SLES,
  sled: SLES,
  almalinux: ENTERPRISE,
  rocky: ENTERPRISE,
  // From 8 on CentOS Stream; the old CentOS 8 ended before it.
  centos: {
    '6': '2020-11-30',
    '7': '2024-06-30',
    '8': '2024-05-31',
    '9': '2027-05-31',
    '10': '2030-05-31',
  },
  fedora: {
    '36': '2023-05-16',
    '37': '2023-12-05',
    '38': '2024-05-21',
    '39': '2024-11-26',
    '40': '2025-05-13',
    '41': '2025-12-15',
    '42': '2026-05-27',
    '43': '2026-12-02',
    '44': '2027-06-02',
    '45': '2027-12-08',
  },
  'opensuse-leap': {
    '15.3': '2022-12-31',
    '15.4': '2023-12-07',
    '15.5': '2024-12-31',
    '15.6': '2026-04-30',
    '16.0': '2027-10-31',
    '16.1': '2028-11-30',
  },
  // Windows 11 depends on its yearly version, which the agent does not tell.
  mswindows: {
    '7': '2020-01-14',
    '8.1': '2023-01-10',
    '10': '2025-10-14',
    '2008': '2020-01-14',
    '2008r2': '2020-01-14',
    '2012': '2023-10-10',
    '2012r2': '2023-10-10',
    '2016': '2027-01-12',
    '2019': '2029-01-09',
    '2022': '2031-10-14',
    '2025': '2034-11-14',
  },
};

/** The last day with free security updates, 2028-06-30; null = not known, or there is none. */
export function updatesUntil(id: string, version: string, name = ''): string | null {
  // These editions of Windows get updates for years longer.
  if (/\bLTS[BC]\b|\bIoT\b/i.test(name)) return null;
  const ends = ENDS[id];
  if (!ends) return null;
  const [major = '', minor = ''] = version.split('.');
  return ends[version] ?? ends[`${major}.${minor}`] ?? ends[major] ?? null;
}
