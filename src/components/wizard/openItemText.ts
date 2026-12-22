import type { Messages } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import type { OpenItem } from './openItems.ts';

/** What is open, in words. */
export function openItemText(item: OpenItem, t: Messages): { title: string; text?: string } {
  const s = t.wizard.guide.status;
  if (item.kind === 'finding') return { title: item.finding.title };
  return item.kind === 'missing' ? s.missing[item.id] : s.confirm[item.id];
}

/** To where it is answered. */
export const goToOpenItem = (item: OpenItem, mode: ProjectConfig['meta']['mode']): void =>
  item.kind === 'finding'
    ? goToField(item.finding.step, item.finding.field, mode)
    : goToField(item.step, item.field, mode);
