/** A day (YYYY-MM-DD) as the reader writes it. */
export const showDay = (day: string, locale: string | undefined): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
