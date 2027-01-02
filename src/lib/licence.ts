// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The licence for an own logo and colour on the documents: a small file that says for whom it is
 * and until when, signed by whoever issues it (service/tools/licence.ts). The service checks the
 * signature with the public key it carries and asks nobody. Everything else in StrataProx needs
 * none. It works on trust: the code is free, so whoever wants can take the check out. Pure.
 */

export interface Licence {
  id: string;
  /** The company it is for. */
  holder: string;
  /** Days, both included. */
  from: string;
  until: string;
}
export interface LicenceFile extends Licence {
  /** Base64, Ed25519. */
  signature: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (text: unknown): text is string =>
  typeof text === 'string' &&
  DAY.test(text) &&
  !Number.isNaN(Date.parse(text)) &&
  new Date(text).toISOString().slice(0, 10) === text;

/** What is signed: every value, in a fixed order, one per line. */
export const signedText = ({ id, holder, from, until }: Licence): string =>
  ['strataprox-licence 1', id, holder, from, until].join('\n');

/** A line break would let one value pass for two. */
// eslint-disable-next-line no-control-regex
const LINE = /^[^\u0000-\u001f\u007f-\u009f\u2028\u2029]+$/;

export const fits = (l: Licence): boolean =>
  /^[0-9a-z-]{4,40}$/.test(l.id) &&
  l.holder.length <= 120 &&
  l.holder.trim() === l.holder &&
  LINE.test(l.holder) &&
  isDay(l.from) &&
  isDay(l.until) &&
  l.from <= l.until;

/** The file as it is sent to the company. */
export const licenceText = (l: LicenceFile): string =>
  `${JSON.stringify({ about: 'StrataProx: licence for your own logo on the documents', ...l }, null, 2)}\n`;

/** null = this is no licence file. Its signature still has to be checked. */
export function readLicence(text: string): LicenceFile | null {
  if (text.length > 5000) return null;
  let v: Record<string, unknown>;
  try {
    v = Object(JSON.parse(text)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const { id, holder, from, until, signature } = v;
  if ([id, holder, from, until, signature].some((x) => typeof x !== 'string')) return null;
  const l = { id, holder, from, until, signature } as LicenceFile;
  return fits(l) && /^[A-Za-z0-9+/]{86}==$/.test(l.signature) ? l : null;
}

/** So many days before its end the page says so. */
export const SOON_DAYS = 30;
export type LicenceState = 'early' | 'valid' | 'soon' | 'ended';
export function licenceState({ from, until }: Licence, today: string): LicenceState {
  if (today < from) return 'early';
  if (today > until) return 'ended';
  return daysLeft(until, today) <= SOON_DAYS ? 'soon' : 'valid';
}
export const daysLeft = (until: string, today: string): number =>
  Math.round((Date.parse(until) - Date.parse(today)) / 86_400_000);
