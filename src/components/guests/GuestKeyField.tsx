import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { GuestKeySchema } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/** Type and key; the comment behind them stays out of the project. */
const parseKey = zodParser(GuestKeySchema, (s) => s.trim().split(/\s+/).slice(0, 2).join(' '));

/** The public SSH key for all new guests of the project. */
export function GuestKeyField() {
  const t = useT().guests.create.key;
  const key = useProject((s) => s.config.meta.guestKey ?? '');
  const updateMeta = useProject((s) => s.updateMeta);
  return (
    <Field label={t.title} hint={t.hint}>
      {(id, describedBy) => (
        <ValidatedInput
          id={id}
          describedBy={describedBy}
          mono
          value={key}
          parse={parseKey}
          placeholder="ssh-ed25519 AAAA…"
          onCommit={(guestKey) => updateMeta({ guestKey })}
        />
      )}
    </Field>
  );
}
