/** Why the servers could not reach StrataProx under this address; null = they can, as far as it shows. */
export type IsoUrlProblem = 'empty' | 'http' | 'here' | 'invalid';

/** On a new server `localhost` is the server itself, so an ISO with it never reports back. Pure. */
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
