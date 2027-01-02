// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { join } from 'node:path';
import { isColor, LOGO_MAX, type Brand, type Logo } from '../src/engine/report/brand.ts';
import { licenceState, type Licence } from '../src/lib/licence.ts';
import { localDay } from '../src/lib/routines.ts';
import type { BrandingState } from '../src/lib/serviceTypes.ts';
import { LICENCE_KEYS } from './licenceKeys.ts';
import { checkedLicence } from './licences.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The company's own logo and colour on the documents, and the licence for it. Nothing here is
 * sent anywhere. When a licence ends, the logo is kept but no longer drawn, until there is a new one.
 */

interface Stored {
  /** The file as it was given: checked again at every start, as the keys can change. */
  licence: string;
  logo: Logo | null;
  color: string;
  credit: boolean;
}
const NONE: Stored = { licence: '', logo: null, color: '', credit: true };

/** What this PNG says about its size; null = it is none, or too large. */
export function pngIn(base64: unknown): Logo | null {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const data = Buffer.from(base64, 'base64');
  const magic = '89504e470d0a1a0a0000000d49484452';
  if (data.length < 45 || data.length > LOGO_MAX.bytes) return null;
  if (data.subarray(0, 16).toString('hex') !== magic) return null;
  const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)];
  if (width < 1 || height < 1 || width > LOGO_MAX.width || height > LOGO_MAX.height) return null;
  return { png: data.toString('base64'), width, height };
}

const isStored = (v: unknown): v is Stored => {
  const s = v as Partial<Stored> | null;
  return (
    !!s &&
    typeof s.licence === 'string' &&
    (s.logo === null || pngIn(s.logo?.png) !== null) &&
    (s.color === '' || (typeof s.color === 'string' && isColor(s.color))) &&
    typeof s.credit === 'boolean'
  );
};

export class Branding {
  private readonly file: string;
  private readonly keys: readonly string[];
  private readonly now: () => number;
  private stored: Stored;
  private licence: Licence | null;

  constructor(
    dataDir: string,
    log: (line: string) => void,
    { keys = LICENCE_KEYS, now = Date.now }: { keys?: readonly string[]; now?: () => number } = {},
  ) {
    this.file = join(dataDir, 'branding.json');
    this.keys = keys;
    this.now = now;
    this.stored = (readPrivate(this.file, log, isStored) as Stored | null) ?? NONE;
    this.licence = checkedLicence(this.stored.licence, keys);
  }

  private state(): BrandingState['licence'] {
    if (!this.licence) return null;
    return {
      ...this.licence,
      state: licenceState(this.licence, localDay(new Date(this.now()))),
    };
  }
  private get valid(): boolean {
    const state = this.state()?.state;
    return state === 'valid' || state === 'soon';
  }

  /** What the documents have now; null = the mark of StrataProx. */
  brand(): Brand | null {
    const { logo, color, credit } = this.stored;
    return this.valid ? { logo, color, credit } : null;
  }

  /** For administrators: also what is kept without a licence that counts. */
  all(): BrandingState {
    const { logo, color, credit } = this.stored;
    return { licence: this.state(), brand: { logo, color, credit } };
  }

  setLicence(text: string) {
    const licence = checkedLicence(text, this.keys);
    if (!licence) throw new ServiceError('licence');
    if (licenceState(licence, localDay(new Date(this.now()))) === 'ended')
      throw new ServiceError('licenceEnded');
    this.save({ ...this.stored, licence: text });
    this.licence = licence;
  }
  removeLicence() {
    this.save({ ...this.stored, licence: '' });
    this.licence = null;
  }

  /** Of a backup, licence and look together. One that has ended stays without effect. */
  takeBack(theirs: unknown) {
    if (!isStored(theirs)) throw new ServiceError('input');
    const { licence, logo, color, credit } = theirs;
    this.save({ licence, logo: logo && pngIn(logo.png), color, credit });
    this.licence = checkedLicence(licence, this.keys);
  }

  /** Only what is given changes; `logo` null = without one. */
  change(given: Record<string, unknown>) {
    if (!this.valid) throw new ServiceError('licence');
    const next = { ...this.stored };
    if ('logo' in given) {
      const logo = given.logo === null ? null : pngIn(given.logo);
      if (given.logo !== null && !logo) throw new ServiceError('logo');
      next.logo = logo;
    }
    if ('color' in given) {
      if (given.color !== '' && !isColor(given.color)) throw new ServiceError('input');
      next.color = given.color as string;
    }
    if ('credit' in given) {
      if (typeof given.credit !== 'boolean') throw new ServiceError('input');
      next.credit = given.credit;
    }
    this.save(next);
  }

  private save(next: Stored) {
    writePrivate(this.file, JSON.stringify(next));
    this.stored = next;
  }
}
