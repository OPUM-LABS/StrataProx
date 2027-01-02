// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Why the servers could not reach StrataProx under this address; null = they can, as far as it shows. */
export type IsoUrlProblem = 'empty' | 'http' | 'here' | 'invalid';

/** On a new server `localhost` is the server itself, so an ISO with it never reports back. Pure. */
/** As it is typed, `10.10.10.5:8443`: the new servers reach StrataProx over https in any case. */
export const withHttps = (text: string): string => {
  const url = text.trim();
  const begun = ['https://', 'http://'].some((x) => x.startsWith(url.toLowerCase()));
  return begun || /^[a-z]+:\/\//i.test(url) ? url : `https://${url}`;
};

export function isoUrlProblem(text: string): IsoUrlProblem | null {
  const url = text.trim();
  if (url === '') return 'empty';
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return 'http';
    host = u.hostname;
  } catch {
    return /^https?:/.test(url) ? 'invalid' : 'http';
  }
  const here = host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host);
  return here || host === '[::1]' || host === '0.0.0.0' ? 'here' : null;
}
