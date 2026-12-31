import { useEffect } from 'react';
import { useNotice } from '../../store/notice.ts';
import { Banner } from '../ui/Banner.tsx';

/** Says once what was finished on the page before this one. */
export function Notice() {
  const text = useNotice((s) => s.text);
  const say = useNotice((s) => s.say);
  // Gone with the page: it is about the moment.
  useEffect(() => () => say(''), [say]);
  if (!text) return null;
  return <Banner tone="success" title={text} onDismiss={() => say('')} />;
}
