import { useT } from '../../i18n/index.ts';

/** Minutes from and to as people say them: `45 min`, `1.5 h to 3 h`. */
export function useSpan(): (from: number, to: number) => string {
  const t = useT();
  const one = (minutes: number) =>
    minutes < 60
      ? t.moves.min(minutes)
      : t.moves.h(t.common.num(String(Math.round(minutes / 30) / 2)));
  return (from, to) => (one(from) === one(to) ? one(to) : t.moves.range(one(from), one(to)));
}
