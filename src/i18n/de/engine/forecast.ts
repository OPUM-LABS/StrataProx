import type { forecast as en } from '../../en/engine/forecast.ts';
import type { Translation } from '../../types.ts';

export const forecast: Translation<typeof en> = {
  now: 'jetzt',
  days: (n) => (n === 1 ? 'in 1 Tag' : `in ${n} Tagen`),
  months: (n) => `in etwa ${n} Monaten`,
  full: (storage, percent, when) =>
    `${storage} ist zu ${percent} % voll und ${when} ganz, wenn es so weitergeht.`,
};
