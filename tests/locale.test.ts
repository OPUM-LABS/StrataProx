import { afterEach, describe, expect, it, vi } from 'vitest';

/** The app as it starts at `address`, with what this browser keeps. */
async function startAt(address: string, kept: Record<string, string> = {}) {
  vi.resetModules();
  const store = new Map(Object.entries(kept));
  const shown = { url: address };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.stubGlobal('window', {
    location: { href: address },
    history: {
      state: null,
      replaceState: (_: unknown, __: string, u: URL) => (shown.url = u.href),
    },
  });
  vi.stubGlobal('navigator', { languages: ['en-GB'] });
  const { currentLocale, LOCALE_KEY } = await import('../src/i18n/locale.ts');
  return { locale: currentLocale(), kept: store.get(LOCALE_KEY), url: shown.url };
}
afterEach(() => vi.unstubAllGlobals());

const KEY = 'strataprox:locale';
const APP = 'https://192.0.2.5:8443/';

describe('the language the app starts in', () => {
  it('is the one chosen on the login page, which then stands no longer in the address', async () => {
    expect(await startAt(`${APP}?lang=de#/design/network`)).toEqual({
      ...{ locale: 'de', kept: 'de', url: `${APP}#/design/network` },
    });
    expect(await startAt(`${APP}?lang=en`, { [KEY]: 'de' })).toMatchObject({ locale: 'en' });
  });

  it('is otherwise the one kept here, then that of the browser', async () => {
    expect(await startAt(APP, { [KEY]: 'de' })).toMatchObject({ locale: 'de', url: APP });
    expect(await startAt(APP)).toEqual({ locale: 'en', kept: undefined, url: APP });
    expect(await startAt(`${APP}?lang=xx`)).toMatchObject({ locale: 'en', kept: undefined });
  });
});
