// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto'; // prettier-ignore
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fits, isDay, licenceText, signedText, type Licence } from '../../src/lib/licence.ts';

/**
 * Issues licences for an own logo on the documents. For whoever sells them, on their own computer;
 * it is no part of the service.
 *
 *   npm run licence -- setup
 *   npm run licence -- issue "Company Ltd" [--months 12 | --until 2027-12-31] [--from 2027-01-01]
 *
 * The private key and the list of who has one lie in the home folder, never in the project.
 */

export function newKey(): { pem: string; publicKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    pem: privateKey.export({ format: 'pem', type: 'pkcs8' }) as string,
    publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  };
}
export const publicOf = (pem: string): string =>
  createPublicKey(createPrivateKey(pem)).export({ format: 'der', type: 'spki' }).toString('base64');

export function issue(pem: string, licence: Licence): string {
  if (!fits(licence)) throw new Error('This name or these days cannot be in a licence.');
  const signature = sign(null, Buffer.from(signedText(licence)), createPrivateKey(pem));
  return licenceText({ ...licence, signature: signature.toString('base64') });
}

/** The last day of a licence over so many months: a year from 1 March ends on the last of February. */
export function lastDay(from: string, months: number): string {
  const [y, m, d] = from.split('-').map(Number) as [number, number, number];
  const at = new Date(Date.UTC(y, m - 1 + months, 1));
  const days = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
  // A month without this day: the licence covers all of it.
  at.setUTCDate(d > days ? days : d - 1);
  return at.toISOString().slice(0, 10);
}

const KEYS_FILE = new URL('../licenceKeys.ts', import.meta.url);
/** The same file with this key in front of the others. */
export function withKey(source: string, key: string): string {
  if (source.includes(`'${key}'`)) return source;
  const [, list] = /LICENCE_KEYS: readonly string\[\] = \[([^\]]*)\];/.exec(source) ?? [];
  if (list === undefined) throw new Error('service/licenceKeys.ts does not look as expected.');
  const all = [key, ...[...list.matchAll(/'([^']+)'/g)].map((m) => m[1]!)];
  return source.replace(
    /LICENCE_KEYS: readonly string\[\] = \[[^\]]*\];/,
    `LICENCE_KEYS: readonly string[] = [\n${all.map((k) => `  '${k}',\n`).join('')}];`,
  );
}

function main(args: string[]) {
  const home = process.env.STRATAPROX_LICENCE_DIR || join(homedir(), '.strataprox-licence');
  const keyFile = join(home, 'private-key.pem');
  const option = (name: string) => {
    const at = args.indexOf(`--${name}`);
    return at < 0 ? undefined : (args[at + 1] ?? '');
  };
  if (args[0] === 'setup') {
    const had = existsSync(keyFile);
    if (!had) {
      mkdirSync(home, { recursive: true, mode: 0o700 });
      // Never over one that is there: its licences would be worth nothing.
      writeFileSync(keyFile, newKey().pem, { mode: 0o600, flag: 'wx' });
    }
    const key = publicOf(readFileSync(keyFile, 'utf8'));
    writeFileSync(KEYS_FILE, withKey(readFileSync(KEYS_FILE, 'utf8'), key));
    console.log(`${had ? 'Your key is there already' : 'Your new key'}: ${keyFile}
Its public half is in service/licenceKeys.ts: commit that file and build the package again.

Keep a copy of the private key in your password manager. Without it you cannot issue any more
licences, and whoever has it can. Never put it into the project.`);
    return;
  }
  const holder = (args[1] ?? '').trim();
  if (args[0] !== 'issue' || !holder || holder.startsWith('--')) {
    console.log('npm run licence -- setup\nnpm run licence -- issue "Company Ltd" [--months 12 | --until 2027-12-31] [--from 2027-01-01]'); // prettier-ignore
    process.exitCode = 1;
    return;
  }
  if (!existsSync(keyFile)) throw new Error('There is no key yet: npm run licence -- setup');
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const from = option('from') ?? today;
  const months = Number(option('months') ?? 12);
  if (!isDay(from) || !Number.isInteger(months) || months < 1 || months > 120)
    throw new Error('A day looks like 2027-01-31, and months are a whole number from 1 to 120.');
  const until = option('until') ?? lastDay(from, months);
  const id = `${from.slice(0, 4)}-${randomBytes(5).toString('hex')}`;
  const text = issue(readFileSync(keyFile, 'utf8'), { id, holder, from, until });
  const slug = holder.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company'; // prettier-ignore
  mkdirSync(join(home, 'issued'), { recursive: true, mode: 0o700 });
  const file = join(home, 'issued', `strataprox-licence-${slug}-${until}.json`);
  writeFileSync(file, text, { mode: 0o600 });
  const list = join(home, 'issued.csv');
  if (!existsSync(list))
    writeFileSync(list, 'issued;holder;from;until;id\n', { mode: 0o600, flag: 'wx' });
  // A spreadsheet would take a leading = for a formula.
  const cell = (s: string) => `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  appendFileSync(list, `${today};${cell(holder)};${from};${until};${id}\n`);
  console.log(`Licence for ${holder}, ${from} to ${until}:\n${file}\n\nSend this file to the company. Who has one stands in ${list}`); // prettier-ignore
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href)
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  }
