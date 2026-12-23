/** English texts — namespace "engine.forecast" (src/engine/forecast.ts). */
export const forecast = {
  now: 'now',
  days: (n: number) => (n === 1 ? 'in 1 day' : `in ${n} days`),
  months: (n: number) => `in about ${n} months`,
  full: (storage: string, percent: number, when: string) =>
    `${storage} is ${percent} % full, and completely ${when} if it goes on like this.`,
};
