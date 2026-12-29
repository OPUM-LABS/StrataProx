import { useT } from '../../i18n/index.ts';

/** Behind a line that was not there the day before. */
export function FreshTag() {
  return (
    <span className="ml-2 rounded bg-accent-500/15 px-1.5 text-xs leading-5 font-semibold whitespace-nowrap text-accent-800 dark:text-accent-300">
      {useT().output.operation.verdict.fresh}
    </span>
  );
}
