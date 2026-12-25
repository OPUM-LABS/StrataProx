import { createPublicKey, verify } from 'node:crypto';
import { readLicence, signedText, type Licence } from '../src/lib/licence.ts';

/** The licence in this file, if one of these keys has signed it. */
export function checkedLicence(text: string, keys: readonly string[]): Licence | null {
  const file = readLicence(text);
  if (!file) return null;
  const { signature, ...licence } = file;
  const signed = keys.some((k) => {
    try {
      const key = createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' });
      return (
        key.asymmetricKeyType === 'ed25519' &&
        verify(null, Buffer.from(signedText(licence)), key, Buffer.from(signature, 'base64'))
      );
    } catch {
      return false;
    }
  });
  return signed ? licence : null;
}
