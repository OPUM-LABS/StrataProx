import { useT } from '../../i18n/index.ts';
import { Banner } from '../ui/Banner.tsx';
import { Commands } from '../ui/Commands.tsx';

/** What erases a disk: apart from the other commands, so that nobody copies it along with them. */
export function EraseCommands({ text }: { text: string }) {
  const t = useT().output.view.erase;
  return (
    <Banner tone="error" title={t.title}>
      <p>{t.text}</p>
      <Commands text={text} />
    </Banner>
  );
}
